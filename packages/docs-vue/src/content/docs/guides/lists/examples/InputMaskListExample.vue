<script setup>
import { listMask } from '@coreui/input-mask'
import { vInputMask } from '@coreui/vue-input-mask'

const taxId = listMask(['000.000.000-00', '00.000.000/0000-00'])
</script>

<template>
  <input v-input-mask="taxId" class="form-control" inputmode="numeric" aria-label="CPF, 11 digits, or CNPJ, 14 digits">
</template>
