# @coreui/react-input-mask

React hook for [CoreUI Input Mask](https://github.com/coreui/coreui-input-mask#readme). It adds a mask to an input
you already render: a native `<input>`, CoreUI's `CFormInput` or another
component that exposes its input.

```sh
npm install @coreui/react-input-mask
```

```tsx
import { useInputMask } from '@coreui/react-input-mask'

function Phone() {
  const { ref } = useInputMask({
    mask: '+48 000 000 000',
    onValueChange: state => console.log(state.raw, state.complete)
  })

  return <input ref={ref} type="tel" />
}
```

The options are those of `createMask` (`mask`, `tokens`, `maskPlaceholder`,
`onValueChange`, `onReject`) plus `resolveElement`. The hook returns `{ ref }`
and causes no render of its own. The callbacks are delivered right after the
event that caused them has finished, so a state update made in them cannot
interrupt React's own handling of that event.

The input has to be of type `text`, `tel`, `search`, `url` or `password`;
another type throws.

## Other components

`ref` accepts an input, an element that contains one (the first of a supported
type is taken), or a handle with an `input` property:

```tsx
<CFormInput ref={ref} label="Phone" />
<div ref={ref}><input /></div>
```

For anything else pass `resolveElement: node => HTMLInputElement | null`. To
keep your own ref as well, call the hook's `ref` from a stable callback ref of
yours.

## Controlled input

Keep the text the field displays in state, as with any controlled input, and
take the raw value from `onValueChange`:

```tsx
const [text, setText] = useState('')
const [raw, setRaw] = useState('')
const { ref } = useInputMask({ mask, onValueChange: state => setRaw(state.raw) })

<input ref={ref} value={text} onChange={event => setText(event.currentTarget.value)} />
```

A value that is not formatted is formatted in the field and reported through
`onChange`, and `onValueChange` also tells you about a change made without an
edit: a default value, a new mask or a value you set from outside that changes
the formatted text, the raw value or whether it is complete.

Do not derive `value` from the raw value (`value={format(raw, mask)}`): React
would write the old text back while an IME composition is in progress.

## Options that change

`mask`, `tokens` and `maskPlaceholder` are compared by identity after each
render, so keep a `tokens` object outside the component or in `useMemo`.
Callbacks can be new functions on every render.

## Server rendering

The hook does nothing on the server. Pass a formatted default yourself:

```tsx
import { format } from '@coreui/input-mask'

<input ref={ref} defaultValue={format('123456789', '+48 000 000 000')} />
```

React 18 and 19.

## Documentation

<https://coreui.io/input-mask/react/docs/getting-started/introduction/>

## More from CoreUI

- [React Data Grid](https://coreui.io/data-grid/react/?src=readme-react-input-mask-npm): 100,000+ rows with sorting, filtering, virtualization, column pinning, inline editing and CSV export. Commercial license.
- [React Scheduler](https://coreui.io/scheduler/react/?src=readme-react-input-mask-npm): six views (day, week, month, agenda, resources and timeline) with drag & drop, RFC 5545 recurrence and DST-safe time handling. Commercial license.
- [CoreUI for React](https://coreui.io/react/docs/getting-started/introduction/): the component library. MIT, with a commercial PRO edition.
- [Scroll Area](https://github.com/coreui/coreui-scroll-area#readme): native scrolling with overlay scrollbars you can style. MIT.

## License

[MIT](LICENSE)
