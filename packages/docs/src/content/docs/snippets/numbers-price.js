const field = document.getElementById('imPrice')
const result = document.getElementById('imPriceResult')
const price = CoreUIInputMaskNumber.numberMask({ currency: 'USD', min: 0 })

const show = state => {
  result.textContent = state.raw ? `${state.complete ? 'Complete' : 'Not complete'}, raw value ${state.raw}` : ''
}

const mask = CoreUIInputMask.createMask(field, { mask: price, onValueChange: show })

field.addEventListener('blur', () => {
  mask.setRaw(price.pad(mask.raw))
  show(mask.state)
})
