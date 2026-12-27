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
patterns and a regular expression for the whole value (section 13), numbers
and currency amounts (section 14), and dates and times (section 15): no optional
or repeating sections, functions as masks, eager literals or overwrite mode.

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
  formatted: string  // what the field shows: raw with its literals, then typed literals (S6)
  selection: { start: number, end: number, direction: 'forward' | 'backward' | 'none' }
  complete: boolean  // every token slot is filled and no typed literal follows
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
- S6. **Typed literals.** The one exception to S2: literals of the next slot that
  the user typed after the last filled one stay in `formatted` exactly as typed,
  until a character is stored or removed. `+`, `+4` and `+48 ` are such texts in
  `+48 000 000 000`, with `raw` `''`; `12/` in `00/00/0000` is one with `raw`
  `'12'`; `(` typed into an empty `+1 (000) 000-0000` shows `(`, and `+1 (5` once
  the `5` is stored. Where the literals already stand (a guide, the literals
  after the last slot) nothing is added. They are not a part of `raw` while the
  text goes on with the literals; characters that turn out to be something else
  are read as data (`+41` gives `raw` `41`, E1a). A `formatted` that holds them
  reads back to the same `raw`, and `complete` is `false` while they stand: in a
  list they can follow a full pattern (`12345-` in `['00000', '00000-0000']`).

## 3. Reading text

Three readers turn text into token characters for slots starting at slot `i`.
All stop when the mask is full.

- R1. **Data reader** (one typed character, `setRaw`, `update`): each code point
  is offered to the next free slot; accepted → stored; not accepted → dropped.
  Literals are never matched, so typing `4` into an empty `+48 000 000 000`
  gives `+48 4`.
- R2. **Formatted reader** (the field's own value after an edit the adapter
  could not attribute, `unformat`): walks the mask. A code point the slot does
  not accept that equals a literal still standing between the current position
  and the next token slot consumes the literals up to and including it. A code
  point the slot accepts is stored (the remaining literals of the run are
  skipped), unless R2a reads it as a literal. Any other code point is dropped as
  noise, without skipping a literal. The literals that already stand left of the
  selection start are not matched again (`0400`, `1423` with `23` selected, paste
  `4-5` → `1445`).
- R2a. **Literals the slot itself accepts** (`48` in `+48 000 000 000`, `7` in
  `00-7-00`) are matched as a group: the text has to go on with the whole
  group, or end inside it. Otherwise its characters are data: `812 345 678` and
  `412 345 678` keep all nine digits, `+41 123 456 789` keeps its `41`. A text
  with separators that begins with the whole group is read as having the prefix
  (`48 123 45 67` → `1234567`): nothing in it tells the two apart.
- R2b. A whitespace character does not skip literals the slot accepts: in
  ` +48 123 456 789` and ` 48 123 456 789` the leading space is noise and not the
  space after `48`.
- R3. **Text reader** (paste, drop, `setValue`, initial value, form reset, a
  value written from outside, `format`, a typed insertion longer than one code
  point): when every code point of the text is accepted as data and the text is
  no longer than the free slots, it is data (R1); otherwise it is read with R2.
  `+48 123 456 789`, `+48123456789`, `48123456789`, `123456789` and
  `tel:+48 123 456 789` all read as `123456789`; `812345678` and `481234567`
  are nine digits for nine slots and stay as they are.
- R4. A text of which every code point matched a literal before the first slot
  reads as typed literals (S6) and stays as it is: `+48` → `formatted` `+48`,
  `raw` `''`. A text that also holds data, or a character that is neither
  (`(___) ___`), keeps none.

## 4. Edits

`applyEdit(mask, state, edit) → state`. Pure. Returns the **same object** when
nothing changes.

