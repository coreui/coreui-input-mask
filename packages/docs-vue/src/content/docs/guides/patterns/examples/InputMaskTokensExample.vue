<script setup>
import { ref } from 'vue'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)

useInputMask(field, {
  mask: '#XXXXXX',
  tokens: {
    X: { test: /[0-9A-F]/, transform: char => char.toUpperCase() }
  }
})
</script>

<template>
  <input ref="field" class="form-control" id="imColor" aria-label="Color, 6 hex digits">
</template>
