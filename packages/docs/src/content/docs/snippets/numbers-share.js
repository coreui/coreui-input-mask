CoreUIInputMask.createMask(document.getElementById('imShare'), {
  mask: CoreUIInputMaskNumber.numberMask({
    suffix: '%',
    maximumFractionDigits: 1,
    min: 0,
    max: 100
  })
})
