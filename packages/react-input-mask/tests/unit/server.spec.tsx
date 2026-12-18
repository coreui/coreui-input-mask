import { format } from '@coreui/input-mask'
import { renderToString } from 'react-dom/server'
import {
 describe, expect, it, vi
} from 'vitest'
import { useInputMask } from '../../src/index.ts'

const Field = () => {
  const { ref } = useInputMask({ mask: '+48 000 000 000' })

  return <input ref={ref} defaultValue={format('123456789', '+48 000 000 000')} />
}

describe('server rendering', () => {
  it('A8 renders on the server without a DOM and keeps the formatted default value', () => {
    const error = vi.spyOn(console, 'error')

    expect(typeof document).toBe('undefined')
    expect(renderToString(<Field />)).toBe('<input value="+48 123 456 789"/>')
    expect(error).not.toHaveBeenCalled()
  })
})
