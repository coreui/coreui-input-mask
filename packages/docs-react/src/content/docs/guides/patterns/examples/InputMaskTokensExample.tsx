import { useInputMask } from '@coreui/react-input-mask'

const tokens = {
  X: { test: /[0-9A-F]/, transform: (char: string) => char.toUpperCase() }
}

export const InputMaskTokensExample = () => {
  const { ref } = useInputMask({ mask: '#XXXXXX', tokens })

  return <input ref={ref} className="form-control" aria-label="Color, 6 hex digits" />
}
