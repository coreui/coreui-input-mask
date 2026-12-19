import { useInputMask } from '@coreui/react-input-mask'

export const InputMaskIntroductionExample = () => {
  const { ref } = useInputMask({ mask: '+48 000 000 000' })

  return <input ref={ref} className="form-control" type="tel" aria-label="Phone number, 9 digits" />
}
