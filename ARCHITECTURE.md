# Architecture

`@coreui/input-mask` is two layers in one package:

- **the engine** (`src/mask.ts`, `src/state.ts`): pure functions over strings.
  It compiles a pattern, reads text into the pattern's slots, and turns a state
  plus an edit into the next state. It needs no DOM.
- **the DOM adapter** (`src/dom.ts`): attaches the engine to an existing
  `<input>`. It adds no element, no CSS and no attribute.

This file is the behavior contract. Most rules have a spec in a package's
`tests` with the rule's number in its title, and a behavior change starts with
a change here. The first release covers fixed patterns, a list of fixed
patterns and a regular expression for the whole value (section 13): no optional
or repeating sections, numbers, dates, functions as masks, eager literals or
overwrite mode.

## 1. Pattern

A pattern is a string. Each code point is one **slot**:

| pattern char | slot | accepts |
| --- | --- | --- |
| `0` | token | one ASCII digit `[0-9]` |
| `a` | token | one letter, `\p{L}` |
| `*` | token | one letter or ASCII digit |
| a key of `tokens` | token | what its `RegExp` accepts, tested against one code point |
| `\x` | literal `x` | — |
| anything else | literal | — |

- P1. `tokens: Record<string, RegExp | { test: RegExp, transform(char): string }>`
  adds or replaces token characters; a key is exactly one code point. `transform`
  runs before `test` (upper-casing), has to be idempotent, and a result that is
  not exactly one code point is not accepted (`ß` → `SS`). The `g` and `y` flags
  are stripped at compile time, so a token never carries `lastIndex`. `\` is
  always the escape and cannot be a token key.
- P2. A token accepts exactly one code point. A character made of several code
  points (base + combining mark, ZWJ emoji) is not accepted as a unit: its code
  points are offered one by one. Half of a surrogate pair is never accepted.
- P3. A pattern with no token slot, or one ending in a lone `\`, throws
  `TypeError` at compile time.
- P4. Compiling is pure and needs no DOM. The compiled mask is read-only by its
  types; it is not frozen.

## 2. State

```ts
type MaskState = {
  raw: string        // accepted token characters, in order, no literals
  formatted: string  // what the field shows; derived from raw, never stored apart
  selection: { start: number, end: number, direction: 'forward' | 'backward' | 'none' }
  complete: boolean  // every token slot is filled
}
```

- S1. `raw` is the only source of truth. Token slots fill from the left with no
  holes: `raw[i]` sits in token slot `i` and that slot accepts it.
- S2. `formatted` is a function of `raw` and the mask (**lazy literals**): a
  literal is shown when a filled token slot follows it, and the literals after
  the last token slot are shown when that slot is filled. Empty `raw` gives
  `''`, so a field with nothing typed is empty for `required`.
- S3. `selection` is in UTF-16 offsets of `formatted`, `0 ≤ start ≤ end ≤
  formatted.length`. Any offset is allowed, also inside a literal run: the
  library never moves a caret the user placed.
- S4. `rawIndex(p)` = number of token characters in `formatted.slice(0, p)`. An
  offset inside a surrogate pair counts as the offset before the pair, for the
  edit and for the caret that results from it.
- S5. There is no `valid` flag and no typed value in this release: for a pattern
  the semantic value is `raw`.

## 3. Reading text

Three readers turn text into token characters for slots starting at slot `i`.
All stop when the mask is full.

- R1. **Data reader** (one typed character, `setRaw`, `update`): each code point
  is offered to the next free slot; accepted → stored; not accepted → dropped.
  Literals are never matched, so typing `4` into an empty `+48 000 000 000`
  gives `+48 4`.
- R2. **Formatted reader** (the field's own value after an edit the adapter
  could not attribute, `unformat`): walks the mask. A code point equal to a
  literal that still stands between the current position and the next token
  slot consumes the literals up to and including it. Otherwise a code point the
  slot accepts is stored (the remaining literals of the run are skipped) and
  any other code point is dropped as noise, without skipping a literal.
  The literals that already stand left of the selection start are not matched
  again (`0400`, `1423` with `23` selected, paste `4-5` → `1445`).
- R3. **Text reader** (paste, drop, `setValue`, initial value, form reset, a
  value written from outside, `format`, a typed insertion longer than one code
  point): when every code point of the text is accepted as data and the text is
  no longer than the free slots, it is data (R1); otherwise it is read with R2.
  `+48 123 456 789`, `+48123456789`, `48123456789`, `123456789` and
  `tel:+48 123 456 789` all read as `123456789`; `812345678` and `481234567`
  are nine digits for nine slots and stay as they are.

## 4. Edits

`applyEdit(mask, state, edit) → state`. Pure. Returns the **same object** when
nothing changes.

```ts
type Edit =
  | { type: 'insert', text: string }           // one code point: R1, longer: R3
  | { type: 'paste', text: string }            // R3
  | { type: 'deleteBackward' }
  | { type: 'deleteForward' }
  | { type: 'select', start: number, end: number, direction?: … }
