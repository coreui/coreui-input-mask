import { listMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'

const taxId = listMask(['000.000.000-00', '00.000.000/0000-00'])

export const InputMaskListExample = () => {
  const { ref } = useInputMask({ mask: taxId })

  return <input ref={ref} className="form-control" inputMode="numeric" aria-label="CPF, 11 digits, or CNPJ, 14 digits" />
}
