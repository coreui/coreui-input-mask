<script setup>
import { numberMask } from '@coreui/input-mask'
import { vInputMask } from '@coreui/vue-input-mask'

const share = numberMask({
  suffix: '%',
  maximumFractionDigits: 1,
  min: 0,
  max: 100
})
</script>

<template>
  <input v-input-mask="share" class="form-control" inputmode="decimal" aria-label="Share, 0 to 100 percent">
</template>
