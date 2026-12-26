import { listMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'
import { useState } from 'react'

const tokens = {
  P: /4/,
  L: /8/,
  F: /3/,
  U: /1/
}
const phones = listMask([
  '+PL 000 000 000',
  '+FF 0 00 00 00 00',
  '+U (000) 000-0000',
  `+${'0'.repeat(30)}`
], { tokens })

export const InputMaskCountryPhoneExample = () => {
  const [result, setResult] = useState('')
  const { ref } = useInputMask({
    mask: phones,
    onValueChange({ complete, raw }) {
      setResult(complete ? `Complete: +${raw}` : '')
    }
  })

  return (
    <>
      <label className="form-label" htmlFor="imCountryPhone">Phone number with the country code</label>
      <input
        ref={ref}
        className="form-control"
        id="imCountryPhone"
        type="tel"
        autoComplete="tel"
        aria-describedby="imCountryPhoneResult"
      />
      <output className="form-text d-block" id="imCountryPhoneResult">{result}</output>
    </>
  )
}
