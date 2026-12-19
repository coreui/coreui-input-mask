CoreUIInputMask.createMask(document.getElementById('imColor'), {
  mask: '#XXXXXX',
  tokens: {
    X: { test: /[0-9A-F]/, transform: char => char.toUpperCase() }
  }
})
