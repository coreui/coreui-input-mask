import { CFormInput } from '@coreui/react'
import type { MaskState } from '@coreui/input-mask'
import {
  type ReactNode,
  StrictMode,
  forwardRef,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import {
 afterEach, describe, expect, it
} from 'vitest'
import { userEvent } from 'vitest/browser'
import { type UseInputMaskOptions, useInputMask } from '../../src/index.ts'

const PHONE = '+48 000 000 000'
let root: Root | undefined

const render = (ui: ReactNode) => {
  if (!root) {
    const container = document.createElement('div')

    document.body.append(container)
    root = createRoot(container)
  }

  flushSync(() => root!.render(ui))

  return document.querySelector('input')!
}

const type = async (input: HTMLInputElement, text: string) => {
  input.focus()
  await userEvent.keyboard(text)
}

const Field = (options: UseInputMaskOptions & { defaultValue?: string }) => {
  const { defaultValue, ...rest } = options
  const { ref } = useInputMask(rest)

  return <input ref={ref} defaultValue={defaultValue} />
}

afterEach(() => {
  flushSync(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
})

describe('useInputMask', () => {
  it('A1 masks the input its ref is put on and formats the default value', async () => {
    const input = render(<Field mask={PHONE} defaultValue="123" />)

    expect(input.value).toBe('+48 123')

    await type(input, '456x')

    expect(input.value).toBe('+48 123 456')
  })

  it('A1 leaves one instance under StrictMode and reports each edit once', async () => {
    const seen: string[] = []
    const input = render(
      <StrictMode>
        <Field mask={PHONE} onValueChange={state => seen.push(state.raw)} />
      </StrictMode>
    )

    await type(input, '12')

    expect(input.value).toBe('+48 12')
    expect(seen).toEqual(['1', '12'])
  })

  it('A1 removes the mask when the input unmounts', async () => {
    const Toggle = ({ on }: { on: boolean }) => {
      const { ref } = useInputMask({ mask: '00' })

      return on ? <input ref={ref} /> : <textarea />
    }

    const input = render(<Toggle on />)

    document.body.append(input.cloneNode())
    render(<Toggle on={false} />)
    document.body.append(input)
    await type(input, '1x')

    expect(input.value).toBe('1x')
  })

  it('A2 updates the mask when an option changes and keeps the characters', async () => {
    const input = render(<Field mask="00-00" />)

    await type(input, '1234')
    render(<Field mask="00/00" maskPlaceholder="_" />)

    expect(input.value).toBe('12/34')

    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('12/3_')
  })

  it('A2 calls the callbacks of the latest render without touching the mask', async () => {
    const seen: string[] = []
    const input = render(<Field mask="000" onValueChange={() => seen.push('first')} />)

    await type(input, '12')
    input.setSelectionRange(1, 1)
    render(
      <Field
        mask="000"
        onValueChange={() => seen.push('second')}
        onReject={text => seen.push(`rejected ${text}`)}
      />
    )

    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 1])

    await userEvent.keyboard('3x')

    expect(seen).toEqual(['first', 'first', 'second', 'rejected x'])
  })

  it('A3 causes no render of its own while the user types', async () => {
    let renders = 0
    const Counted = () => {
      const { ref } = useInputMask({ mask: PHONE })

      renders++

      return <input ref={ref} />
    }

    const input = render(<Counted />)
    const before = renders

    await type(input, '123')

    expect(renders).toBe(before)
  })

  it('A4 gives a controlled input the formatted text and takes the parent value back when it refuses', async () => {
    const states: MaskState[] = []
    const changes: string[] = []
    const Controlled = ({ accept }: { accept: boolean }) => {
      const [text, setText] = useState('')
      const { ref } = useInputMask({ mask: PHONE, onValueChange: state => states.push(state) })

      return (
        <input
          ref={ref}
          value={text}
          onChange={event => {
            changes.push(event.currentTarget.value)

            if (accept) {
              setText(event.currentTarget.value)
            }
          }}
        />
      )
    }

    const input = render(<Controlled accept />)

    await type(input, '12')
    await expect.poll(() => input.value).toBe('+48 12')

    expect(changes).toEqual(['+48 1', '+48 12'])
    expect(states.map(state => state.raw)).toEqual(['1', '12'])

    await userEvent.keyboard('x')

    expect(changes).toEqual(['+48 1', '+48 12'])
    expect(input.value).toBe('+48 12')

    render(<Controlled accept={false} />)
    await userEvent.keyboard('3')
    await expect.poll(() => input.value).toBe('+48 12')

    expect(changes).toEqual(['+48 1', '+48 12', '+48 123'])

    render(<Controlled accept />)
    await userEvent.keyboard('4')
    await expect.poll(() => input.value).toBe('+48 124')
  })

  it('A9 finds the input inside another element, in a handle with an input property and through resolveElement', async () => {
    const Wrapped = () => {
      const { ref } = useInputMask({ mask: '0-0' })

      return (
        <div ref={ref}>
          <input defaultValue="12" />
        </div>
      )
    }

    const Handle = forwardRef<{ input: HTMLInputElement | null }>((_props, forwarded) => {
      const inner = useRef<HTMLInputElement>(null)

      useImperativeHandle(forwarded, () => ({ input: inner.current }))

      return <input ref={inner} defaultValue="34" />
    })

    const WithHandle = () => {
      const { ref } = useInputMask({ mask: '0-0' })

      return <Handle ref={ref} />
    }

    const Resolved = () => {
      const { ref } = useInputMask({
        mask: '0-0',
        resolveElement: node => (node as HTMLElement).querySelector<HTMLInputElement>('.second')
      })

      return (
        <div ref={ref}>
          <input defaultValue="56" />
          <input className="second" defaultValue="78" />
        </div>
      )
    }

    expect(render(<Wrapped />).value).toBe('1-2')
    expect(render(<WithHandle />).value).toBe('3-4')

    render(<Resolved />)

    expect([...document.querySelectorAll('input')].map(input => input.value)).toEqual(['56', '7-8'])
  })

  it('A9 masks a CoreUI CFormInput through its ref', async () => {
    const WithCoreUI = () => {
      const { ref } = useInputMask({ mask: PHONE })

      return <CFormInput ref={ref} label="Phone" />
    }

    const input = render(<WithCoreUI />)

    await type(input, '123456789')

    expect(input.value).toBe('+48 123 456 789')
    expect(input.classList.contains('form-control')).toBe(true)
  })

  it('A10 works when the consumer calls the ref from its own callback ref', async () => {
    let own: HTMLInputElement | null = null
    const Composed = () => {
      const { ref } = useInputMask({ mask: '00' })

      return (
        <input
          ref={node => {
            own = node
            ref(node)
          }}
        />
      )
    }

    const input = render(<Composed />)

    await type(input, '1x2')

    expect(own).toBe(input)
    expect(input.value).toBe('12')
  })
})
