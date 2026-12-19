import { useInputMask } from '@coreui/react-input-mask'
import { useState } from 'react'

export const InputMaskQuickstartExample = () => {
  const [raw, setRaw] = useState('')
  const { ref } = useInputMask({
    mask: '+48 000 000 000',
    onValueChange: state => setRaw(state.raw)
  })

  return (
    <>
      <input ref={ref} className="form-control mb-2" type="tel" aria-label="Phone number, 9 digits" />
      <div>
        Raw: <output>{raw}</output>
      </div>
    </>
  )
}
