import { useInputMask } from '@coreui/react-input-mask'

export const InputMaskPlaceholderExample = () => {
  const underscore = useInputMask({ mask: '00/00/0000', maskPlaceholder: '_' })
  const letters = useInputMask({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

  return (
    <>
      <input
        ref={underscore.ref}
        className="form-control mb-2"
        aria-label="Date of birth, DD/MM/YYYY"
      />
      <input ref={letters.ref} className="form-control" aria-label="Start date, DD/MM/YYYY" />
    </>
  )
}