```

Let `i = rawIndex(start)`, `j = rawIndex(end)`, `head = raw[0, i)`, `tail = raw[j, …)`.

- E1. **Insert / paste.** `read` = what the reader accepts for slots from `i`.
  The edit keeps the longest prefix `read[0, k)` such that `head + read[0, k) +
  tail` fits the mask with every tail character in a slot that accepts it. The
  tail is never dropped or truncated by an insertion.
- E2. No such prefix with `k ≥ 1` → **rejected**: the state is returned
  unchanged, selection included (a selected range is not deleted by a rejected
  character). Every `k` is tried from the longest down: `0a0` with `1`, paste
  `2B` at 0 gives `2B1` although `21` does not fit.
- E3. After an accepted insertion the caret is collapsed right after the last
  inserted character in the new `formatted` (before any literal that follows).
- E4. **Delete with a range that holds token characters** (`i < j`): they are
  removed; the caret collapses to `min(start, formatted.length)`.
- E5. **Delete with a range that holds no token character** (only literals
  selected): nothing is removed; the selection collapses to `start`.
- E6. **`deleteBackward`, collapsed at `p`**: removes `raw[i - 1]`; nothing when
  `i = 0`. The caret goes to `min(offset the removed character had, formatted.length)`.
  Backspace right after a literal therefore removes the character before that
  literal.
- E7. **`deleteForward`, collapsed at `p`**: removes `raw[i]`; nothing when `i =
  raw.length`. The caret stays at `min(p, formatted.length)`.
- E8. **A removal never changes a character it did not target.** The characters
  after the removed ones move left; when one of them lands in a slot that does
  not accept it, the removal is rejected like E2 (`00aa`, `12AB`, Backspace at 2
  → unchanged; selecting `2AB` and deleting works). Matters only for masks
  that mix token kinds.
- E9. `select` clamps to `[0, formatted.length]` and orders `start ≤ end`; an
  offset that is not a number counts as 0.

### `+48 000 000 000` with `raw = 123456789`

`formatted = '+48 123 456 789'`; offsets: `+`0 `4`1 `8`2 ` `3 `1`4 `2`5 `3`6 ` `7
`4`8 `5`9 `6`10 ` `11 `7`12 `8`13 `9`14, end 15.

| caret `p` | Backspace removes → caret | Delete removes → caret |
| --- | --- | --- |
| 0, 1, 2, 3, 4 | nothing → `p` | `1` → `p` |
| 5 | `1` → 4 | `2` → 5 |
| 6 | `2` → 5 | `3` → 6 |
| 7 | `3` → 6 | `4` → 7 |
| 8 | `3` → 6 | `4` → 8 |
| 9 | `4` → 8 | `5` → 9 |
| 10 | `5` → 9 | `6` → 10 |
| 11 | `6` → 10 | `7` → 11 |
| 12 | `6` → 10 | `7` → 12 |
| 13 | `7` → 12 | `8` → 13 |
| 14 | `8` → 13 | `9` → 14 |
| 15 | `9` → 14 | nothing → 15 |

The separator between `123` and `456` cannot be deleted on its own: Backspace at
8 removes `3`, Delete at 7 removes `4`, and selecting only the space and
pressing either key removes nothing (E5).

## 5. History

- H1. The library keeps its own undo stack: at most 100 entries of `{ raw,
  selection }`. A write to `value` from script breaks the browser's own stack,
  so native undo is not relied on.
- H2. Every user edit that changes `raw` pushes the state before it, with the
  selection the field had when the edit began. Undo and redo restore `raw` and
  that selection. A new edit clears redo.
- H3. `setValue`, `setRaw`, `update`, a form reset and an external write clear
  the history.

## 6. DOM adapter

`createMask(element, pattern | kind | options) → instance`.

- D1. `element` is an `<input>` of type `text`, `tel`, `search`, `url` or
  `password`. Anything else throws `TypeError`: other types have no selection
  API. The type is never changed.
- D2. `createMask` on an element that already has an instance updates that
  instance and returns it; listeners are attached once. `destroy()` removes
  every listener and leaves the value as it is; a second `destroy()` does
  nothing, also when a newer instance holds the element. `update()` and a
  second `createMask` merge the new options into the ones in force: a string
  changes only the pattern, an option passed as `undefined` is removed.
- D3. **The browser edits first; the mask reconciles in `input`.** Nothing is
  cancelled in `beforeinput` except history. One path serves cancelable and
  non-cancelable events and autofill. Android keyboards, which compose ordinary
  typing, are not measured. An edit is a
  transaction: `beforeinput` (or `compositionstart`) records the input type and
  the selection before the edit, and `input` (or `compositionend`) resolves it
  against the state from before the edit. While a transaction is open the
  element's value is not compared with the state (D11). A `beforeinput` that
  another listener cancelled opens nothing. The listeners are added in the
  capture phase, so a listener on the element itself, also one added before the
  mask, already reads the formatted value. A `beforeinput` that
  is not followed by `input` in the same task (Enter, Backspace at the start,
  Delete at the end, `maxlength`) is closed by a timer: there is no event for
  an edit the browser did not carry out.
- D4. Resolving an insertion: when the element's value equals the previous
  `formatted` with the recorded selection replaced by some text, that text is
  applied as `insert` (`paste` for `insertFromPaste`, `insertFromDrop`,
  `insertFromYank`). Otherwise, and for `insertReplacementText`, for an `input`
  with no `beforeinput` (autofill) and for an input type that does not start
  with `insert` or `delete`, the whole value is read and the caret is put after
  as many token characters as stand left of the element's caret. An `input`
  event with no open transaction and the value the state already holds is
  ignored, selection included. The formatted
  reader (R2) is used when the field held characters before, because the value
  is then the field's own text with an edit in it; the text reader (R3) is used
  when the field was empty, because the whole value came from outside (an
  autofilled `481234567` stays nine digits).
- D5. Resolving a deletion: a selected range is deleted (E4, E5). With a
  collapsed selection the range the browser removed is the one that starts at
  the element's caret; when it holds a token character it is deleted, when it
  holds only literals the edit is E6 or E7 at the recorded caret. This covers
  character, word and line deletion. A value that is not the previous value
  minus that range falls back to the whole-value read of D4.
- D6. Composition: nothing is reconciled between `compositionstart` and
  `compositionend`; `compositionend` resolves one insertion (D4) against the
  selection recorded at `compositionstart`, so one committed character is read
  as data (R1). `input` events that carry `isComposing` are ignored.
  Driven in the suite only in Chromium, through the DevTools protocol. Not
  measured: the order of the last `input` and `compositionend` in Safari and
  on Android keyboards.
- D6a. `setValue`, `setRaw`, `update`, `sync` and a form reset that arrive while
  a composition is open are held. `compositionend` is first reconciled with the
  mask and selection the composition began with; after that event the held
  `update` calls run in order and the last held value write is applied, unless
  a write was made in between (from `onValueChange`), which wins. An `update`
  with an invalid mask throws when it is called, not later. `destroy()` drops
  what is held. While they are held the getters return the state from before.
- D6b. When reconciling a committed composition rewrites the field, the adapter
  dispatches an `input` event (`inputType: 'insertCompositionText'`) before the
  callbacks: the browser's own last `input` came before the rewrite, so a
  framework that tracks the value would otherwise keep the text from before it.
- D7. A correction of a user edit is written through the `value` setter of the
  element's prototype, not the element's own property, so React's tracker on the
  element still holds the value from before the edit and React fires
  `onChange`. A silent write (`setValue`, `setRaw`, `update`, `sync`, reset,
  initialization) goes through the element's own property, so the tracker
  follows it. No descriptor is replaced.
- D8. A rejected edit restores the previous value and selection; `onValueChange` is
  not called.
- D3a. The selection is written only while the field has focus (Safari moves
  focus on `setSelectionRange`).
- D9. `onValueChange(state)` is called once per user edit, undo or redo that
  changes `raw`, after the element holds the new value. It is not called for
  `setValue`, `setRaw`, `update`, initialization or a form reset. A silent
  write that changes neither `raw` nor the element's value keeps the caret and
  the history, unless `update()` changed the mask (K3). `setValue` and `setRaw` read `null` and `undefined` as `''` and
  anything else through `String()`.
- D9a. `onReject(text, state)` is called once when an insertion the adapter
  could attribute (D4) is rejected as a whole (E2), with the text the browser
  inserted, after the previous value is restored. It is not called for a paste
  of which a part was accepted, for a replacement that leaves `raw` as it was,
  for a rejected removal (E8), for a whole-value read, or while a composition
  is open. The library announces nothing itself: a rejected character is silent
  for VoiceOver in Chromium (G8), and this callback is where a page can say so.
- D10. Undo and redo: `beforeinput` with `historyUndo` / `historyRedo` is
  cancelled and served from H1; so is Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y on
  `keydown`, because the browser sends no `historyUndo` when its own stack is
  empty. The adapter dispatches an `input` event (`inputType: 'historyUndo'` /
  `'historyRedo'`) after applying it and before `onValueChange`; with nothing
  to undo it does nothing.
  A read-only or disabled field is left alone, and so is a shortcut another
  listener has cancelled. The key is matched by its letter, or by its position
  (`KeyZ`, `KeyY`) when the layout has no Latin letter there. Ctrl+Y is not
  taken on Apple platforms, where it yanks.
- D11. A value written from outside (the element's value differs from
  `state.formatted` with no transaction open) is read with the text reader and
  clears the history. A getter reads it and leaves the element as it is until
  `sync()`. An edit that begins on such a value is attributed against that
  unformatted text (D4, D5) with its offsets mapped to the same characters of
  the state, and its fallback is the text reader over the whole value (`412`
  written from outside, then `3` typed at its end, gives `+48 412 3`). Nothing
  is written during `beforeinput`: WebKit drops the edit in progress when the
  value changes there (measured with Playwright WebKit in CI).
  Getters also read the element's selection into `state.selection` while the
  field has focus.
- D12. Form reset: a `reset` listener on the element's form, taken when the mask
  is attached and again on every focus, so a field that entered or changed its
  form is followed. After the browser restores the default value (`setTimeout`:
  there is no after-reset event) and unless the event was cancelled, the value
  is read with the text reader and written back formatted. Not covered: a field
  put into a form after attaching and reset before it was ever focused.
- D13. `change`. Measured 2026-12-18 in Chromium and Firefox (Playwright 1.66):
  the browser still fires `change` on blur after the mask rewrote the value in
  `input`, but not when the only change since focus was an undo or redo, which
  the adapter writes itself. So on blur the adapter dispatches `change` when a
  user edit changed `raw` since the last trusted `change` or focus and the value
  differs from the value then. WebKit runs in CI only.
- D14. Initial value: a non-empty element value is read with the text reader and
  written back formatted, with no event.
- D15. Importing the package touches neither `window` nor `document`.

Instance:

```ts
instance.formatted   // = element value after sync
instance.raw
instance.complete
instance.state
instance.setValue(text)   // text reader; no events
instance.setRaw(raw)      // data reader; no events
instance.update(pattern | kind | options)  // refits raw into the new mask with the data reader
instance.sync()           // D11 now, and writes the formatted value back; with nothing written from outside it does nothing, an open edit included
instance.destroy()
```

## 7. Pure API

```ts
compileMask(pattern, options?) → Mask
createState(mask, text?) → MaskState      // text reader
createStateFromRaw(mask, raw, selection?) → MaskState // raw value, R1
applyEdit(mask, state, edit) → MaskState
format(text, pattern | mask) → string     // R3, then S2
unformat(text, pattern | mask) → string   // R2, raw
```

`format(format(x)) === format(x)` and `unformat(format(x))` is the raw value,
for every `x`, except when the formatted value shows only characters the
tokens accept and is no longer than the slots (`0400` or `0400-` with `12` →
`142`): R3 reads that as data.

## 8. Placeholder

Optional guide that stays visible while the user types: `12/3_/____`. Off by
default.

- G1. Option `maskPlaceholder: string`. One code point stands for every empty token
  slot (`'_'`); a longer string gives one code point per slot of the pattern,
  fixed characters included, and only the ones at token slots are used
  (`'dd/mm/yyyy'` for `00/00/0000`). An empty string means no guide; any other
  length throws `TypeError`.
- G2. A placeholder character that any token slot of the mask accepts throws
  `TypeError` at compile time (`'0'` in a mask with a digit slot, a letter in a
  mask with a letter slot): the guide could not be told from data.
- G3. The guide is shown only when `raw` is not empty: `formatted` is then the
  filled part (S2) followed by the rest of the mask, with the placeholder
  character in every empty token slot and every remaining fixed character.
  Empty `raw` still gives `''`, so an untouched field stays empty for
  `required`; the native `placeholder` attribute covers the empty field.
- G4. The selection of the state never reaches into the guide: it is clamped to
  the end of the filled part (the offset right after the last token character;
  the whole text when the mask is complete). The library still does not move a
  caret the user put into the guide. An edit with the caret inside the guide is
  applied at the end of the filled part: a character is appended, Backspace and
  a word or line deletion that took only guide characters remove the last
  character, Delete removes nothing. Undo restores the clamped selection.
- G5. `raw`, `complete` and every edit rule are unchanged. The formatted reader
  (R2) walks the guide by position: the placeholder character of the slot it
  stands at counts as that slot being empty, so fixed characters further on are
  matched as fixed characters and never stored (`aa 00 kg` with `b` shows
  `b_ __ kg` and reads back as `b`). A character typed into the guide is stored
  in the next free slot when that slot accepts it.
- G6. In the DOM adapter an edit is attributed against the selection the
  element really had, which may reach into the guide, and then applied to the
  clamped selection of the state: a rejected character over such a selection
  changes nothing, cut and paste over it act on the filled characters only. A
  selected range that holds only guide or fixed characters is not a deletion
  (E5). Delete at the end of the filled part removes a guide character in the
  browser and nothing in the state; the value is restored.
- G7. A partly filled field holds the guide in `element.value`, also after blur,
  on the clipboard and in a submitted form. `complete` tells whether it is
  finished. A `maxlength` shorter than the full mask makes the browser refuse
  characters before the mask sees them.
- G8. Screen readers, measured once with VoiceOver on macOS 14 (Chromium 161,
  Safari 17.6): with the guide every keystroke is read differently from a plain
  field. Safari reads the whole value with the guide after each key; Chromium
  reads "selection replaced" plus the character, and after Backspace names the
  guide character that came back instead of the removed one. Without the guide
  typing reads as in a plain field until the library rewrites the value (the
  character that brings a separator, a rejected character, Backspace over a
  separator). The guide stays off by default for this reason. Not measured:
  how the guide characters are pronounced, NVDA, JAWS, TalkBack, iOS.

## 9. React adapter (`@coreui/react-input-mask`)

A hook over `createMask`. It holds no masking logic and no state that changes
while the user types.

```tsx
const { ref } = useInputMask({ mask: '+48 000 000 000', onValueChange, onReject })

