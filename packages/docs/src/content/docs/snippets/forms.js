const form = document.getElementById('imForm')
const { phone } = form.elements

form.addEventListener('submit', event => {
  event.preventDefault()

  const mask = CoreUIInputMask.getInputMask(phone)

  document.getElementById('imFormResult').textContent = mask.complete ?
    `Sent ${mask.raw}` :
    'Fill in the whole number'
})
