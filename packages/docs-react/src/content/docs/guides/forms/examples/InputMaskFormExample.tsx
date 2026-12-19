import { useInputMask } from '@coreui/react-input-mask'
import { type FormEvent, useState } from 'react'

export const InputMaskFormExample = () => {
  const [text, setText] = useState('')
  const [raw, setRaw] = useState('')
  const [complete, setComplete] = useState(false)
  const [result, setResult] = useState('')
  const { ref } = useInputMask({
    mask: '+48 000 000 000',
    onValueChange(state) {
      setRaw(state.raw)
      setComplete(state.complete)
    }
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setResult(complete ? `Sent ${raw}` : 'Fill in the whole number')
  }

  const handleReset = () => {
    setText('')
    setResult('')
  }

  return (
    <form onSubmit={handleSubmit} onReset={handleReset}>
      <label className="form-label" htmlFor="imFormPhone">
        Phone
      </label>
      <input
        ref={ref}
        className="form-control mb-2"
        id="imFormPhone"
        name="phone"
        type="tel"
        value={text}
        onChange={event => setText(event.currentTarget.value)}
        required
        aria-describedby="imFormResult"
      />
      <button className="btn btn-primary me-2" type="submit">
        Send
      </button>
      <button className="btn btn-secondary" type="reset">
        Reset
      </button>
      <output className="d-block mt-2" id="imFormResult">
        {result}
      </output>
    </form>
  )
}
