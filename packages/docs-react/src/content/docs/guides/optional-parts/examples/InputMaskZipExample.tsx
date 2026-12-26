import { listMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'

const zip = listMask(['00000', '00000-0000'])

export const InputMaskZipExample = () => {
  const { ref } = useInputMask({ mask: zip })

  return <input ref={ref} className="form-control" inputMode="numeric" autoComplete="postal-code" aria-label="ZIP code, 5 or 9 digits" />
}
