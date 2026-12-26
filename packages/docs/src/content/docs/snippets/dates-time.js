CoreUIInputMask.createMask(document.getElementById('imTime'), {
  mask: CoreUIInputMaskDate.dateMask({ format: 'HH:mm', min: '08:00', max: '17:30' })
})
