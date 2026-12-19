<script setup>
import { vInputMask } from '@coreui/vue-input-mask'
</script>

<template>
  <input v-input-mask="'+48 000 000 000'" class="form-control" type="tel" aria-label="Phone number, 9 digits">
</template>
