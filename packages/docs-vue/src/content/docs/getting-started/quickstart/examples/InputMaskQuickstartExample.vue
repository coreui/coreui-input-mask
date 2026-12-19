<script setup>
import { ref } from 'vue'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)
const raw = ref('')

useInputMask(field, {
  mask: '+48 000 000 000',
  onValueChange(state) {
    raw.value = state.raw
  }
})
</script>

<template>
  <input ref="field" class="form-control mb-2" id="imQuickPhone" type="tel" aria-label="Phone number, 9 digits">
  <div>Raw: <output id="imQuickRaw">{{ raw }}</output></div>
</template>
