<script setup>
import { dateMask } from '@coreui/input-mask'
import { vInputMask } from '@coreui/vue-input-mask'

const arrival = dateMask({ format: 'HH:mm', min: '08:00', max: '17:30' })
</script>

<template>
  <label class="form-label" for="imTime">Arrival, 08:00 to 17:30</label>
  <input v-input-mask="arrival" class="form-control" id="imTime" inputmode="decimal">
</template>
