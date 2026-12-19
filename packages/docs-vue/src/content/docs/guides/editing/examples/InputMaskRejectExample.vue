<script setup>
import { ref } from 'vue'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)
const status = ref('')

useInputMask(field, {
  mask: '000-000',
  onReject() {
    status.value = 'Digits only'
  },
  onValueChange() {
    status.value = ''
  }
})
</script>

<template>
  <input ref="field" class="form-control mb-2" id="imReject" aria-label="Code, 6 digits" aria-describedby="imRejectStatus">
  <div id="imRejectStatus" role="status">{{ status }}</div>
</template>