<input ref={ref} />
<CFormInput ref={ref} />
```

- A1. **Attach.** `ref` is a stable callback ref that returns nothing. A node
  resolves to an input (A9) and gets `createMask`; `null` destroys the instance.
  Nothing touches the DOM during render. StrictMode ends with one instance and
  one callback per edit. A ref that is detached and attached again to the same
  element with the text the mask left there carries the raw value over, so the
  text is not read a second time.
- A2. **Options.** `mask`, `tokens` and `maskPlaceholder` are compared by
  identity after each commit; a change calls `update()` with all three (so an
  option that is gone is removed). An inline `tokens` object is a new identity
  on every render: keep it outside the component. `onValueChange` and
  `onReject` are those of the latest committed render and updating them touches
  nothing. An input that mounts in the commit that changes an option is masked
  with the new options from the value it mounted with. When a changed option
  rewrites the field the hook dispatches an `input` event, so a controlled
  input stores the new text.
- A3. **Uncontrolled.** The value belongs to the DOM; the initial value is the
  input's `defaultValue`, formatted at attach (D14). The hook causes no render.
- A4. **Controlled input.** There is no controlled option on the hook: a
  controlled field is React's own, holding the text the field displays.
  `value={text}` with `onChange` storing `event.currentTarget.value`; the raw
  value comes from `onValueChange` and is kept separately. An accepted edit
  reaches `onChange` with the formatted text (D7); a rejected character does
  not call `onChange`; a parent that does not store the text gets its value put
  back by React, which the mask reads as a write from outside, so the undo
  history is gone. When the mask rewrites the field on its own (a value that
  was not formatted, at attach or written by the parent later; a changed
  option) the hook sends an `input` event, so the parent stores the formatted
  text. That event is sent in a microtask after the commit: during a commit
  React puts the old `value` back before it has processed the new state. Not
  supported: deriving `value` from the raw value (`value={format(raw, mask)}`),
  because React then writes the old text over a composition in progress.
- A8. **Server rendering.** The hook does nothing on the server. The page
  passes a formatted default itself (`format()` needs no DOM); an unformatted
  one is formatted at attach, after hydration.
- A9. **Element resolution.** An `<input>` is used as it is. Another element is
  searched for its first `input`. An object with an `input` property that is an
  input (a component handle) uses that. Inside another element only inputs of a
  type the mask supports are taken (D1); an input passed directly with another
  type throws, as `createMask` does. Nothing found → no mask.
  `resolveElement(node)` replaces the lookup. Checked with a native input, a
  wrapping element, a handle and CoreUI's `CFormInput`; other libraries are not
  checked.
- A10. **The consumer's own ref** is composed by the consumer: the returned
  `ref` is a function and can be called from another callback ref, which has to
  be stable, because a new ref identity detaches and attaches again.
- A11. The hook adds no props; every handler on the element stays the
  consumer's. `onInputCapture` runs before the mask and sees the browser's text
  before it is corrected.
- A12. React 18 and 19; the suite runs on both in CI.
- A13. **Callbacks after the event.** `onValueChange` and `onReject` are
  delivered in a task after the event that caused them. The mask handles the
  event before React does; a state update made at that moment renders with the
  old `value` before React has read the new one, and a controlled input loses
  the character. They are not called after the hook's input is gone.
  `onValueChange` also reports a raw value that changed without an edit: a
  default value at attach, a changed option, a value written by the parent.
  The page has no other way to read it.

## 10. Vue adapter (`@coreui/vue-input-mask`)

A composable and a directive over `createMask`; no masking logic of their own.

```ts
const field = ref(null)

