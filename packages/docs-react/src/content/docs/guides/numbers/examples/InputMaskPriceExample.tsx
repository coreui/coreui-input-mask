import { createStateFromRaw, numberMask, unformat } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'
import { useState } from 'react'

const price = numberMask({ currency: 'USD', min: 0 })
const padded = (text: string) => createStateFromRaw(price, price.pad(unformat(text, price))).formatted

export const InputMaskPriceExample = () => {
  const [text, setText] = useState('')
  const [raw, setRaw] = useState('')
  const [complete, setComplete] = useState(false)
  const { ref } = useInputMask({
    mask: price,
    onValueChange(state) {
      setRaw(state.raw)
      setComplete(state.complete)
    }
  })

  return (
    <>
      <input
        ref={ref}
        className="form-control"
        inputMode="decimal"
        aria-label="Price in US dollars"
        value={text}
        onChange={event => setText(event.currentTarget.value)}
        onBlur={event => setText(padded(event.currentTarget.value))}
      />
      <div className="form-text" id="imPriceResult">
        {raw ? `${complete ? 'Complete' : 'Not complete'}, raw value ${raw}` : ''}
      </div>
    </>
  )
}
