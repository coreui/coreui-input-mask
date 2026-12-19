const pattern = document.getElementById('imPlaygroundPattern')
const guide = document.getElementById('imPlaygroundPlaceholder')
const field = document.getElementById('imPlaygroundField')
const error = document.getElementById('imPlaygroundError')
const show = (name, value) => {
  document.getElementById(`imPlayground${name}`).textContent = value
}

let mask

const render = () => {
  if (!mask) {
    return
  }

  const { formatted, raw, complete, selection } = mask.state

  show('Formatted', JSON.stringify(formatted))
  show('Raw', JSON.stringify(raw))
  show('Complete', String(complete))
  show('Selection', `${selection.start}–${selection.end}`)
}

const apply = () => {
  try {
    mask = CoreUIInputMask.createMask(field, {
      mask: pattern.value,
      maskPlaceholder: guide.value || undefined,
      onValueChange: () => show('Rejected', ''),
      onReject: text => show('Rejected', JSON.stringify(text))
    })
    pattern.classList.remove('is-invalid')
    pattern.removeAttribute('aria-invalid')
    error.textContent = ''
  } catch (error_) {
    pattern.classList.add('is-invalid')
    pattern.setAttribute('aria-invalid', 'true')
    error.textContent = error_.message
  }

  render()
}

pattern.addEventListener('input', apply)
guide.addEventListener('input', apply)
field.addEventListener('input', render)
document.addEventListener('selectionchange', render)
apply()