```ts
type Edit =
  | { type: 'insert', text: string }           // R3; for one code point that is R1, then a literal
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
- E1a. **Typing gives what pasting gives.** After typed literals (S6) that stand
  left of the caret the inserted text is read with R3 together with them: `+`,
  `4`, `8`, ` `, `1` shows `+48 1`; `+`, `4`, `1` shows `+48 41`; `12-7-34` typed
  into `00-7-00` is `1234`. Where nobody typed a literal, a character the slot
  accepts is data (R1): `4` shows `+48 4` and `481234567` stays nine digits.
  Literals the guide shows were not typed, so they are never read as data: a
  character at the next empty slot is data for that slot, and a longer text is
  read as one inserted right after the last filled slot (`2026` pasted anywhere
  in the guide of `12/31/20__`, mask `00/00/2\000`, gives `12/31/2026`). Only a single character with
  the caret inside the run is read together with the part of the run left of it,
  because typing got the caret there (E10): `12/26` typed into `00/2\000` gives
  `12/2026`, as `12/2026` does.
  A text longer than one character that begins with the first literal of the run
  starts it over and is read alone, when the slot does not accept that literal:
  `+48 ` typed, then `+48 123` pasted, is `123`. A single character never does:
  `+` typed after `+48 ` is rejected.
- E1b. **Limits of E1a.** A mask cannot tell a literal the slot accepts from data.
  `ID-XY` typed into `ID-aa` gives `ID-ID` (pasted: `ID-XY`), because nothing
  comes before the `I`. After a typed or pasted `+` a number that itself begins
  with the prefix loses those digits (`+481 234 567` → `1234567`). In `00-7-00`
  the text `12-73` reads the `7` as the literal, `1273` reads it as data. With a
  guide, a character typed where the user clicked inside a run of such literals
  is read with the ones left of it (`PL56 12|34`, `9` → `129`).
- E2. No such prefix with `k ≥ 1`, and not E10 → **rejected**: the state is returned
  unchanged, selection included (a selected range is not deleted by a rejected
  character). So is an empty text, and one that only makes data of the literals
  typed before it (`+4`, then `x`). Every `k` is tried from the longest down: `0a0` with `1`, paste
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
- E10. **Insertion of literals.** An insertion that holds no data and whose every
  code point matches a literal between the caret and the next slot is accepted.
  At the end of the value it stays as typed literals (S6) with the caret after
  them. Where the literals already stand, only the caret moves past them: before
  other characters, in a guide (`/` typed at `12|/__/____` gives
  `12/|__/____`), before the literals that end the mask, and among typed ones
  (`4` typed at `+|48` keeps `+48`). A selected range is removed when nothing
  follows it (`+` typed over the whole value, `4` over the `48` of `+48`); with
  characters after it the insertion is rejected. So is a literal that already
  stands left of the caret, unless a longer text starts the run over (E1a).
- E11. **Removal of typed literals.** A removal that starts after the last filled
  slot cuts them there, with those after it: Backspace after `+48` gives `+4`,
  Backspace at `+4|8 ` gives `+`, and with `raw` `''` the whole text can be
  removed. A removal of a character drops them.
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

- H1. The library keeps its own undo stack: at most 100 states. A write to
  `value` from script breaks the browser's own stack, so native undo is not
  relied on.
- H2. Every user edit that changes `raw` or the typed literals pushes the state
  before it, with the selection the field had when the edit began, and clears
  redo. Undo and redo restore that state. An insertion that only moves the caret
  (E10) is no such edit.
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
  applied as `insert` (`paste` for `insertFromPaste`,
  `insertFromPasteAsQuotation`, `insertFromDrop`, `insertFromYank`). Otherwise, and for `insertReplacementText`, for an `input`
  with no `beforeinput` (autofill) and for an input type that does not start
  with `insert` or `delete`, the whole value is read and the caret is put after
  as many token characters as stand left of the element's caret. An `input`
  event with no open transaction and the value the state already holds is
  ignored, selection included. The formatted
  reader (R2) is used when `raw` was not empty, because the value is then the
  field's own text with an edit in it; the text reader (R3) is used when `raw`
  was empty, also with typed literals in the field, because the whole value came
  from outside (an autofilled `481234567` stays nine digits).
- D5. Resolving a deletion: a selected range is deleted (E4, E5, E11). With a
  collapsed selection the range the browser removed is the one that starts at
  the element's caret; when it holds a token character or typed literals it is
  deleted, when it holds only other literals the edit is E6 or E7 at the recorded
  caret. This covers
  character, word and line deletion. A value that is not the previous value
  minus that range falls back to the whole-value read of D4.
- D6. Composition: nothing is reconciled between `compositionstart` and
  `compositionend`; `compositionend` resolves one insertion (D4) against the
  selection recorded at `compositionstart`, so one committed character is read
  as data (R1). A composition that ends with the value the mask shows writes
  nothing (cancelled, or committing the character it replaced): the text and
  the caret stay as the browser left them, so a selected separator is not read
  as typed again and the next character goes where the browser put the caret.
  On a value written from outside the composition is attributed like any
  other edit (D11). `input` events that carry `isComposing` are ignored.
  Driven in the suite only in Chromium, through the DevTools protocol.
  Measured in Safari 17.6 on macOS 14 with the Japanese Romaji IME, each
  composition started in an empty field: the browser's last `input` of a
  commit (`insertFromComposition`, with `isComposing`) arrives before
  `compositionend`; a composition cancelled with Backspace or a second Escape
  ends with `deleteCompositionText` and empty data, and the mask writes
  nothing. Not measured: a composition inside a value, Android keyboards.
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
  changes `raw` or the typed literals, after the element holds the new value.
  It is not called for
  `setValue`, `setRaw`, `update`, initialization or a form reset. A silent
  write that changes neither `raw` nor the element's value keeps the caret and
  the history, unless `update()` changed the mask (K3). `setValue` and `setRaw` read `null` and `undefined` as `''` and
  anything else through `String()`.
- D9a. `onReject(text, state)` is called once when an insertion the adapter
  could attribute (D4) is rejected as a whole (E2), with the text the browser
  inserted, after the previous value is restored. It is not called for a literal
  typed where the mask shows it (E10), for a paste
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
  written from outside, then `3` typed at its end, gives `+48 412 3`). When
  the written text is the text the mask shows for it (spaces of Unicode Zs
  match each other), its offsets are the state's offsets, so Backspace, Delete
  and typing act on it as on the masked text: `+48 412 345 678` written, Delete
  at 3 removes `4` and leaves the caret at 3. In any other written text an
  offset goes where the text reader puts it, after the raw characters before it
  (the caret after `x` in `12x34` goes after `2`), and a selection of the whole
  written text is the whole value. Where the reader puts the parts in another
  order (T11), a range of the written text can come out backwards or take in
  characters that were not in it. A range that ends before it starts, or that
  would hold more raw characters than were selected and one more (the zero of
  T11), is only its end: Backspace after the `T` of a written
  `2026-12-10T09:30` in `dd/MM/yyyy HH:mm` removes one digit
  (`10/12/202 09:30`), and on `10T09:30` it removes nothing. This limits the
  damage and does not make such a range exact: after the `T` of a written
  `12-10T09:30` in `dd/MM HH:mm` Backspace still removes both digits of the
  month. Only `sync()` before the edit does.
  Backspace or Delete with a collapsed selection whose range is empty after that
  removes the raw character E6 or E7 removes, also next to
  a written character the mask does not show: Backspace after the `x` of a
  written `12x34` in `00-00` removes `2` (`13-4`). A page that writes the
  element's value calls `sync()` after it, so the field shows the text the mask
  reads before the user edits it. When
  the text reader reads such a value as empty although it holds characters (a
  number the mask cannot read, `12.3456` in a field with two fraction digits;
  a pattern's placeholder guide), the edit is attributed
  against that empty value like any other: a digit typed after `12.3456`
  starts a new value, `7`, Backspace empties the field, and `1` typed after a
  written `dd/mm/yyyy` gives `1d/mm/yyyy`. The adapter cannot tell a text the
  mask cannot read from one that reads as empty, so it does not try to keep
  the first for correction. Nothing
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
  user edit changed the text since the last trusted `change` or focus and the value
  differs from the value then. WebKit runs in CI only.
- D14. Initial value: a non-empty element value is read with the text reader and
  written back formatted, with no event. A prefix alone (`+48 `) stays (R4): the
  field is then not empty for `required`, while `raw` is `''`.
- D14a. Typed literals stay in the field after blur, as in a plain input, and a
  form sends them. `complete` tells whether the value is finished.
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
  `required`; the native `placeholder` attribute covers the empty field. A
  prefix typed by hand (S6) shows without the guide until the first character
  is stored.
- G4. The selection of the state reaches no further into the guide than the next
  empty slot: it is clamped to the offset of that slot (`12/|__/____`; the whole
  text when the mask is complete). Backspace there removes the last character
  and leaves the caret where that character stood (E6). The library still does
  not move a caret the user put into the guide. An edit with the caret inside
  the guide is applied at the end of the filled part: a character is appended,
  Backspace and a word or line deletion that took only guide characters remove
  the last character, Delete removes nothing. Undo restores the clamped
  selection.
- G5. `raw`, `complete` and every edit rule are unchanged. The formatted reader
  (R2) walks the guide by position: past the first slot of the mask the
  placeholder character of the slot it stands at counts as that slot being
  empty, so fixed characters further on are matched as fixed characters and
  never stored (`aa 00 kg` with `b` shows `b_ __ kg` and reads back as `b`;
  `/__/20__` pasted after the `12` of `12/__/20__` changes nothing). What
  stands past the last slot is dropped. A character typed into the guide is
  stored in the next free slot when that slot accepts it.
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
  text is not read a second time. When that happens before the first attach has
  told the page about a start value it formatted, as under StrictMode, the
  second attach tells it (A4).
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
  `onValueChange` also reports a state that changed without an edit, once its
  `formatted`, `raw` or `complete` differs from the last state reported (before
  the first, an empty field that is not complete): a default value at attach, a
  changed option, a value written by the parent. A state counts as reported once
  it is delivered: when the ref is detached and attached again before that, the
  new attach reports the state it finds. `getInputMask` also gives the state,
  but reading it renders nothing.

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
  exposes nothing (CoreUI's `CFormInput` before `@coreui/vue` 5.12.0 and
  `@coreui/vue-pro` 5.24.0) has no element to start from: put the ref on an element around it or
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
  is gone. `onValueChange` also reports a state that changed without an edit,
  once its `formatted`, `raw` or `complete` differs from the last state
  reported (before the first, an empty field that is not complete): a default
  value, a changed option, a value written by the model. `getInputMask` also
  gives the state, but reading it renders nothing. A state change made while
  the mask handles the event re-renders before Vue's own listener has read the
  field, and `v-model` writes the old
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
  `formatted`, `raw`, `complete`. Without a mask they are empty. The directive
  sets no validity: the page reads `complete()`, as with a plain input. The
  signals describe the field, not the control, which can hold a written value
  the field does not show (N3) or lag until blur (N8).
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
  undo history stay. An empty value is always written, because in `raw` mode it
  is also the value of a field that shows a prefix typed by hand (S6).
- N4. **View to model.** Every edit the core reports (D9: one that changed the
  raw value or the typed literals, undo and redo included) calls the control once, inside the Angular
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
- I7. **Script-tag build.** `dist/coreui-input-mask.min.js` is the main entry,
  without `dateMask` and `numberMask`, plus `auto` as one classic script with the global
  `CoreUIInputMask`; `dist/coreui-input-mask.esm.min.js` is the same as one
  module. `numberMask` comes in its own pair, `dist/coreui-input-mask-number.min.js`
  with the global `CoreUIInputMaskNumber` and
  `dist/coreui-input-mask-number.esm.min.js`, and `dateMask` in
  `dist/coreui-input-mask-date.min.js` with the global `CoreUIInputMaskDate` and
  `dist/coreui-input-mask-date.esm.min.js`, so a page without numbers or dates
  does not load them. A kind from these files works in the
  main file's functions whichever loads first (K1, I8); the files have to be of
  the same version. `unpkg` and `jsdelivr` in `package.json` name the main
  classic file.
- I8. **Several copies.** The instances and the mark of a scanned field are
  kept once per page, under `Symbol.for('coreui.input-mask@1')` and
  `Symbol.for('coreui.input-mask@1.declared')` on `globalThis`, so two copies
  of the library (the script tag twice, the script tag next to a bundle) do not
  mask a field twice and either copy can update or look up a field. What is
  stored under these keys is the public `InputMask`; a release that changes it
  incompatibly takes new keys.
- I9. **Types of the globals.** `@coreui/input-mask/global` declares the global
  `CoreUIInputMask` as the exports of the main script-tag file, read-only
  because the file defines them as getters, and
  `@coreui/input-mask/global-number` and `@coreui/input-mask/global-date` declare
  `CoreUIInputMaskNumber` and `CoreUIInputMaskDate` the same way for the number
  and the date file; the `.esm.min.js` modules define no global. They are
  separate entries, so a project that loads only the main file does not see
  the other two as declared. They carry types only: a project takes
  them with `/// <reference types="…" />` or `compilerOptions.types`, and
  nothing is imported at run time. A declaration holds for the whole project,
  not for the file that references it. They resolve through `exports`, which
  `moduleResolution` `node16`, `nodenext` and `bundler` read. A project that
  sets `typeRoots` finds them by the reference only: TypeScript then looks for
  the names of `compilerOptions.types` in those folders alone.

