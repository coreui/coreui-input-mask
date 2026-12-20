import { numberMask } from '@coreui/input-mask'
import { useInputMask } from '@coreui/react-input-mask'

const share = numberMask({
  suffix: '%',
  maximumFractionDigits: 1,
  min: 0,
  max: 100
})

export const InputMaskShareExample = () => {
  const { ref } = useInputMask({ mask: share })

  return <input ref={ref} className="form-control" inputMode="decimal" aria-label="Share, 0 to 100 percent" />
}
