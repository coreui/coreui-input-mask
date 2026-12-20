CoreUIInputMask.createMask(document.getElementById('imPin'), {
  mask: CoreUIInputMask.regexpMask({ accept: /\d{0,6}/, complete: /\d{4,6}/ })
})