## 13. Mask kinds: a list of patterns and a regular expression

```js
import { createMask, listMask, regexpMask } from '@coreui/input-mask'

createMask(taxId, { mask: listMask(['000.000.000-00', '00.000.000/0000-00']) })
createMask(pin, { mask: regexpMask({ accept: /\d{0,4}/, complete: /\d{4}/ }) })
```

Everywhere a mask is taken (`createMask`, `update`, the pure API, the adapters)
it may be a pattern string or a **kind** made by
`listMask`, `regexpMask`, `numberMask` (section 14) or `dateMask` (section 15); the pure API also takes a
compiled pattern, as before. Attributes take a pattern only (I1): a kind is set from script.

- K1. **A kind carries its own operations.** `listMask`, `regexpMask`,
  `numberMask` and `dateMask` return read-only objects with `type` (`'list'`,
  `'regexp'`, `'number'`, `'date'`), `version: 1` and the operations the engine calls; a compiled
  pattern has `type: 'pattern'`. The shared entry points (`createMask`, the
  pure API, the declarative layer) depend only on fixed patterns and on
  calling those operations, so a bundle holds the code of a kind only when it
  imports the kind's factory; the build checks that `createMask` and `format`
  alone contain none of them. A kind made by
  one copy of the library works in another copy of the same `version` (I8). A
  kind of an unknown `type` or `version` throws `TypeError` where a mask is
  taken. Writing a kind by hand is not supported in this release.
- K2. **Same state, same rules around it.** A kind produces `MaskState` (S3,
  S4, E9 and the adapter rules apply unchanged). `applyEdit` returns the same
  object when nothing changes. Undo and redo restore the states the history
  holds (H1), without reading them again.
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
  pattern (S2, G3); `complete` means the shown pattern is full and no
  typed literal stands after it (S6). Empty `raw` gives `''`, or typed literals.
