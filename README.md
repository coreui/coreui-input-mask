# CoreUI Input Mask

Headless input masking for native inputs and any component library. It adds
behavior to an `<input>` you already have: no wrapper component, no extra DOM,
no CSS, no dependencies.

> Work in progress: not published to npm yet. The first release covers fixed
> patterns, with a React hook, a Vue composable and directive and an Angular
> directive. Numbers, dates and dynamic masks come later.

## Usage

```js
import { createMask } from '@coreui/input-mask'

const mask = createMask(document.querySelector('#phone'), '+48 000 000 000')

mask.formatted // '+48 123 456 789'
mask.raw       // '123456789'
mask.complete  // true
```

With options:

```js
const mask = createMask(input, {
  mask: 'AA 0000',
  tokens: { A: { test: /[A-Z]/, transform: char => char.toUpperCase() } },
  onValueChange: state => console.log(state.raw, state.complete),
  onReject: () => announce('That character is not allowed here')
})

mask.setValue('+48 123 456 789') // formatted or unformatted text
mask.setRaw('123456789')         // data only
mask.update('000-000-000')       // new pattern, same characters, same options
mask.destroy()
```

Without a DOM (Node, workers, server rendering):

```js
import { format, unformat } from '@coreui/input-mask'

format('123456789', '+48 000 000 000')       // '+48 123 456 789'
unformat('+48 123 456 789', '+48 000 000 000') // '123456789'
```

## React

```tsx
import { useInputMask } from '@coreui/react-input-mask'

const { ref } = useInputMask({ mask: '+48 000 000 000' })

<input ref={ref} />
<CFormInput ref={ref} />
```

See [packages/react-input-mask](packages/react-input-mask/README.md).

## Vue

```js
import { useInputMask, vInputMask } from '@coreui/vue-input-mask'

const field = ref(null)

useInputMask(field, { mask: '+48 000 000 000' })
```

```html
<input ref="field" />
<input v-input-mask="'00/00/0000'" />
```

See [packages/vue-input-mask](packages/vue-input-mask/README.md).

## Angular

```ts
import { InputMaskDirective } from '@coreui/angular-input-mask'
```

```html
<input cInputMask="+48 000 000 000" formControlName="phone" />
<input [cInputMask]="{ mask: '00/00/0000', maskPlaceholder: '_' }" [(ngModel)]="date" />
```

See [packages/angular-input-mask](packages/angular-input-mask/README.md).

## Pattern

| Character | Accepts |
| --- | --- |
| `0` | a digit, `0`–`9` |
| `a` | a letter in any script |
| `*` | a letter or a digit |
| `\` | makes the next character fixed |
| anything else | fixed character |

`tokens` adds or replaces characters: `{ X: /[0-9a-f]/i }`.

## Placeholder

Off by default. With `maskPlaceholder`, the rest of the mask stays visible while the
user types:

```js
createMask(input, { mask: '00/00/0000', maskPlaceholder: '_' })          // 12/3_/____
createMask(input, { mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' }) // 12/3m/yyyy
```

The field is still empty until the first character, so `required` keeps
working; use the native `placeholder` attribute for the empty field. A
placeholder character must not be one the mask accepts (`0` for digits). A
partly filled field holds the guide in its value: check `complete` before you
use it.

With VoiceOver the guide makes typing noisier: Safari reads the whole value
with the guide after every key, Chromium announces each character as a replaced
selection. Leave it off where that matters.

## Behavior in short

- The field stays empty until the user types: fixed characters appear together
  with the character that follows them, so `required` works as on a plain input.
- Fixed characters cannot be deleted on their own. Backspace right after one
  removes the character before it; Delete right before one removes the character
  after it.
- A character the pattern does not accept changes nothing: not the value, not
  the caret, not a selected range.
- An edit never changes a character it did not target. Typing into a full field
  or pasting more than fits does not push characters out.
- Pasted text may be formatted, unformatted or carry noise: `+48 123 456 789`,
  `48123456789` and `tel: 123-456-789` give the same value.
- Undo and redo are the library's own (100 steps), because a script that writes
  to `value` breaks the browser's history.
- A rejected character is silent for some screen readers; `onReject` tells the
  page so it can say so. It receives the rejected text: do not read that text
  out for a password field.
- Typing sends the browser's own `input` and `change` events. Undo and redo
  send an `input` event from the library, and so does `change` on blur when
  the browser would not send one. `onValueChange` reports each accepted edit
  once and is not called for `setValue`, `setRaw` or `update`.

The full contract, rule by rule, is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Limits

- `<input>` of type `text`, `tel`, `search`, `url` or `password` only: other
  types have no selection API.
- A token holds one Unicode code point. Characters built from several (a base
  letter plus a combining mark, most emoji sequences) are not accepted as one.
- Tested in Chromium and Firefox with real key events, and in Chromium with an
  IME composition; WebKit runs in CI. VoiceOver on macOS was checked once in
  Chromium and Safari. Safari on iOS, Android keyboards, IME composition
  outside Chromium and other screen readers have not been tested yet.

## Development

```sh
npm install
npx playwright install chromium firefox webkit
npm test          # typecheck, unit and browser specs
npm run lint
npm run size      # bundle sizes against the budgets
```

`INPUT_MASK_BROWSERS=chromium,firefox npm test` limits the browser run.

## License

MIT
