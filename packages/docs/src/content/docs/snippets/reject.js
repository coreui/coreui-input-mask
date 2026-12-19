const status = document.getElementById('imRejectStatus')

CoreUIInputMask.createMask(document.getElementById('imReject'), {
  mask: '000-000',
  onReject() {
    status.textContent = 'Digits only'
  },
  onValueChange() {
    status.textContent = ''
  }
})
