const field = document.getElementById('imBirthday')
const result = document.getElementById('imBirthdayResult')

CoreUIInputMask.createMask(field, {
  mask: CoreUIInputMaskDate.dateMask({ format: 'dd/MM/yyyy', min: '1900-01-01' }),
  onValueChange({ complete, raw }) {
    if (complete) {
      result.textContent = `Raw value ${raw}`
    } else {
      result.textContent = raw.length === 10 ? 'This date does not exist or is before 1900' : ''
    }
  }
})
