<script setup>
import { ref } from 'vue'
import { dateMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)
const result = ref('')

useInputMask(field, {
  mask: dateMask({ format: 'dd/MM/yyyy', min: '1900-01-01' }),
  onValueChange({ complete, raw }) {
    if (complete) {
      result.value = `Raw value ${raw}`
    } else {
      result.value = raw.length === 10 ? 'This date does not exist or is before 1900' : ''
    }
  }
})
</script>

<template>
  <label class="form-label" for="imBirthday">Date of birth, DD/MM/YYYY</label>
  <input ref="field" class="form-control" id="imBirthday" inputmode="decimal" autocomplete="bday" aria-describedby="imBirthdayResult">
  <output class="form-text d-block" id="imBirthdayResult">{{ result }}</output>
</template>
