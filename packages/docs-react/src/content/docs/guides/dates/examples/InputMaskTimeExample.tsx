import { dateMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'

const arrival = dateMask({ format: 'HH:mm', min: '08:00', max: '17:30' })

export const InputMaskTimeExample = () => {
  const { ref } = useInputMask({ mask: arrival })

  return (
    <>
      <label className="form-label" htmlFor="imTime">Arrival, 08:00 to 17:30</label>
      <input ref={ref} className="form-control" id="imTime" inputMode="decimal" />
    </>
  )
}
