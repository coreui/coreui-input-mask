import { dateMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'
import { useState } from 'react'

const birthday = dateMask({ format: 'dd/MM/yyyy', min: '1900-01-01' })

export const InputMaskBirthdayExample = () => {
  const [result, setResult] = useState('')
  const { ref } = useInputMask({
    mask: birthday,
    onValueChange({ complete, raw }) {
      if (complete) {
        setResult(`Raw value ${raw}`)
      } else {
        setResult(raw.length === 10 ? 'This date does not exist or is before 1900' : '')
      }
    }
  })

  return (
    <>
      <label className="form-label" htmlFor="imBirthday">Date of birth, DD/MM/YYYY</label>
      <input
        ref={ref}
        className="form-control"
        id="imBirthday"
        inputMode="decimal"
        autoComplete="bday"
        aria-describedby="imBirthdayResult"
      />
      <output className="form-text d-block" id="imBirthdayResult">{result}</output>
    </>
  )
}
