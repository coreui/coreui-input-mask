# @coreui/input-mask

Headless input masking for native inputs and any component library. It adds
behavior to an `<input>` you already have: no wrapper component, no extra DOM,
no CSS, no dependencies.

```sh
npm install @coreui/input-mask
```

```html
<input id="phone" type="tel">
```

```js
import { createMask } from '@coreui/input-mask'

const mask = createMask(document.querySelector('#phone'), {
  mask: '+48 000 000 000',
  onValueChange: state => console.log(state.raw, state.complete)
})

mask.setValue('+48 123 456 789') // formatted or unformatted text
mask.setRaw('123456789')         // data only
mask.destroy()                   // when you remove the field
```

Without a DOM (Node, workers, server rendering):

```js
import { format, unformat } from '@coreui/input-mask'

format('123456789', '+48 000 000 000')         // '+48 123 456 789'
unformat('+48 123 456 789', '+48 000 000 000') // '123456789'
```

`mask` also takes `listMask()` for several patterns, `regexpMask()` for a
regular expression, `numberMask()` for numbers and currency amounts and
`dateMask()` for dates and times.

## Script tag

```html
<script src="https://cdn.jsdelivr.net/npm/@coreui/input-mask@VERSION/dist/coreui-input-mask.min.js"></script>

<input type="tel" data-coreui-input-mask="+48 000 000 000">
```

Replace `VERSION` with the release you use. With a bundler,
`import '@coreui/input-mask/auto'` starts the same scan.

## Pattern

| Character | Accepts |
| --- | --- |
| `0` | a digit, `0`–`9` |
| `a` | a letter in any script |
| `*` | a letter or a digit |
| `\` | makes the next character fixed |
| anything else | fixed character |

`tokens` adds or replaces characters: `{ X: /[0-9a-f]/i }`.

## Frameworks

- React: [@coreui/react-input-mask](https://www.npmjs.com/package/@coreui/react-input-mask)
- Vue: [@coreui/vue-input-mask](https://www.npmjs.com/package/@coreui/vue-input-mask)
- Angular: [@coreui/angular-input-mask](https://www.npmjs.com/package/@coreui/angular-input-mask)

Data attributes, numbers, placeholders, editing behavior and limits are described in the
[repository README](https://github.com/coreui/coreui-input-mask#readme).

## Documentation

<https://coreui.io/input-mask/docs/getting-started/introduction/>

## More from CoreUI

- [JavaScript Data Grid](https://coreui.io/data-grid/javascript/?src=readme-input-mask-npm): 100,000+ rows with sorting, filtering, virtualization, column pinning, inline editing and CSV export. Commercial license.
- [JavaScript Scheduler](https://coreui.io/scheduler/javascript/?src=readme-input-mask-npm): six views (day, week, month, agenda, resources and timeline) with drag & drop, RFC 5545 recurrence and DST-safe time handling. Commercial license.
- [CoreUI for Bootstrap](https://coreui.io/bootstrap/docs/): the component library. MIT, with a commercial PRO edition.
- [Scroll Area](https://github.com/coreui/coreui-scroll-area#readme): native scrolling with overlay scrollbars you can style. MIT.

## License

[MIT](LICENSE)
