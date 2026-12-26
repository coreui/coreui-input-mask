<script setup>
import { ref } from 'vue'
import { listMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)
const result = ref('')

const tokens = {
  P: /4/,
  L: /8/,
  F: /3/,
  U: /1/
}
const phones = listMask([
  '+PL 000 000 000',
  '+FF 0 00 00 00 00',
  '+U (000) 000-0000',
  `+${'0'.repeat(30)}`
], { tokens })

useInputMask(field, {
  mask: phones,
  onValueChange({ complete, raw }) {
    result.value = complete ? `Complete: +${raw}` : ''
  }
})
</script>

<template>
  <label class="form-label" for="imCountryPhone">Phone number with the country code</label>
  <input ref="field" class="form-control" id="imCountryPhone" type="tel" autocomplete="tel" aria-describedby="imCountryPhoneResult">
  <output class="form-text d-block" id="imCountryPhoneResult">{{ result }}</output>
</template>
