<script setup>
import { ref } from 'vue'
import { useInputMask } from '@coreui/vue-input-mask'

const field = ref(null)
const phone = ref('')
const raw = ref('')
const complete = ref(false)
const result = ref('')

useInputMask(field, {
  mask: '+48 000 000 000',
  onValueChange(state) {
    raw.value = state.raw
    complete.value = state.complete
  }
})

const submit = () => {
  result.value = complete.value ? `Sent ${raw.value}` : 'Fill in the whole number'
}

const reset = () => {
  phone.value = ''
  result.value = ''
}
</script>

<template>
  <form id="imForm" @submit.prevent="submit" @reset="reset">
    <label class="form-label" for="imFormPhone">Phone</label>
    <input ref="field" v-model="phone" class="form-control mb-2" id="imFormPhone" name="phone" type="tel" required aria-describedby="imFormResult">
    <button class="btn btn-primary" type="submit">Send</button>
    <button class="btn btn-secondary ms-2" type="reset">Reset</button>
    <output class="d-block mt-2" id="imFormResult">{{ result }}</output>
  </form>
</template>
