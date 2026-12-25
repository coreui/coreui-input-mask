# @coreui/vue-input-mask

Vue 3 composable and directive for [CoreUI Input Mask](https://github.com/coreui/coreui-input-mask#readme). They
add a mask to an input you already render: a native `<input>`, CoreUI's
`CFormInput` or another component that renders one.

```sh
npm install @coreui/vue-input-mask
```

## Composable

```vue
<script setup>
import { ref } from 'vue'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)

useInputMask(field, {
  mask: '+48 000 000 000',
  onValueChange: state => console.log(state.raw, state.complete)
})
</script>

<template>
  <input ref="field" type="tel" />
</template>
```

`field` may hold an input, an element that contains one, or a component. A
component is resolved through the input it exposes as `inputRef`, otherwise
through its root element. A component that renders several root nodes and
exposes nothing, such as `CFormInput` from `@coreui/vue` 5 without a floating
label, needs an element around it or `resolveElement`:

```vue
<div ref="field">
  <CFormInput label="Phone" />
</div>
```

```js
useInputMask(field, { mask, resolveElement: () => document.querySelector('#phone') })
```

The options are those of `createMask` (`mask`, `tokens`, `maskPlaceholder`,
`onValueChange`, `onReject`) plus `resolveElement(target)` for a component whose
input the lookup does not find. They may be an object, a ref or a getter;
changing `mask`, `tokens` or `maskPlaceholder` updates the mask.

The input has to be of type `text`, `tel`, `search`, `url` or `password`.

## Directive

```vue
<script setup>
import { vInputMask } from '@coreui/vue-input-mask'
</script>

<template>
  <input v-input-mask="'+48 000 000 000'" />
  <input v-input-mask="{ mask: '00/00/0000', maskPlaceholder: '_' }" />
</template>
```

On a component the directive applies to its root element. A component with
several root nodes, such as `CFormInput` without a floating label, cannot take
a directive: put it on an element around the component.

## v-model

`v-model` works as usual and holds the text the field displays. Take the raw
value from `onValueChange`:

```vue
<script setup>
const text = ref('')
const raw = ref('')

useInputMask(field, { mask, onValueChange: state => (raw.value = state.raw) })
</script>

<template>
  <input ref="field" v-model="text" />
</template>
```

A model value that is not formatted is formatted in the field and written back
to the model. `onValueChange` also tells you about a change made without an
edit: a default value, a new mask or a value the model writes that changes the
formatted text, the raw value or whether it is complete. The
callbacks are delivered right after the event that caused them has finished.

## Server rendering

Nothing runs on the server. Render a formatted value yourself:

```js
import { format } from '@coreui/input-mask'

format('123456789', '+48 000 000 000') // '+48 123 456 789'
```

Vue 3.4 and later.