- L3. **Reading into the list.** `i`, `j`, `head` and `tail` come from the state
  and the shown pattern (S4); for a whole value they are `0`, `0`, `''`, `''`.
  Every pattern that holds `head` reads the text for its slots from `i` with
  the reader the rule names (R2 or R3; the data reader has its own rule in L7).
  What stands left of the selection start counts as L4 says. A pattern gives a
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

  A pattern of which the text matched literals only (E10, R4) gives a candidate
  too, with `k = 0` and `raw` unchanged; it is ranked like the others, so `+4`
  typed into `['+4E 000', '+000 000']` with `E = /8/` waits for the next digit.
  Moving the caret over the literals that end the mask counts no literal, so a
  longer pattern that stores the character wins.
  With no candidate an insertion is rejected (E2, the same object) and a whole
  value reads as empty `raw`.
- L4. **Insertion.** The ranking of L3, for one code point and for longer text.
  Every pattern reads the text as E1a says, with what stands left of the caret.
  After typed literals (S6) every pattern counts in L3 as the shown one: they
  may be the prefix of a longer pattern, so `+1 (555) 123-4567` typed into
  `['000-0000', '+1 (000) 000-0000']` keeps the `1` out of `raw`, although the
  short pattern shows the first digits. Only the
  shown pattern moves the caret over literals that already stand (E10). Typed
  literals may belong to a pattern that is not the shown one (`(` in
  `['000-0000', '(000) 000-0000']`); they choose no pattern (L9), so they go when
  the next character is stored and the shown pattern has none there, and where a
  guide is shown, which leaves no room for them, they are rejected. Typed over a
  selection, they stand in the pattern that holds what is left (`) 555-0199`
  selected in `+1 (212) 555-0199`, `)` typed, gives `212)`).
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
  the formatted reader (D4 when `raw` was not empty, `unformat`) with R2, both ranked by L3. The data
  reader (`createStateFromRaw`, `setRaw`, `update`) keeps a `raw` some pattern
  holds as it is; otherwise every pattern reads it with R1 and the one that
  keeps the most wins, then list order.
- L8. **Ambiguous text.** Two raw values can show the same text
  (`['040', '0000']`: typed `12` and typed `142` both show `142`). A reader
  that sees the text only gets the reading L3 ranks first (here `12`, complete).
  Free text can also fit several patterns in ways no ranking settles: with
  `['+1 000', '00000']` the text `1234` reads as `+1 234`, complete, although
  `00000` shows `1234` exactly.
  This is an exception to the round trip of section 7: read the raw value when
  the difference matters.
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
  `cInputMask`, the Vue directive), it takes a bare kind too.
  When D4 reads a whole value into a kind, and when an edit begins on a value
  written from outside (D11) that is not the text the mask shows for it, the
  caret goes after the raw characters the winning reading took from the text
  left of the element's caret; the part left of the caret is not read on its
  own. `sync()` places the caret as for a
  pattern.
- K9. Screen readers, measured once with VoiceOver on macOS 14 (Chromium 161,
  Safari 17.6): when a list switches patterns, Chromium reads the value from the
  first changed character (`.345.678/9012`) and Safari the typed character and
  the last group (`2`, `9012`), or the whole value after Backspace; nothing says
  that the format changed. A character a regular expression drops is silent in
  Chromium, and Safari reads it with the value. The library announces nothing
  (D9a). Not measured: paste, NVDA, JAWS, TalkBack, iOS.

## 14. Numbers and currency amounts

```js
import { createMask, numberMask } from '@coreui/input-mask'

const amount = numberMask({ locale: 'pl-PL', currency: 'PLN', min: 0 })

createMask(price, { mask: amount })
amount.pad(instance.raw) // '5' → '5.00', for the page to write back
```

`numberMask(options?)` makes a kind (section 13: K1 to K7 and K9 apply) of `type:
'number'`. The value is an exact decimal string; the field shows it the way
`Intl.NumberFormat` shows a number in the locale, and every edit is applied to
the value, never to the text.

### Options

- M1. **Options.** All optional.
  - `locale`: a locale `Intl.NumberFormat` takes, requested with `'en-US'` as
    the fallback (`[locale, 'en-US']`), so neither an omitted nor an
    unsupported locale falls back to the runtime's own: a server and a browser
    render the same text. `-u-nu-` extensions are honoured (`'ar-EG'` shows
    Arabic-Indic digits, `'en-US-u-nu-fullwide'` full-width ones).
  - `currency`: an ISO 4217 code; the currency style of `Intl.NumberFormat`
    places the symbol, the spacing and the sign as the locale does.
  - `prefix`, `suffix`: literal strings put right before the first digit and
    right after the last number character, inside the locale's sign and marks
    (`-$5`). Not together with `currency`.
  - `decimalSeparator`, `groupSeparator`: replace the locale's characters in the
    text; `groupSeparator: ''` turns grouping off.
  - `maximumFractionDigits`: an integer from 0 to 100, as `Intl.NumberFormat`
    takes; 0 makes an integer field.
    Without `currency` there is no limit; with it, the currency's
    (`resolvedOptions()`: USD, EUR, PLN 2, JPY 0, KWD 3).
  - `minimumFractionDigits`: an integer from 0 to 100, used by `pad` only (M3).
    Without `currency` 0, with it the currency's; a default above
    `maximumFractionDigits` is lowered to it (`currency: 'USD',
    maximumFractionDigits: 0` is an integer field and pads nothing).
  - `maximumIntegerDigits`: a safe integer from 1, no limit by default. The library's
    own option: `Intl.NumberFormat` has no such one.
  - `min`, `max`: inclusive bounds, each a decimal string (`-?[0-9]+(\.[0-9]+)?`)
    or a safe integer. A number with a fraction is refused because it is not
    the decimal it was written as (`99999999999999.99` is
    `99999999999999.98`).
