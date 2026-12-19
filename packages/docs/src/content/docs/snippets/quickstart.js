CoreUIInputMask.createMask(document.getElementById('imQuickPhone'), {
  mask: '+48 000 000 000',
  onValueChange(state) {
    document.getElementById('imQuickRaw').textContent = state.raw
  }
})
