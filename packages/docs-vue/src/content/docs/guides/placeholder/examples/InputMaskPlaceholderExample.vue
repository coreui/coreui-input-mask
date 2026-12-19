<script setup>
import { vInputMask } from '@coreui/vue-input-mask'
</script>

<template>
  <input
    v-input-mask="{ mask: '00/00/0000', maskPlaceholder: '_' }"
    class="form-control mb-2"
    id="imPlaceholderUnderscore"
    aria-label="Date of birth, DD/MM/YYYY"
  >
  <input
    v-input-mask="{ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' }"
    class="form-control"
    id="imPlaceholderLetters"
    aria-label="Start date, DD/MM/YYYY"
  >
</template>
