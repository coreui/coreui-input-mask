<script setup>
import { regexpMask } from '@coreui/input-mask'
import { vInputMask } from '@coreui/vue-input-mask'

const pin = regexpMask({ accept: /\d{0,6}/, complete: /\d{4,6}/ })
</script>

<template>
  <input v-input-mask="pin" class="form-control" inputmode="numeric" aria-label="PIN, 4 to 6 digits">
</template>
