<script setup>
import { listMask } from '@coreui/input-mask'
import { vInputMask } from '@coreui/vue-input-mask'

const zip = listMask(['00000', '00000-0000'])
</script>

<template>
  <input v-input-mask="zip" class="form-control" inputmode="numeric" autocomplete="postal-code" aria-label="ZIP code, 5 or 9 digits">
</template>
