const field = document.getElementById('imCountryPhone')
const result = document.getElementById('imCountryPhoneResult')

const tokens = {
  P: /4/,
  L: /8/,
  F: /3/,
  U: /1/
}
const phones = CoreUIInputMask.listMask([
  '+PL 000 000 000',
  '+FF 0 00 00 00 00',
  '+U (000) 000-0000',
  `+${'0'.repeat(30)}`
], { tokens })

CoreUIInputMask.createMask(field, {
  mask: phones,
  onValueChange({ complete, raw }) {
    result.textContent = complete ? `Complete: +${raw}` : ''
  }
})
