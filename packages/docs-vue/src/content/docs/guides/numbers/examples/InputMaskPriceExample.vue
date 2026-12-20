<script setup>
import { ref } from 'vue'
import { createStateFromRaw, numberMask, unformat } from '@coreui/input-mask'
import { useInputMask } from '@coreui/vue-input-mask'

const price = numberMask({ currency: 'USD', min: 0 })
const field = ref(null)
const text = ref('')
const raw = ref('')
const complete = ref(false)

useInputMask(field, {
  mask: price,
  onValueChange(state) {
    raw.value = state.raw
    complete.value = state.complete
  }
})

const pad = event => {
  text.value = createStateFromRaw(price, price.pad(unformat(event.target.value, price))).formatted
}
</script>

<template>
  <input ref="field" v-model="text" class="form-control" inputmode="decimal" aria-label="Price in US dollars" @blur="pad">
  <div class="form-text" id="imPriceResult">{{ raw ? `${complete ? 'Complete' : 'Not complete'}, raw value ${raw}` : '' }}</div>
</template>
