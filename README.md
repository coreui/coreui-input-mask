# CoreUI Input Mask

Headless input masking for native inputs and any component library. It adds
behavior to an `<input>` you already have: no wrapper component, no extra DOM,
no CSS, no dependencies.

Fixed patterns, a list of patterns, a regular expression for the whole value,
numbers and currency amounts, dates and times, with a React hook, a Vue
composable and directive and an Angular directive.

| Package | For |
| --- | --- |
| `@coreui/input-mask` | JavaScript, any framework, script tag |
| `@coreui/react-input-mask` | React 18 and 19 |
| `@coreui/vue-input-mask` | Vue 3.4 and later |
| `@coreui/angular-input-mask` | Angular 22 |

```sh
npm install @coreui/input-mask
```

## Documentation

| Edition | Documentation |
| --- | --- |
| JavaScript | <https://coreui.io/input-mask/docs/getting-started/introduction/> |
| React | <https://coreui.io/input-mask/react/docs/getting-started/introduction/> |
| Vue | <https://coreui.io/input-mask/vue/docs/getting-started/introduction/> |
| Angular | <https://coreui.io/input-mask/angular/docs/getting-started/introduction/> |

## Usage

```html
<input id="phone" type="tel">
```

```js
import { createMask } from '@coreui/input-mask'

const mask = createMask(document.querySelector('#phone'), '+48 000 000 000')

// once the user has typed 123456789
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

mask.setValue('AB 1234') // formatted or unformatted text
mask.setRaw('AB1234')    // data only
mask.update('AA-0000')   // new pattern, same characters, same options
mask.destroy()           // when you remove the field
```

Without a DOM (Node, workers, server rendering):

```js
import { format, unformat } from '@coreui/input-mask'

format('123456789', '+48 000 000 000')       // '+48 123 456 789'
unformat('+48 123 456 789', '+48 000 000 000') // '123456789'
```

Numbers and currency amounts, shown the way `Intl.NumberFormat` writes them:

```js
import { createMask, numberMask } from '@coreui/input-mask'

const price = numberMask({ currency: 'USD', min: 0 })
const mask = createMask(input, price)

mask.formatted // '$1,234.5' once the user has typed 1234.5
mask.raw       // '1234.5', an exact decimal string

mask.setRaw(price.pad(mask.raw)) // the field shows '$1,234.50'; the library never pads on its own
```

Dates and 24-hour times, in the order you choose:

```js
import { createMask, dateMask } from '@coreui/input-mask'

const mask = createMask(input, dateMask({ format: 'dd/MM/yyyy', max: '2026-12-31' }))

mask.formatted // '01/02/2026' once the user has typed 1/2/2026 or pasted 2026-02-01
mask.raw       // '2026-02-01'
mask.complete  // true; false for 31/02/2026, which stays in the field as typed
```

## Data attributes

Put the pattern in an attribute and load one file:

```html
<script src="https://cdn.jsdelivr.net/npm/@coreui/input-mask@VERSION/dist/coreui-input-mask.min.js"></script>

<input id="phone" type="tel" data-coreui-input-mask="+48 000 000 000">
<input data-coreui-input-mask="00/00/0000" data-coreui-input-mask-placeholder="_">
```

Replace `VERSION` with the release you use. The file masks every `<input>` that
carries `data-coreui-input-mask` once the document is parsed, wherever the
script tag stands and also with `defer` or `async`. It adds one global,
`CoreUIInputMask`, with the same functions as the package except
`numberMask` and `dateMask`, which come in files of their own (below):

```js
document.querySelector('form').addEventListener('submit', () => {
  const mask = CoreUIInputMask.getInputMask(document.querySelector('#phone'))

  mask.raw      // '123456789'
  mask.complete // true
})

CoreUIInputMask.initInputMasks(container) // after you add fields to the page
```

`getInputMask` returns `undefined` for a field that has no mask, so also
before the document is parsed.

`dist/coreui-input-mask.esm.min.js` is the same as one ES module for
`<script type="module">`. With a bundler, `import '@coreui/input-mask/auto'`
starts the same scan, and `initInputMasks(root)` and `getInputMask(input)` are
exports of the package.

- `initInputMasks(root = document)` takes a document, an element, the input
  itself, a fragment or a shadow root. The scan does not reach into shadow
  roots by itself.
- A second call follows a changed pattern and a changed or removed
  placeholder. A field whose attribute was removed keeps its mask until
  `getInputMask(input).destroy()`.
- Fields added later are not watched: call `initInputMasks` for them.
- A field that cannot be masked is reported with `console.error` and the scan
  goes on; a field whose new pattern is refused keeps its old mask.
- A field whose mask your code, or a React, Vue or Angular adapter, created
  first is left alone: do not put the attribute on those.
- Custom tokens, a list of patterns, a regular expression, a number and a date
  are not read from attributes; use `createMask`. `numberMask` comes in
  `dist/coreui-input-mask-number.min.js`, with the global
  `CoreUIInputMaskNumber`, and `dateMask` in `dist/coreui-input-mask-date.min.js`,
  with `CoreUIInputMaskDate`; load them before or after the main file.
