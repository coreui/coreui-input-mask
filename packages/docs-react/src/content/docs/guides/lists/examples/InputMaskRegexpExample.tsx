import { regexpMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'

const pin = regexpMask({ accept: /\d{0,6}/, complete: /\d{4,6}/ })

export const InputMaskRegexpExample = () => {
  const { ref } = useInputMask({ mask: pin })

  return <input ref={ref} className="form-control" inputMode="numeric" aria-label="PIN, 4 to 6 digits" />
}
