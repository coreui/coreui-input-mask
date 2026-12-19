const form = document.getElementById('imForm')
const result = document.getElementById('imFormResult')
const { phone } = form.elements

form.addEventListener('submit', event => {
  event.preventDefault()

  const mask = CoreUIInputMask.getInputMask(phone)
  result.textContent = mask.complete ? `Sent ${mask.raw}` : 'Fill in the whole number'
})

form.addEventListener('reset', () => {
  result.textContent = ''
})