- M2. **Compile.** `TypeError` for: `currency` with a `prefix` or `suffix` that
  is not empty (an empty affix is no affix); a
  fraction or integer limit that is not an integer in its range; a
  `minimumFractionDigits` given above `maximumFractionDigits`; a bound that is
  neither a decimal string nor a safe integer; `min` above `max`; a
  `decimalSeparator` that is empty, longer than one code point or white space;
  a `groupSeparator` longer than one code point;
  equal decimal and group separators in force; a separator, prefix or suffix
  that holds a digit (`\p{Nd}` or one of the locale's digits, such as `一` in
  `zh-CN-u-nu-hanidec`), a minus sign or a bidi mark. A currency symbol that
  holds a separator (`kr.` in `da-DK`, `ج.م.` in `ar-EG-u-nu-latn`) is fine:
  the readers take the affixes off whole before any separator (M10). A currency that
  `Intl.NumberFormat` refuses, and a locale it cannot parse, throw what it
  throws (`RangeError`). Options that are not listed are ignored, as
  `Intl.NumberFormat` ignores them.
- M3. **`pad(raw)`** is a method of the kind and touches no field. For a raw
  value with at least one digit it adds zeros to the fraction up to
  `minimumFractionDigits` (`5` → `5.00`, `5.` → `5.00`, `5.1` → `5.10` in
  USD); anything else (`''`, `-`, a value the kind does not hold) comes back
  unchanged. It never removes a digit, never rounds and never strips leading
  zeros. The page writes the result itself (`setRaw`, the framework's model);
  `setRaw` fires no `onValueChange` (D9), so a framework model is updated by the
  page. The library pads nothing on its own: not while typing, not on blur,
  not in `format`.

### Value and text

- M4. **Raw value.** `raw` is `''`, `-` or `-?[0-9]+(\.[0-9]*)?` in ASCII:
  digits as typed (`007`, `12.00` stay), a dot for the decimal, no grouping,
  no affix. A `.` always has a digit before it. Within the limits: no `.` when
  `maximumFractionDigits` is 0, no more fraction digits than it allows, no
  more integer digits than `maximumIntegerDigits`, and no sign unless
  negative values are allowed (M21).
- M5. **Complete.** `complete` is true when `raw` is `-?[0-9]+(\.[0-9]+)?` and
  lies within `min` and `max`, compared as decimals (`-0` equals `0`). `''`,
  `-` and `12.` are never complete. Padding has no part in it: `5` is complete
  in a USD field.
- M6. **Text.** Empty `raw` gives `''`. Otherwise the text is what one
  `Intl.NumberFormat` call gives for a stand-in of the value: the signed
  `BigInt` with as many integer digits as `raw` (`1000n` for `1234` and for
  `0007`, `-1n` for a lone `-`), formatted with exactly one fraction digit.
  Every part of the result stays as the locale gives it (sign, currency,
  literal and bidi marks, group separators), except that the integer parts
  receive the digits of `raw` in order, the fraction part receives the whole
  fraction of `raw`, the decimal part stays only when `raw` has a `.`, and a
  lone `-` keeps no integer part. Digits are shown in the locale's numbering
  system. `prefix` stands right before the first integer part, `suffix` right
  after the last number part; the separator options replace the decimal and
  group parts. Grouping follows the locale for the number of integer digits,
  leading zeros included (`pl-PL` `1234`, `12 345`; `en-US` `0,007`; `en-IN`
  `12,34,567`). Measured in Node 26.12.1: the rendering equals
  `Intl.NumberFormat` on the exact decimal string for 34 locales, nine
  currencies and none, both signs (`scripts/probes/input-mask-numbers/` in the
  development workspace); browsers are not measured.
- M7. **Offsets.** Every UTF-16 unit of the text belongs either to a raw
  character (a digit, which can take two units, the decimal, the sign) or to a
  literal (a group separator, the currency, an affix, a space, a bidi mark).
  `rawIndex(p)` counts the raw characters wholly left of `p` (S4).
- M8. **Caret.** After an edit that changes `raw` the caret is put after `n`
  raw characters (`n` from E3, E4, E6, E7: after the last inserted character,
  at the first removed one): right after the `n`-th raw character, before any
  literal that follows it; when those `n` characters are only the sign, at the
  place of the first digit, after the literals in front of it (`-$|5`,
  `€ -|5`; `-$|` and `-| zł` for a lone sign); when they are none, right before
  the first raw character (`$|5`, `|-$5`), so a selection read from text (K7)
  that starts at the sign keeps the sign in it. M15 and M18 have
  their own exceptions; a selection edit, E5 and a rejected edit keep the
  selection they define. The library still does not move a caret the user
  placed (S3).

### Readers

- M9. **Data reader** (`createStateFromRaw`, `setRaw`, `update`): a `raw` the
  kind holds (M4) is kept exactly; one it holds once the zeros at the end of
  the fraction are dropped, and a `.` left alone with them, is kept that way
  (`5.00` in a JPY field is `5`, the same amount); anything else gives empty
  `raw`. Nothing is read through the locale: `1,234` and `1e5` are not raw
  values. An `update()` to a mask that holds the value in neither way (fewer
  fraction digits that are not zeros, fewer integer digits, no negatives)
  empties it, and the framework adapters report the change (A13, V6, N5).
- M10. **Text reader** (paste, drop, an insertion longer than one code point,
  `setValue`, an initial value, a form reset, a value written from outside,
  `createState`, `format`). The text is read whole, and is a number or nothing:
  1. Bidi marks are dropped wherever they stand, white space at both ends.
  2. The affixes are the literal runs the mask itself shows before the first
     and after the last number character (M6), for a positive and for a
     negative value: the currency as the locale writes it, `prefix`, `suffix`,
     with their spacing. They are matched as whole strings at the start and at
     the end, white space inside them not counted; the sign may stand before
     or after the leading run (`-$5`, `$-5`, `€ -5`). This comes before
     any separator is read, so the dots of `ج.م.` are not separators. Any other
     letter or symbol makes the text unreadable.
  3. One sign: `-`, U+2212, the full-width U+FF0D or the locale's minus sign.
     Two signs, a sign after the digits, parentheses, an exponent (`1e5`) and
     an en dash make the text unreadable.
  4. Digits are ASCII, the locale's, Arabic-Indic, extended Arabic-Indic and
     full-width; they are stored in ASCII.
  5. Separators. A **local reading** takes the separators in force: the
     decimal (`decimalSeparator` or the locale's) once, and the group
     separator (`groupSeparator`, otherwise the locale's even when grouping is
     off, unless it is the decimal in force; any of U+0020, U+00A0, U+202F,
     U+2009 when it is a space; a tab or a line break is never a group
     separator) between groups of the locale's sizes
     (`1,234,567`; `12,34,567` in `en-IN`; the first group may be short). When
     the text does not read that way, a **foreign reading** takes the last
     separator as the decimal when it occurs once and is a character M14 takes
     as a decimal (so `12٬5` in `ar-EG` and `12'5` are unreadable), and one
     other character of `.`, `,`, `'`, U+2019, U+066C or one of the four spaces
     as the group separator, between
     groups of three or of the locale's sizes (`1.234,56` in `en-US`,
     `1,234.56` in `de-DE`, `$ 1 234,56` in a USD field). A single separator
     with valid groups reads locally (`1,234` is `1234` in `en-US`, `1.234` is
     `1234` in `de-DE`); one without valid groups is the decimal (`12,5` is
     `12.5` in `en-US`), and so is a single separator the locale does not use
     (`1.234` in `fr-FR` is `1.234`). A text with no decimal and two or more
     separators of one character, or one that cannot be a decimal (a space,
     `'`, U+2019, U+066C), all between valid groups, is an integer
     (`1,234,567` in `en-IN`, `1.234.567` in `en-US`, `1 234` in `en-US`). The
     full-width U+FF0C and U+FF0E are read as `,` and `.` (`１，２３４` in
     `ja-JP` is `1234`), unless one of them is the separator in force. A decimal with no digit before it reads as `0.` (`.5`
     is `0.5`).
  6. The result has to meet M4 as it stands; otherwise the text is
     unreadable. Zeros at the end of the fraction are not dropped here, unlike
     M9: the text is the user's, and an edit attributed against it has to find
     every character (`5.00` pasted into a JPY field is rejected).

  An unreadable text inserted by an edit is rejected (E2, the same object), and
  so is one that carries no digit, decimal or sign (`$`, a space); as a whole
  value it gives empty `raw`. Nothing is kept from part of a text: a
  shortened amount is a different amount. A form reset reads the default text
  with the mask in force (D12), so a page that changes the locale also writes
  the default text the new locale reads.
- M11. **Formatted reader** (an edit the adapter could not attribute when
  `raw` was not empty, D4; the kind's `createStateFromFormatted` of K1;
  `unformat`; nothing else). The field's own text: the affix runs of M10 are taken off whole at
  the start and the end, bidi marks and the group separator in force are
  skipped wherever they stand, digits of M10 are digits, the decimal in force
  and any other character M14 takes as a decimal is the decimal, a minus sign
  before the first digit is the sign, also after a skipped separator (`,-12`
  reads `-12`). Any other character, a second decimal or
  a second sign makes the text unreadable: an edit the mask cannot read gives
  `previous` (nothing changes), and without `previous` the result is empty
  `raw`. A result that does not meet M4 as it stands is unreadable too. An
  autocorrection that replaces the whole value goes this way (D4), so a group
  separator in it is skipped: `12,50` replacing `7` in `en-US` gives `1250`,
  where a paste gives `12.50`; the adapter cannot tell such a replacement from
  a correction of one word.
- M12. **Round trip.** For every `raw` the kind holds, `createStateFromRaw`
  gives the text of M6, and `unformat` of that text gives `raw`. `format` reads
  its argument as text (M10), so a raw value whose dot the locale reads as a
  group separator is formatted as an integer (`format('1.234', de)` is
  `1.234` for 1234): pass raw values to `createStateFromRaw`. This is an
  exception to the round trip of section 7, as L8 is.

### Edits

`i`, `j`, `head`, `tail` as in section 4, through M7. An insertion at raw index
0 of a negative value with nothing selected (a digit, a decimal, a text without
a sign) goes after the sign; with a selection it replaces the selection, the
sign included when selected.

- M13. **A digit** (one code point of M10, step 4) replaces the selection and
  is stored in ASCII. Rejected (E2) when the result has more fraction or
  integer digits than the limits allow; a full fraction takes no digit, also
  in the middle (the tail is never dropped, E1). A leading zero is a digit
  like any other.
- M14. **A decimal** (one code point: `decimalSeparator` when given, `.`, `,`,
  the locale's decimal separator, U+066B, U+FF0E, U+FF0C), in every locale and
  also when it is the locale's group separator (`,` typed in `en-US` is the
  decimal):
  - rejected when `maximumFractionDigits` is 0;
  - when no `.` of `raw` stands outside the selection, a `.` replaces the
    selection; the digits after it become the fraction and the edit is
    rejected when there are more of them than the limit allows. With no digit
    before it a `0` is put in front (`.` in an empty field gives `0.`, after a
    lone `-` gives `-0.`);
  - when a `.` of `raw` stands outside the selection: with the caret collapsed
    right before it, the caret moves after it and nothing else changes;
    anywhere else rejected.

  Other separators typed alone (a space, U+00A0, U+202F, `'`, U+066C), unless
  given as `decimalSeparator`, are rejected. Typing `1,234` by hand in `en-US`
  therefore gives `1.23` with two fraction digits, and `1.234` with three or
  more, an amount a thousand times smaller. The reason is touch keyboards,
  whose one decimal key is a `,` or a `.` by the device's settings, not the
  page's (WebKit bug 247242), so a field that refused it could not take a
  fraction at all. Text is read by M10, so a pasted `1,234` is `1234`.
- M15. **A minus sign** (`-`, U+2212, U+FF0D, the locale's minus): rejected
  when negative values are not allowed (M21). With a collapsed selection it
  changes the sign of the value (adds a leading `-` or removes it), and the
  caret stays after the same digits and decimal as before (`-$12.|34` gives
  `$12.|34`). In an empty field it gives a lone `-`, and on a lone `-` it
  gives `''`. With a selection it replaces the selection like any typed
  character and is rejected when the result does not meet M4 (select all and
  `-` gives a lone `-`); a `.` left with no digit before it gets a `0` in
  front, selected, as in M18 (`[0].56` and `-` gives `-[0].56`).
- M16. **Any other code point** typed alone (a letter, `+`, a space, a symbol)
  is rejected (E2).
- M17. **Text** (M10) replaces the selection. With the whole value selected, or
  an empty field, the result is the reading. Otherwise the text is read as a
  fragment: the affixes and separators of M10, at most one decimal with or
  without digits before it (`.5` after `12` gives `12.5`), and a sign only
  when the fragment goes to raw index 0 and `raw` has no sign outside the
  selection; its sign, digits and decimal are put into `raw` at `[i, j)`
  (`-3` pasted before `12` gives `-312`). The edit is rejected as a whole when the text is
  unreadable or the result does not meet M4, a second decimal included (E2);
  the caret goes after the last inserted character (M8).
- M18. **Removal.** E4 to E7 with M7: a range with raw characters removes them,
  a range with only literals removes nothing (E5); Backspace removes the raw
  character before the caret (a digit, the decimal or the sign), Delete the one
  after it, so a group separator is never removed on its own and Backspace
  right after it removes the digit before it. A range of literals collapses to
  its start, or to the start of a character of two units it begins inside
  (S4). Then:
  - a `.` left with no digit before it gets a `0` in front, and that `0` is
    selected, so the next digit replaces it (`1,234.56` with the integer part
    deleted gives `0.56` with `0` selected; typing `9` gives `9.56`); when the
    `0` leaves `raw` as it was, the removal is rejected (`0.5`, Backspace
    after `0`);
  - a removed `.` joins the fraction to the integer part; the removal is
    rejected when the integer part then has more digits than
    `maximumIntegerDigits` (E8);
  - `min` and `max` reject nothing (M21).

  Otherwise the caret follows M8.
- M19. **Example**, `en-US`, USD, `raw = -1234.56`. `formatted =
  '-$1,234.56'`; offsets: `-`0 `$`1 `1`2 `,`3 `2`4 `3`5 `4`6 `.`7 `5`8 `6`9,
  end 10.

  | caret `p` | Backspace → `formatted`, caret | Delete → `formatted`, caret |
  | --- | --- | --- |
  | 0 | nothing | `$1,234.56`, 1 |
  | 1, 2 | `$1,234.56`, 1 | `-$234.56`, 2 |
  | 3, 4 | `-$234.56`, 2 | `-$134.56`, 3 |
  | 5 | `-$134.56`, 3 | `-$124.56`, 4 |
  | 6 | `-$124.56`, 4 | `-$123.56`, 5 |
  | 7 | `-$123.56`, 5 | `-$123,456`, 7 |
  | 8 | `-$123,456`, 7 | `-$1,234.6`, 8 |
  | 9 | `-$1,234.6`, 8 | `-$1,234.5`, 9 |
  | 10 | `-$1,234.5`, 9 | nothing |

  Typing `9` in `en-IN` `12|,34,567` gives `1,29|,34,567`.
- M20. **History** is K2: undo and redo restore `raw` and the selection.

### Range, adapters, scope

- M21. **Range.** `min` and `max` decide `complete` only. A value outside them
  is kept as typed and never clamped, so `99.99` with `max: '100'` becomes
  `9999` when the decimal is deleted, incomplete. Negative values are allowed
  when `min` is not given or is below zero, and the locale puts the sign before
  the number; otherwise a minus sign is rejected (M15) and a text with a sign is
  unreadable (M10). Of 102 locales measured in Node 26.12.1 only `fy` and
  `fy-NL` with a currency put it after (`€ 12-`), so such a field takes no
  negative value (M26).
- M22. **Pure API.** `createState` is M10, `createStateFromRaw` M9,
  `unformat` M11, `applyEdit` M13 to M18, `format` M10 then M6.
- M23. **Adapters.** The DOM adapter and the framework adapters reach the kind
  through K7 as any kind; `onReject` (D9a) fires for a rejected character (a
  letter, a second decimal, a digit over a full fraction). The adapter sets no
  attribute: `inputmode` is the page's. The docs recommend `numeric` for an
  integer field without negatives, `decimal` for one with a fraction and
  without negatives, and `text` when a minus has to be typed on an iPhone,
  whose numeric and decimal keyboards have no minus key (Base UI
  `NumberFieldRoot.tsx:264-278`, React Aria `useNumberField.ts:206-230`).
- M25. **Screen readers.** The mask announces nothing, as for patterns.
  Measured once, VoiceOver on macOS 14.8.2 in Chromium 161 and Safari 17.6: a
  digit that adds or moves a group separator reads in Chromium as the value
  from the first character that changed (`,234` for the fourth digit), in
  Safari as the whole value; a `,` typed as the decimal in `en-US` reads as
  `.` in Chromium; a minus typed after the digits, which puts the sign in front of them, is
  silent in Chromium and reads as the whole value in Safari; a refused letter
  is silent in Chromium. Not measured: a minus typed first, paste, other screen
  readers.
- M26. **Not in this release:** accounting negatives in parentheses, a sign
  after the number, cash-register entry (digits entering from the right),
  `Intl`'s percent style (a percentage is a `suffix`), compact and scientific
  notation, rounding, stepping with arrow keys or the wheel, a typed value
  (`Number`, `BigInt`) on the state, numbers in attributes (I1).

## 15. Dates and times

```js
import { createMask, dateMask } from '@coreui/input-mask'

createMask(born, { mask: dateMask({ format: 'dd/MM/yyyy', max: '2026-12-31' }) })
createMask(start, { mask: dateMask({ format: 'HH:mm' }) })
```

`dateMask(options)` makes a kind (section 13: K1 to K7 apply) of `type: 'date'`:
Gregorian dates and 24-hour times in numbers. The day, the month and the year
each hold their own digits, and no edit moves a digit from one to another.

### Options

- T1. **`format`**, required: `yyyy`, `MM`, `dd`, `HH`, `mm`, `ss` in any order,
  each at most once, with a separator between any two. A letter that is not a
  part of a token throws `TypeError` (`DD/MM/YYYY`, `d/M/yy`), so a format of
  another library is not taken for literals; `\` before a letter makes it a part
  of the separator (`yyyy-MM-dd\THH:mm`). So do a digit in a separator, a
  format that begins with one, and one that leaves out a unit between two others
  (`dd/yyyy`, `HH:ss`). Text after the last token (`dd.MM.yyyy.`,
  `yyyy\年MM\月dd\日`) is the separator after the last section.
- T2. **`min`, `max`**, optional and inclusive: strings written like a complete
  `raw` of the format (T5). One of another shape, one that is not a real date or
  time, and `min` later than `max` throw `TypeError`.

### Value and text

- T3. **Sections.** Each token is a section that holds from none to all of its
  digits (four for `yyyy`, two for the others).
- T4. **`formatted`** is the sections in the order of the format with their
  separators, up to the last one that holds a digit. An empty or short section
  before it stays where it is: `16//2019`, `1/05/2019`. The separator after the
  last digit is shown only when the user typed it (T8), like a typed literal
  (S6); the one after the last section as soon as that section is full (S2). No
  digit gives `''`.
- T5. **`raw`** is the same sections in ISO order: year, month and day joined by
  `-`, `T`, then hour, minute and second joined by `:`, with only the sections the
  format has. For a day, a month, a time and a day with a time a complete value is
  what `<input type="date">`, `month`, `time` and `datetime-local` hold:
  `2019-05-16`, `2019-05`, `09:30`, `2019-05-16T09:30`. In an unfinished one short
  and empty sections stay so (`16/0` is `-0-16`, `9` in `HH:mm` is `9:`); no digit
  gives `''`.
- T6. **`complete`**: every section is full, the date exists (a year from 0001,
  leap years; `29/02` without a year counts), the time is at most 23:59:59, and
  `raw` is within `min` and `max`. Nothing else tells about a problem: no digit
  is refused, changed or moved because the date is impossible or out of range
  (`31/02/2026`, `12:60`, a month `13`), so the other sections can still be
  corrected. The value of a finished field that is not `complete` has as many
  characters as one that is.

### Edits

- T7. **A digit** goes into the section of the caret, at the caret; with the caret
  at the end of a full section, into the next one at its start. A full section
  takes none: rejected (E2). ASCII, full-width, Arabic-Indic and extended
  Arabic-Indic digits are taken and shown in ASCII. A digit never brings a zero
  with it: `4` stays `4` and `930` in `HH:mm` is `93:0`.
- T8. **A separator** is any of `/ . - : ,`, white space and the characters of the
  format's own separator there, in either width (`（` or `(`) and any white space
  for a space. With the caret at the end of a section, a two-digit section that
  holds one digit gets a zero in front (`1/` shows `01/`, `0:` shows `00:`), a
  full one stays as it is, and the caret goes past the separator, which stays in
  the field when nothing follows it. After the last section it only adds the zero,
  or passes the text the format ends with. Anywhere else, and after a short year,
  it is rejected; a further character of a separator of several (the space of
  `dd. MM. yyyy`) typed right after it is accepted without a change.
- T9. **Text** (a paste, a drop, an insertion longer than one code point) into an
  empty field or over the whole value is read by T11; so is one over a range that
  starts at 0 and holds every digit. Elsewhere it is typed character by character
  (T7, T8) from the place where the range began, also when that section held the
  only digits (`2027` over the year of `//2026` gives `//2027`), except that a
  space it begins or ends with is passed over where it separates nothing. Either
  way all of it is taken or the edit is rejected. A range that is replaced loses
  its digits section by section; a separator that ends no section there (a space
  over the whole month) replaces nothing.
- T10. **Removal.** E4 to E7 per section: the digits after a removed one move only
  within its section. Backspace right after a separator removes the last digit of
  the section before it, and in an empty section the nearest digit before the
  caret, as E6 does over literals (`16//2019` with the caret in the month gives
  `1//2019`); the separator the user typed after the last digit is
  removed first, and any removal of a digit removes it too (E11). Example,
  `16/05/2019`:

  | caret `p` | Backspace → `formatted`, caret | Delete → `formatted`, caret |
  | --- | --- | --- |
  | 0 | nothing | `6/05/2019`, 0 |
  | 2 | `1/05/2019`, 1 | `16/5/2019`, 2 |
  | 3 | `1/05/2019`, 1 | `16/5/2019`, 3 |
  | 10 | `16/05/201`, 9 | nothing |

  Undo and redo are K2: after `1/` shows `01/`, undo gives `1`.

### Readers

- T11. **Text reader** (T9, `setValue`, an initial value, a form reset, a value
  written from outside, `createState`, `format`). White space at both ends and
  around a separator and bidi marks are dropped. The text is read whole, or not
  at all, as the first of these that fits:
  1. The field's own text with an empty section before the last digit
     (`16//2019`), as it stands.
  2. The order of the format with any separators of T8, up to any section; a `-`
     before minutes or seconds only when the format has it there, because
     `09:30-05` is a time zone. A separator may be missing after a full section,
     so digits alone are read as if typed (`16052019`, `1605`). A two-digit
     section with one digit gets a zero in front when a separator follows it, and
     as the last section of the format also when a separator comes before it
     (`1/2/2026`, `2026-1-2`, `9:5`); a year only ends a text when it is short
     (`31.12.26` is `31/12/26`, not complete). A separator at the end is not kept.
  3. A complete `raw` (T5), with `T` or a space between the date and the time.
  4. Any other text of the field itself (a short year before other sections).

  The order is never guessed: `12/31/2026` in `dd/MM/yyyy` is shown as it is and
  is not complete, and `05-12` in `dd-MM` is the 5th of December although it is
  also a `raw`. A letter, a sign, a time or a time zone the format does not have
  (`2026-12-31T09:30:00Z`, `9:30 PM`) makes the text unreadable: an edit is
  rejected, and a whole value gives an empty field. The caret keeps its place in
  its section (K7): after the same digits, or at the start of the section when it
  stood there. In a `raw` read in another order that is the section it was in, so
  the end of `2026-12-31` is the end of the day. A text read without a caret, and
  a pasted one, puts it at the end.
- T12. **Formatted reader** (D4, `unformat`). A text that begins with the previous
  one and has the caret at its end is an insertion of the rest at the end (T7,
  T8). Otherwise, and when that insertion is rejected, it is read by the
  separators of the format, and short sections stay short. One with fewer
  separators than the previous text, the one at the end of the format included, is
  read only when that text begins with it (`12:30:45` to `12:30`, not to `12:45`,
  which would make minutes of the seconds). A text these separators do not fit is
  read by T11 when it has a digit for every place (a birthday a password manager
  writes as `1990-05-16` over another date). Anything else gives `previous`, and
  without it an empty value.
- T13. **Data reader** (`setRaw`, `createStateFromRaw`, `update`): what T5 can
  give, and nothing else (`2026-12-31T09:30` in a date field is empty). A new
  format with the same units keeps the value: `31/12/2026` becomes `12/31/2026`.
- T14. **Screen readers.** The mask announces nothing, as for patterns, and does
  not tell the page why a full value is not `complete`: compare `raw` with your
  bounds. Not measured with a screen reader.
- T15. **Not in this release:** a two-digit year, a 12-hour clock, names of
  months, a guide (K4), a `locale` option, changing a section with the arrow
  keys, a format in attributes (I1).