useInputMask(field, { mask: '+48 000 000 000', onValueChange, onReject })
```

```html
<input ref="field" />
<CFormInput ref="field" />
<input v-input-mask="'+48 000 000 000'" />
<input v-input-mask="{ mask: '00/00/0000', maskPlaceholder: '_' }" />
```

- V1. **Composable.** `useInputMask(target, options)`. `target` is a ref or a
  getter that yields an element, a component instance or `null`; `options` is an
  object, a ref or a getter of `createMask`'s options plus `resolveElement`. It
  returns nothing. The mask is attached after the target is in the DOM, in a
  post-flush watcher and again when the component is mounted (for a target that
  is not reactive), so a default value is formatted one tick after mount. The
  input is resolved again after every render of the component that called the
  composable: when the target or the input inside it is another element, the
  old mask is destroyed and a new one attached. A mask that could not be created
  (an empty pattern) is tried again at the next change. The mask is destroyed
  when the scope is disposed and does not come back. Nothing is attached on
  the server.
- V2. **Reactive options.** `mask`, `tokens` and `maskPlaceholder` are kept as a
  snapshot and compared by identity, so replacing the options object, changing
  a ref and changing a reactive object in place all call `update()` with all
  three. `onValueChange` and `onReject` are read from the options when they are
  called.
- V3. **Directive.** `v-input-mask` takes a pattern string, a kind (section 13)
  or an options object.
  `mounted` attaches and looks again one tick later, after the other
  directives of the element have run; `updated` follows a changed option and a
  changed field; `unmounted` destroys. The binding is watched deeply, so a
  reactive options object changed in place is followed. An equal inline value
  on a re-render changes nothing. On a component it applies to the component's root element; a
  component with several root nodes cannot take a directive (Vue warns and does
  not run it): use the composable.
- V4. **Element resolution.** An `<input>` is used as it is. Another element is
  searched for its first input of a supported type (D1). A component instance
  is resolved through what it makes public: the input it exposes as `inputRef`,
  otherwise its root element. A component that renders several root nodes and
  exposes nothing (CoreUI's `CFormInput` of the 5.x line without a floating
  label) has no element to start from: put the ref on an element around it or
  pass `resolveElement(target)`, which replaces the lookup. Vue's internals are
  not read. Nothing found → no mask.
- V5. **`v-model`.** The model holds the text the field displays; the raw value
  comes from `onValueChange`. The mask's listeners run in the capture phase on
  the input, before Vue's, so the model receives the formatted text, on a
  native input and on a component that emits from its input's `input` event.
  When the mask itself rewrites the field (a value that was not formatted, at
  attach or written by the model later; a changed option) the adapter
  dispatches an `input` event, so the model follows. A rejected character
  leaves the model as it was. Checked with a plain string model; `.lazy`,
  `.trim` and `.number` are not.
- V6. **Callbacks after the event.** `onValueChange` and `onReject` are
  delivered in a task after the event that caused them, and not after the mask
  is gone. `onValueChange` also reports a raw value that changed without an
  edit (a default value, a changed option, a value written by the model): the
  page has no other way to read it. A state change made while the mask handles the event re-renders
  before Vue's own listener has read the field, and `v-model` writes the old
  model back (measured in Chromium: after typing `12` the field was empty).
  `nextTick` is not late enough; it runs between the two listeners.
- V7. **Composition.** While a composition is open `v-model` neither reads nor
  writes the field. After the commit the mask reconciles first; Vue then sends
  its own `input` event, from which the model takes the formatted text. Driven
  in Chromium only.
- V8. **Server rendering.** Neither the composable nor the directive does
  anything on the server; the page renders a formatted value itself with
  `format()`.
- V9. Vue 3.4 and later; the suite runs on the current 3.5.

## 11. Angular adapter (`@coreui/angular-input-mask`)

A standalone directive over `createMask`; no masking logic of its own. It is
the input's `ControlValueAccessor`, so Reactive Forms, `ngModel` and Signal
Forms talk to the mask and not to the field.

```html
<input cFormControl cInputMask="+48 000 000 000" formControlName="phone" />
<input [cInputMask]="{ mask: '00/00/0000', maskPlaceholder: '_' }" cInputMaskModel="formatted" [(ngModel)]="date" />
<input cInputMask="000-000" #code="cInputMask" (cInputMaskValueChange)="save($event.raw)" />
{{ code.raw() }} {{ code.complete() }}
```

- N1. **Directive.** `InputMaskDirective`, selector `input[cInputMask]`,
  exported as `cInputMask`. Inputs: `cInputMask` (a pattern string, a kind
  (section 13) or `{ mask, tokens, maskPlaceholder }`; `null` or `''` for no mask) and
  `cInputMaskModel` (`'raw'` by default, or `'formatted'`). Outputs:
  `cInputMaskValueChange` (the state) and `cInputMaskReject`
  (`{ text, state }`), both for edits of the user only. Signals on the
  instance, current after every write, edit and change of the mask:
  `formatted`, `raw`, `complete`. Without a mask they are empty.
- N2. **Attach.** The mask is created when the inputs are first read, in the
  browser only, outside the Angular zone. A changed `mask`, `tokens` or
  `maskPlaceholder` (by identity) calls `update()` with all three. An empty mask
  destroys the instance: the field is a plain text field and the directive
  passes its text to the control the way Angular's default accessor does,
  holding it during a composition unless `COMPOSITION_BUFFER_MODE` or Android
  turns that off. An input of
  another type than text, tel, search, url or password throws a `TypeError`:
  the directive would replace Angular's accessor for that type. Another custom
  accessor on the same element is not supported.
- N3. **Model to view.** `writeValue(value)`: `null` and `undefined` are `''`,
  anything else is `String(value)`. In `raw` mode the text is the raw value
  (`setRaw`); in `formatted` mode it is read as text (`setValue`, rule R3). The
  field shows the formatted result. The control is not told, so the form stays
  pristine; it can hold a value the field does not show (too long, holding
  characters the mask rejects) until the first edit. A value equal to what the
  control already holds for the field is not written again: the caret and the
  undo history stay.
- N4. **View to model.** Every edit the core reports (D9: one that changed the
  raw value, undo and redo included) calls the control once, inside the Angular
  zone, before the `input` event reaches the page's listeners, with the raw
  value or the formatted text by `cInputMaskModel`, then fires
  `cInputMaskValueChange`. A rejected edit calls nothing and fires
  `cInputMaskReject`. A value the page writes while the control is being called
  (from `valueChanges`) stays. The last value the control writes during an open
  composition wins: the composed text is dropped and not reported.
- N5. **Changed mask.** When a change of `cInputMask` or `cInputMaskModel`
  changes the value the control should hold, the directive sends it, once, the
  way an edit is sent: the control becomes dirty, and with `updateOn: 'blur'`
  it waits for the blur. It is sent in a microtask after the change detection
  that carried the change, and the view is marked for another check, so
  bindings that show the control follow; a change made during a composition is
  sent after the composition ends. After the mask is removed the control holds
  the text of the field.
- N6. **Touched and disabled.** `blur` marks the control touched.
  `setDisabledState` sets the `disabled` property.
- N7. **Reset.** `reset()` arrives as a write (N3). A native reset button
  leaves the field and the control as Angular leaves them for a plain input.
- N8. **`updateOn`.** With `'blur'` Angular holds the value the directive
  sends until the blur.
- N9. **Zones.** The mask's listeners and timers are outside the zone; the
  control and the outputs are called inside. With zoneless change detection
  the same code works: checked with an `OnPush` component that renders the
  control's value.
- N10. **Without forms.** On an input with no forms directive the mask works
  alone. A value bound with `[value]` is picked up when the binding changes.
- N11. **Signal Forms.** `[formField]` uses the directive as its accessor.
  Angular puts the `maxLength` and `minLength` rules of the schema on the field
  as native properties, where they count the displayed text: with the raw model
  a `maxLength` rule shorter than the mask stops the typing.
- N12. **Server.** No listeners. A written value is rendered formatted, with
  the mask in force when the page is serialised, and the signals hold its
  state.
- N13. **Destroy.** Destroying the directive destroys the mask.
- N14. Angular 22. The composition rules are driven in Chromium only.
- N15. **Validator.** `inputMaskValidator(mask, model = 'raw')` returns a
  `ValidatorFn` for the `validators` of a control; the directive validates
  nothing by itself. `mask` is what `cInputMask` takes; without a mask
  everything passes, and a mask the core refuses throws when the validator is
  created. The validator keeps that mask: for another mask make another
  validator. An empty value passes; a value that is not a string is read as
  `String(value)`. In `raw` mode a value passes when it is a raw value that
  fills every slot. In `formatted` mode the value is first read as the text the
  field sends, and passes when that text is complete; a value that is not such
  text passes as bare characters that fill every slot. Otherwise the error is
  `{ inputMask: { mask, value } }` with the pattern and the value as text. A
  value that is too long or holds characters the mask rejects fails.

## 12. Declarative initialisation and the script-tag build

```html
<script src="…/@coreui/input-mask/dist/coreui-input-mask.min.js"></script>
<input data-coreui-input-mask="+48 000 000 000" data-coreui-input-mask-placeholder="_">
```

- I1. **Attributes.** `data-coreui-input-mask` holds the pattern,
  `data-coreui-input-mask-placeholder` the `maskPlaceholder`. Both are read as
  written (`getAttribute`), spaces included. An input without the attribute or
  with an empty one is not touched. No other attribute is read; tokens are set
  with `createMask`.
- I2. **`initInputMasks(root = document)`** calls `createMask` for every such
  input under `root`, and for `root` itself when it is one, and returns the
  instances in document order. `root` is a document, an element, a fragment or
  a shadow root, attached or not; a scan does not enter shadow roots. Without a
  document and without a root it returns an empty list.
- I3. **Again.** A later call updates the instances a scan created: a changed
  pattern, a changed or removed placeholder. It is `update()`: the instance and
  its raw value stay, and the undo history is cleared when the pattern or the
  placeholder changed (K3). Nothing is observed: a changed attribute and an added field
  wait for the next call. A field whose attribute was removed or emptied keeps
  its mask until the page destroys the instance.
- I4. **Errors.** A field `createMask` or `update()` refuses is passed to
  `console.error` with the error and the element, and the scan goes on. A
  refused update leaves the old mask in place, and its instance is still
  returned.
- I5. **One owner.** A field that has an instance no scan created (the page's
  `createMask`, an adapter) is skipped. A field a scan masked stays the scan's:
  a later `createMask` by the page updates that instance, and the next scan
  applies the attributes again. `getInputMask(input)` returns the instance of a
  field, whoever created it, or `undefined`; before the scan has run there is
  none.
- I6. **`@coreui/input-mask/auto`** is an import with a side effect: it calls
  `initInputMasks()` when the document is parsed, at once when it already is,
  and does nothing without a document. The main entry does not scan.
- I7. **Script-tag build.** `dist/coreui-input-mask.min.js` is the main entry
  plus `auto` as one classic script with the global `CoreUIInputMask`;
  `dist/coreui-input-mask.esm.min.js` is the same as one module. `unpkg` and
  `jsdelivr` in `package.json` name the classic file.
- I8. **Several copies.** The instances and the mark of a scanned field are
  kept once per page, under `Symbol.for('coreui.input-mask@1')` and
  `Symbol.for('coreui.input-mask@1.declared')` on `globalThis`, so two copies
  of the library (the script tag twice, the script tag next to a bundle) do not
  mask a field twice and either copy can update or look up a field. What is
  stored under these keys is the public `InputMask`; a release that changes it
  incompatibly takes new keys.

## 13. Mask kinds: a list of patterns and a regular expression

```js
import { createMask, listMask, regexpMask } from '@coreui/input-mask'

