import { useInputMask } from '@coreui/react-input-mask'
import { useState } from 'react'

export const InputMaskRejectExample = () => {
  const [status, setStatus] = useState('')
  const { ref } = useInputMask({
    mask: '000-000',
    onReject: () => setStatus('Digits only'),
    onValueChange: () => setStatus('')
  })

  return (
    <>
      <input
        ref={ref}
        className="form-control mb-2"
        aria-label="Code, 6 digits"
        aria-describedby="imRejectStatus"
      />
      <div id="imRejectStatus" role="status">
        {status}
      </div>
    </>
  )
}