- Loading the file twice, or next to a bundle that has the library, does not
  mask a field twice.

The classic files define the globals; the `.esm.min.js` modules define
none. Your own scripts can take the types of the globals from the package, at
the version of the files you load:

```js
/// <reference types="@coreui/input-mask/global" />
/// <reference types="@coreui/input-mask/global-number" />
/// <reference types="@coreui/input-mask/global-date" />
```

The same names can go into `compilerOptions.types` of a `tsconfig.json` or
`jsconfig.json`. On TypeScript 5 that list also stops the `@types` packages
that load by themselves, so list those too; with `typeRoots` set only the
reference finds them. Take `global-number` and `global-date` only when your
pages load the file of that name: a reference in one file declares the
global for the whole project. All three are types only, with nothing to import, and
resolve through the package's `exports`, which `moduleResolution` `node16`,
`nodenext` and `bundler` read.

## React

```sh
npm install @coreui/react-input-mask
```

```tsx
import { useInputMask } from '@coreui/react-input-mask'

function Phone() {
  const { ref } = useInputMask({ mask: '+48 000 000 000' })

  return <input ref={ref} type="tel" />
}
```

`ref` works on CoreUI's `CFormInput` and other components that expose their
input as well. See [packages/react-input-mask](packages/react-input-mask/README.md).

## Vue

```sh
npm install @coreui/vue-input-mask
```

```vue
<script setup>
import { ref } from 'vue'
import { useInputMask, vInputMask } from '@coreui/vue-input-mask'

const field = ref(null)

useInputMask(field, { mask: '+48 000 000 000' })
</script>

<template>
  <input ref="field" type="tel" />
  <input v-input-mask="'00/00/0000'" />
</template>
```

See [packages/vue-input-mask](packages/vue-input-mask/README.md).

## Angular

```sh
npm install @coreui/angular-input-mask
```

```ts
import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'app-phone-field',
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<input type="tel" cInputMask="+48 000 000 000" [formControl]="phone" />`
})
export class PhoneField {
  readonly phone = new FormControl('')
}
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
working; use the native `placeholder` attribute for the empty field. A prefix
typed by hand stands without the guide until the first character that is not
fixed. A placeholder character must not be one the mask accepts (`0` for
digits). A partly filled field holds the guide in its value: check `complete`
before you use it.

With VoiceOver the guide makes typing noisier: Safari reads the whole value
with the guide after every key, Chromium announces each character as a replaced
selection. Leave it off where that matters.

## Behavior in short

- The field stays empty until the user types: fixed characters appear together
  with the character that follows them, so `required` works as on a plain input.
- The user may type the fixed characters as well: `12/31/2026` and
  `+48 123 456 789` typed by hand give what they give pasted. Typed ones stay in
  the field and do not change `raw`, so a field that holds `+48 ` alone is not
  empty for `required`: check `complete`. Digits that turn out not to be the
  prefix are data: `+41` gives `+48 41`.
- Fixed characters cannot be deleted on their own: Backspace right after one
  removes the character before it, Delete right before one removes the character
  after it. Those the user typed at the end of the value can.
- A character the pattern does not accept changes nothing: not the value, not
  the caret, not a selected range.
- An edit never changes a character it did not target. Typing into a full field
  or pasting more than fits does not push characters out.
- Pasted text may be formatted, unformatted or carry noise: `+48 123 456 789`,
  `48123456789` and `tel: 123-456-789` give the same value. The digits of a
  prefix are left out only when the whole prefix is there: `812 345 678` keeps
  all nine digits.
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

## Data Grid

CoreUI Data Grid handles 100,000+ rows with sorting, filtering, virtualization, column pinning, inline editing and CSV export. It works with CoreUI or on its own: the package has a standalone stylesheet.

```sh
npm install @coreui/data-grid
```

One commercial license covers JavaScript, React, Vue and Angular.

- [Data Grid](https://coreui.io/data-grid/?src=readme-input-mask-github)
- [Documentation](https://coreui.io/data-grid/docs/getting-started/introduction/?src=readme-input-mask-github)

## Scheduler

CoreUI Scheduler has six views (day, week, month, agenda, resources and timeline) with drag & drop, RFC 5545 recurrence and DST-safe time handling. It works with CoreUI or on its own as well.

```sh
npm install @coreui/scheduler
```

One commercial license covers JavaScript, React, Vue and Angular.

- [Scheduler](https://coreui.io/scheduler/?src=readme-input-mask-github)
- [Documentation](https://coreui.io/scheduler/docs/getting-started/introduction/?src=readme-input-mask-github)

## Other CoreUI libraries

- [Scroll Area](https://github.com/coreui/coreui-scroll-area#readme): native scrolling with overlay scrollbars you can style. MIT.
- CoreUI components for [Bootstrap](https://coreui.io/bootstrap/docs/), [React](https://coreui.io/react/docs/getting-started/introduction/), [Vue](https://coreui.io/vue/docs/getting-started/introduction/) and [Angular](https://coreui.io/angular/docs/getting-started/introduction/). MIT, with a commercial PRO edition.
- [CoreUI Icons](https://coreui.io/icons/): more than 1,500 free icons.

## License

[MIT](LICENSE)