createMask(taxId, { mask: listMask(['000.000.000-00', '00.000.000/0000-00']) })
createMask(pin, { mask: regexpMask({ accept: /\d{0,4}/, complete: /\d{4}/ }) })
```

Everywhere a mask is taken (`createMask`, `update`, the pure API, the adapters,
the Angular validator) it may be a pattern string or a **kind** made by
`listMask` or `regexpMask`; the pure API also takes a compiled pattern, as
before. Attributes take a pattern only (I1): a kind is set from script.

- K1. **A kind carries its own operations.** `listMask` and `regexpMask` return
  read-only objects with `type` (`'list'`, `'regexp'`), `version: 1` and the
  operations the engine calls; a compiled pattern has `type: 'pattern'`. The
  shared entry points (`createMask`, the pure API, the declarative layer)
  depend only on fixed patterns and on calling those operations, so a bundle
  holds the code of a kind only when it imports the kind's factory; the build
  checks that `createMask` and `format` alone contain neither. A kind made by
  one copy of the library works in another copy of the same `version` (I8). A
  kind of an unknown `type` or `version` throws `TypeError` where a mask is
  taken. Writing a kind by hand is not supported in this release.
- K2. **Same state, same rules around it.** A kind produces `MaskState` (S3,
  S4, E9 and the adapter rules apply unchanged). `applyEdit` returns the same
  object when nothing changes. The undo history stores `{ raw, selection }`;
  undo and redo restore that `raw` exactly, without reading it again, and
  derive the rest from it.
- K3. **A changed mask clears the history.** `update()` that changes the mask
  (another pattern string, another compiled pattern or kind object, other
  `tokens` or another `maskPlaceholder`) clears the undo and redo history, also
  when the text of the field stays; this narrows D9 and H3, and I3 follows it. A
  scan that finds the same attributes again (I3) is not a change.
  The adapters compare `mask` by identity (A2, V2, N2), so a kind made inline on
  every render clears the history on every render: make it once, outside the
  component, like `tokens`.
- K4. **Options belong to the kind.** With a kind as `mask`, a `tokens` or
  `maskPlaceholder` that is not `undefined`, passed to `createMask` or
  `update()`, throws `TypeError`; `undefined` removes the option as in D2, and
  those left from an earlier pattern are dropped by the merge.
- K5. **Not in this release:** a function as a mask, a function that chooses a
  pattern, the index of the shown pattern on the state, a list or a regular
  expression in attributes, kinds written by the page.

### List of patterns

`listMask(patterns, options?)`: `patterns` a non-empty array of pattern
strings, `options` the `tokens` and `maskPlaceholder` of `compileMask`, applied
to every pattern.

- L1. **Compile.** An empty list, a value that is not a pattern string, an
  invalid pattern, or a `maskPlaceholder` longer than one code point throws
  `TypeError` (a longer guide fits one pattern only). A one-code-point guide
  applies to every pattern (G1, G2 per pattern).
- L2. **Shown pattern.** A pattern **holds** `raw` when `raw` is not longer
  than its token slots and every character sits in a slot that accepts it
  unchanged (a `transform` applies to new input only, P1). The shown pattern is
  the first in list order that holds `raw`; it is derived from `raw` alone,
  never stored. `formatted`, the guide and `complete` are those of the shown
  pattern (S2, G3); `complete` means the shown pattern is full. Empty `raw`
  gives `''`.
- L3. **Reading into the list.** `i`, `j`, `head` and `tail` come from the state
  and the shown pattern (S4); for a whole value they are `0`, `0`, `''`, `''`.
  Every pattern that holds `head` reads the text for its slots from `i` with
  the reader the rule names (R2 or R3; one code point and the data reader have
  their own rules in L4 and L7). For the shown pattern the literals
  left of the selection start are not matched again (R2); for another pattern
  none of its literals before slot `i` count as matched. A pattern gives a
  candidate with the longest `k ≥ 1` such that `head + read[0, k) + tail` is
  held by some pattern of the list. Candidates rank:
  1. **keeps the data**: every code point the reading pattern's tokens accept
     was kept (what was dropped is only characters no token of that pattern
     accepts), `k` is the whole read, and the result's shown pattern (L2) is the
     pattern that read it; literals, the literals after the last slot included,
     and guide characters count as taken;
  2. more literals matched, counted only when the result's shown pattern is the
     pattern that read it;
  3. longer `k`;
  4. only for the whole-value read of D4 (an edit the adapter could not
     attribute), the pattern shown before the edit;
  5. list order.

  With no candidate an insertion is rejected (E2, the same object) and a whole
  value reads as empty `raw`.
- L4. **Insertion.** One code point (R1): the shown pattern is tried first, then
  the others in list order, and the first candidate wins. Text (R3: paste,
  drop, an insertion longer than one code point): the ranking of L3.
- L5. **Removal.** E4 to E8 on the shown pattern. A removal E8 rejects there is
  applied to `raw` and accepted when some pattern of the list holds the result;
  otherwise it is rejected.
- L6. **Caret.** When the shown pattern stays, E3 to E7 apply unchanged. When it
  changes, the caret goes right after `raw[0, n)` in the new pattern, before any
  literal that follows, where `n` is the raw index of the caret after the edit:
  after the last inserted character for an insertion, at the first removed
  character for a removal.
- L7. **Whole values.** The text reader (`createState`, `setValue`, an initial
  value, a form reset, a value written from outside, `format`) reads with R3,
  the formatted reader (D4 when the field held characters, `unformat`, the
  Angular validator in `formatted` mode) with R2, both ranked by L3. The data
  reader (`createStateFromRaw`, `setRaw`, `update`) keeps a `raw` some pattern
  holds as it is; otherwise every pattern reads it with R1 and the one that
  keeps the most wins, then list order.
- L8. **Ambiguous text.** Two raw values can show the same text
  (`['040', '0000']`: typed `12` and typed `142` both show `142`). A reader
  that sees the text only gets the reading L3 ranks first (here `12`, complete).
  Free text can also fit several patterns in ways no ranking settles: with
  `['+1 000', '00000']` the text `1234` reads as `+1 234`, complete, although
  `00000` shows `1234` exactly.
  This is an exception to the round trip of section 7 and to the agreement of
  N15 with the field: validate the raw value when the difference matters.
- L9. **Order is the page's.** The list is not sorted. A pattern is never shown
  when an earlier one holds every raw value it can hold (`0000` before `000`);
  the docs say so, the library does not detect it. Literals never choose a
  pattern (S1): a mark that tells formats apart has to be a token (`+4E …` with
  `E = /8/`, `+4N …` with `N = /9/`).

### Regular expression

`regexpMask({ accept, complete })`, both `RegExp`.

- X1. **Compile.** Each expression is matched against the whole value: compiled
  as `^(?:source)$` with its flags, `g` and `y` removed. The `m` flag and a
  missing expression throw `TypeError`. A value with a lone surrogate is never
  accepted, whatever the expression.
- X2. **State.** `raw` is the accepted text, as typed; `formatted` is `raw`;
  `complete` is `raw` not empty and matched by `complete`. Empty `raw` is always
  allowed and never complete. Offsets are UTF-16 (S3), raw indexes count code
  points (S4).
- X3. **Insertion.** An empty text is rejected (E2). When `accept` matches
  `head + text + tail`, the text is taken whole. Otherwise its code points are offered one at a time, and one is
  kept when `head + kept + code point + tail` is matched by `accept`. Nothing
  kept: rejected (E2), the same object. The caret goes after the last kept code
  point (E3).
- X4. **Removal.** E4, E6 and E7 with `formatted = raw`. A removal that leaves
  `raw` empty is always accepted; another result `accept` does not match is
  rejected (E8).
- X5. **Whole values.** Every reader is X3 with `head` and `tail` empty: the
  value whole when `accept` matches it, otherwise filtered. `format` and
  `unformat` give the result.
- X6. **The page's part.** `accept` has to match every value a user passes
  through, not only the final one, and the values `complete` matches; the
  library checks neither. Nothing is inserted: a separator the expression
  requires is typed by the user, and a code point that does not fit is dropped
  while the rest of the text is still offered (X3): with
  `accept: /\d{0,5}(-\d{0,4})?/` a pasted `123456789` keeps `12345` and a
  pasted `123456-7890` keeps `12345-7890`.

### Engine and adapters

- K6. The pure API takes a kind wherever it takes a mask: `createState`,
  `createStateFromRaw`, `applyEdit`, `format`, `unformat`. `compileMask` still
  compiles one pattern; given a kind it checks K1 and K4 and returns the kind,
  so code that compiles whatever `mask` holds needs no branch. Nothing else is
  exported for kinds.
- K7. The DOM adapter, the declarative layer and the React, Vue and Angular
  adapters reach a kind only through the operations of K1; a pattern string is
  compiled as before. Where an adapter takes a bare pattern string (Angular
  `cInputMask` and its validator, the Vue directive), it takes a bare kind too.
  When D4 reads a whole value into a kind, and when an edit begins on a value
  written from outside (D11), the caret goes after the raw characters the
  winning reading took from the text left of the element's caret; the part left
  of the caret is not read on its own. `sync()` places the caret as for a
  pattern.
- K8. The Angular validator (N15) takes a kind; its error carries the mask as
  given. A list: in `raw` mode the value passes when some pattern holds it and
  its shown pattern is full. In `formatted` mode, as in N15, a value its reading
  by L7 shows exactly passes when that reading is complete, and any other value
  passes as bare characters some pattern holds and fills. A
  regular expression: a value passes, in either mode, when `accept` takes it
  whole and `complete` matches it; a value the filter of X3 would change fails.
- K9. Screen readers, measured once with VoiceOver on macOS 14 (Chromium 161,
  Safari 17.6): when a list switches patterns, Chromium reads the value from the
  first changed character (`.345.678/9012`) and Safari the typed character and
  the last group (`2`, `9012`), or the whole value after Backspace; nothing says
  that the format changed. A character a regular expression drops is silent in
  Chromium, and Safari reads it with the value. The library announces nothing
  (D9a). Not measured: paste, NVDA, JAWS, TalkBack, iOS.
