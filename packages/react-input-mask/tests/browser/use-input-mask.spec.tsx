import { CFormInput } from '@coreui/react'
import {
 type MaskState, dateMask, listMask, numberMask
} from '@coreui/input-mask'
import {
  type ComponentProps,
  Fragment,
  type ReactNode,
  StrictMode,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { type Root, createRoot, hydrateRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import {
 afterEach, describe, expect, it
} from 'vitest'
import { cdp, server, userEvent } from 'vitest/browser'
import { type UseInputMaskOptions, useInputMask } from '../../src/index.ts'

const PHONE = '+48 000 000 000'
const TAX = listMask(['000.000.000-00', '00.000.000/0000-00'])
const AMOUNT = numberMask({ currency: 'USD' })
const DAY = dateMask({ format: 'dd/MM/yyyy' })
const US_DAY = dateMask({ format: 'MM/dd/yyyy' })
const UP_TO_100 = numberMask({ max: 100 })
const UP_TO_10 = numberMask({ max: 10 })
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
  it('K7 takes a kind made once outside the component as mask', async () => {
    const input = render(<Field mask={TAX} defaultValue="11222333000181" />)

    expect(input.value).toBe('11.222.333/0001-81')

    await type(input, '{Backspace}{Backspace}{Backspace}')

    expect(input.value).toBe('112.223.330-00')
  })

  it('K7 M23 takes a number kind: formats the default value and regroups while typing', async () => {
    const input = render(<Field mask={AMOUNT} defaultValue="1234.5" />)

    expect(input.value).toBe('$1,234.5')

    await type(input, '6')

    expect(input.value).toBe('$1,234.56')
  })

  it('K7 T8 T13 takes a date kind, keeps the date when the format changes and types into the new one', async () => {
    const seen: string[] = []
    const report = (state: MaskState) => seen.push(`${state.formatted}|${state.raw}|${state.complete}`)
    const input = render(<Field mask={DAY} defaultValue="1/2/2026" onValueChange={report} />)

    await expect.poll(() => seen).toEqual(['01/02/2026|2026-02-01|true'])

    render(<Field mask={US_DAY} defaultValue="1/2/2026" onValueChange={report} />)
    await expect.poll(() => seen.at(-1)).toBe('02/01/2026|2026-02-01|true')

    input.focus()
    input.select()
    await userEvent.keyboard('5/')
    expect(input.value).toBe('05/')
    await expect.poll(() => seen.at(-1)).toBe('05/|-05-|false')
  })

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
    await expect.poll(() => seen).toEqual(['1', '12'])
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
    await expect.poll(() => seen).toEqual(['first', 'first'])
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
    await expect.poll(() => seen).toEqual(['first', 'first', 'second', 'rejected x'])
  })

  it('A2 follows a change of tokens alone and the removal of the placeholder', async () => {
    const hex = { X: /[0-9a-f]/ }
    const octal = { X: /[0-7]/ }
    const input = render(<Field mask="XX-XX" tokens={hex} maskPlaceholder="_" />)

    await type(input, 'a1')

    expect(input.value).toBe('a1-__')

    render(<Field mask="XX-XX" tokens={hex} />)

    expect(input.value).toBe('a1')

    render(<Field mask="XX-XX" tokens={octal} />)

    expect(input.value).toBe('1')
  })

  it('A2 formats an input that mounts in the commit that changes the mask with the new mask', () => {
    const Switch = ({ kind }: { kind: 'zip' | 'phone' }) => {
      const { ref } = useInputMask({ mask: kind === 'zip' ? '00-000' : PHONE })

      return <input key={kind} ref={ref} defaultValue="123456789" />
    }

    expect(render(<Switch kind="zip" />).value).toBe('12-345')
    expect(render(<Switch kind="phone" />).value).toBe('+48 123 456 789')
  })

  it('A2 tells a controlled input about the text a new mask gives', async () => {
    const Controlled = ({ mask }: { mask: string }) => {
      const [text, setText] = useState('')
      const [, setTick] = useState(0)
      const { ref } = useInputMask({ mask })

      return (
        <>
          <input ref={ref} value={text} onChange={event => setText(event.currentTarget.value)} />
          <button type="button" onClick={() => setTick(tick => tick + 1)}>
            render
          </button>
        </>
      )
    }

    const input = render(<Controlled mask="00-00" />)

    await type(input, '1234')
    await expect.poll(() => input.value).toBe('12-34')
    render(<Controlled mask="00/00" />)
    await expect.poll(() => input.value).toBe('12/34')
    document.querySelector('button')!.click()
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(input.value).toBe('12/34')
  })

  it('A1 keeps the value when StrictMode attaches twice and the fixed characters are ones a token accepts', () => {
    const input = render(
      <StrictMode>
        <Field mask="PL** ****" defaultValue="12" />
      </StrictMode>
    )

    expect(input.value).toBe('PL12')
  })

  describe.each([
    ['in a flushed render', flushSync],
    ['at page load', (mount: () => void) => mount()]
  ])('controlled start value mounted %s', (_when, mount) => {
    it.each([
      [PHONE, '123456789', '+48 123 456 789', ['+48 123 456 789'], ['123456789']],
      [PHONE, '+48 123 456 789', '+48 123 456 789', [], ['123456789']],
      ['00', 'x', '', [''], []]
    ])('A4 A13 reports the text only when it was not formatted, and the raw value, also under StrictMode: %s %s', async (mask, start, formatted, texts, raws) => {
      const Controlled = ({ seen }: { seen: { raws: string[]; texts: string[] } }) => {
        const [text, setText] = useState(start)
        const { ref } = useInputMask({ mask, onValueChange: state => seen.raws.push(state.raw) })

        return (
          <input
            ref={ref}
            value={text}
            onChange={event => {
              seen.texts.push(event.currentTarget.value)
              setText(event.currentTarget.value)
            }}
          />
        )
      }

      for (const Mode of [Fragment, StrictMode]) {
        const seen = { raws: [], texts: [] }
        const container = document.createElement('div')
        const own = createRoot(container)

        document.body.append(container)
        mount(() => own.render(<Mode><Controlled seen={seen} /></Mode>))
        await new Promise(resolve => {
          setTimeout(resolve, 100)
        })

        expect(container.querySelector('input')!.value).toBe(formatted)
        expect(seen).toEqual({ raws, texts })
        flushSync(() => own.unmount())
      }
    })
  })

  it('A13 reports the raw value when the component makes a new handle on every render', async () => {
    const seen: string[] = []
    const Handle = forwardRef<unknown, ComponentProps<'input'>>((props, forwarded) => {
      const inner = useRef<HTMLInputElement>(null)

      useImperativeHandle(forwarded, () => ({ input: inner.current }))

      return <input ref={inner} {...props} />
    })

    const Controlled = () => {
      const [text, setText] = useState('')
      const { ref } = useInputMask({ mask: PHONE, onValueChange: state => seen.push(state.raw) })

      return <Handle ref={ref} value={text} onChange={event => setText(event.currentTarget.value)} />
    }

    await type(render(<Controlled />), '1')
    await expect.poll(() => seen).toEqual(['1'])
    await userEvent.keyboard('2')
    await expect.poll(() => seen).toEqual(['1', '12'])
  })

  it('A13 reports the raw value after a new mask, a default value and a value written by the parent', async () => {
    const seen: string[] = []
    const Controlled = ({ mask, start }: { mask: string; start: string }) => {
      const [text, setText] = useState(start)
      const { ref } = useInputMask({ mask, onValueChange: state => seen.push(state.raw) })

      return (
        <>
          <input ref={ref} value={text} onChange={event => setText(event.currentTarget.value)} />
          <button type="button" onClick={() => setText('600700800')}>
            saved
          </button>
        </>
      )
    }

    const input = render(<Controlled mask={PHONE} start="123456789" />)

    await expect.poll(() => input.value).toBe('+48 123 456 789')
    await expect.poll(() => seen).toEqual(['123456789'])

    render(<Controlled mask="00-000" start="" />)
    await expect.poll(() => input.value).toBe('12-345')
    await expect.poll(() => seen).toEqual(['123456789', '12345'])

    render(<Controlled mask={PHONE} start="" />)
    document.querySelector('button')!.click()
    await expect.poll(() => input.value).toBe('+48 600 700 800')
    await expect.poll(() => seen.at(-1)).toBe('600700800')
  })

  it('A13 reports a new mask that changes only whether the value is complete, how it is shown or the raw value', async () => {
    const seen: string[] = []
    const Reported = ({ mask }: Pick<UseInputMaskOptions, 'mask'>) => {
      const { ref } = useInputMask({
        mask,
        onValueChange: state => seen.push(`${state.formatted}|${state.raw}|${state.complete}`)
      })

      return <input ref={ref} />
    }

    let input = render(<Reported mask={PHONE} />)

    await type(input, '123456789')
    await expect.poll(() => seen.at(-1)).toBe('+48 123 456 789|123456789|true')

    render(<Reported mask="+48 000 000 0000" />)
    await expect.poll(() => seen.at(-1)).toBe('+48 123 456 789|123456789|false')

    render(<Reported mask="+48-000-000-0000" />)
    await expect.poll(() => seen.at(-1)).toBe('+48-123-456-789|123456789|false')

    await userEvent.keyboard('{ArrowLeft}')
    const count = seen.length

    render(<Reported mask="+48-000-000-00000" />)
    await new Promise(resolve => {
      setTimeout(resolve, 50)
    })

    expect(seen).toHaveLength(count)

    input = render(<Reported key="short" mask="000" />)
    await type(input, '123')
    await expect.poll(() => seen.at(-1)).toBe('123|123|true')

    render(<Reported key="short" mask="003" />)
    await expect.poll(() => seen.at(-1)).toBe('123|12|true')

    input = render(<Reported key="number" mask={UP_TO_100} />)
    await type(input, '50')
    await expect.poll(() => seen.at(-1)).toBe('50|50|true')

    render(<Reported key="number" mask={UP_TO_10} />)
    await expect.poll(() => seen.at(-1)).toBe('50|50|false')

    render(<Reported key="number" mask={UP_TO_100} />)
    await expect.poll(() => seen.at(-1)).toBe('50|50|true')
  })

  it('A13 calls nothing at attach for an empty field, with a placeholder or a number mask', async () => {
    const seen: string[] = []
    const Empty = ({ mask, maskPlaceholder }: Pick<UseInputMaskOptions, 'mask' | 'maskPlaceholder'>) => {
      const { ref } = useInputMask({ mask, maskPlaceholder, onValueChange: state => seen.push(state.formatted) })

      return <input ref={ref} />
    }

    render(<Empty key="date" mask="00/00/0000" maskPlaceholder="_" />)
    await new Promise(resolve => {
      setTimeout(resolve, 50)
    })
    render(<Empty key="amount" mask={AMOUNT} />)
    await new Promise(resolve => {
      setTimeout(resolve, 50)
    })

    expect(seen).toEqual([])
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
      const [, setRaw] = useState('')
      const { ref } = useInputMask({
        mask: PHONE,
        onValueChange(state) {
          states.push(state)
          setRaw(state.raw)
        }
      })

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
    await expect.poll(() => states.map(state => state.raw)).toEqual(['1', '12'])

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

  it.runIf(server.browser === 'chromium')(
    'A4 gives a controlled input the formatted text after a composition is committed',
    async () => {
      const session = cdp() as unknown as {
        send(method: string, params?: Record<string, unknown>): Promise<unknown>
      }
      const Controlled = () => {
        const [text, setText] = useState('')
        const [, setRaw] = useState('')
        const { ref } = useInputMask({ mask: '00-00', onValueChange: state => setRaw(state.raw) })

        return (
          <input ref={ref} value={text} onChange={event => setText(event.currentTarget.value)} />
        )
      }

      const input = render(<Controlled />)

      await type(input, '12')
      await session.send('Input.imeSetComposition', {
        text: '3',
        selectionStart: 1,
        selectionEnd: 1
      })
      await session.send('Input.insertText', { text: '3' })
      await new Promise(resolve => {
        setTimeout(resolve, 50)
      })

      expect(input.value).toBe('12-3')

      await session.send('Input.imeSetComposition', {
        text: 'x',
        selectionStart: 1,
        selectionEnd: 1
      })
      await session.send('Input.insertText', { text: 'x' })
      await new Promise(resolve => {
        setTimeout(resolve, 50)
      })

      expect(input.value).toBe('12-3')
    }
  )

  it('A4 A13 keeps a prefix typed by hand in a controlled input, renders included, and reports it', async () => {
    const texts: string[] = []
    const states: string[] = []

    const Controlled = () => {
      const [text, setText] = useState('')
      const [raw, setRaw] = useState('-')
      const { ref } = useInputMask({
        mask: PHONE,
        onReject: refused => texts.push(`refused ${refused}`),
        onValueChange(state) {
          states.push(`${state.formatted}|${state.raw}`)
          setRaw(state.raw)
        }
      })

      return (
        <>
          <input
            ref={ref}
            value={text}
            onChange={event => {
              texts.push(event.currentTarget.value)
              setText(event.currentTarget.value)
            }}
          />
          <output>{raw}</output>
        </>
      )
    }

    const input = render(<Controlled />)

    await type(input, '+48 1')
    await expect.poll(() => document.querySelector('output')!.textContent).toBe('1')

    expect(input.value).toBe('+48 1')
    expect(texts).toEqual(['+', '+4', '+48', '+48 ', '+48 1'])
    expect(states).toEqual(['+|', '+4|', '+48|', '+48 |', '+48 1|1'])
  })

  it('A1 keeps a prefix typed by hand when a new ref attaches on every render', async () => {
    const Inline = () => {
      const [text, setText] = useState('')
      const { ref } = useInputMask({
        mask: PHONE,
        onValueChange: state => setText(state.formatted)
      })

      return (
        <>
          <input ref={node => ref(node)} />
          <output>{text}</output>
        </>
      )
    }

    const input = render(<Inline />)

    input.focus()

    for (const [key, shown] of [['+', '+'], ['4', '+4'], ['8', '+48'], [' ', '+48 '], ['1', '+48 1']] as const) {
      await userEvent.keyboard(key)
      await expect.poll(() => document.querySelector('output')!.textContent).toBe(shown)
      expect(input.value).toBe(shown)
    }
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

  it('A9 skips inputs of a type that cannot be masked and does nothing when there is no input', () => {
    const Mixed = () => {
      const { ref } = useInputMask({ mask: '0-0' })

      return (
        <div ref={ref}>
          <input type="hidden" defaultValue="99" />
          <input type="checkbox" />
          <input type="tel" defaultValue="12" />
        </div>
      )
    }

    const Empty = () => {
      const { ref } = useInputMask({ mask: '0-0' })

      return <div ref={ref} />
    }

    render(<Mixed />)

    expect([...document.querySelectorAll('input')].map(input => input.value)).toEqual([
      '99',
      'on',
      '1-2'
    ])
    expect(() => render(<Empty />)).not.toThrow()
  })

  it('A8 formats an unformatted default value after hydration', async () => {
    const App = () => <Field mask={PHONE} defaultValue="123456789" />
    const container = document.createElement('div')

    container.innerHTML = '<input value="123456789"/>'
    document.body.append(container)

    expect(container.querySelector('input')!.value).toBe('123456789')

    const hydrated = hydrateRoot(container, <App />)

    await expect.poll(() => container.querySelector('input')!.value).toBe('+48 123 456 789')
    flushSync(() => hydrated.unmount())
  })

  it('A11 shows a capture handler the text before the mask corrects it and a change handler the text after', async () => {
    const seen: string[] = []
    const Handlers = () => {
      const { ref } = useInputMask({ mask: '0-0' })

      return (
        <input
          ref={ref}
          onInputCapture={event => seen.push(`capture ${event.currentTarget.value}`)}
          onChange={event => seen.push(`change ${event.currentTarget.value}`)}
        />
      )
    }

    await type(render(<Handlers />), '12')

    expect(seen).toEqual(['capture 1', 'change 1', 'capture 12', 'change 1-2'])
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

  it('A10 works from a stable callback ref of the consumer and keeps the history across renders', async () => {
    let own: HTMLInputElement | null = null
    const Composed = ({ label }: { label: string }) => {
      const { ref } = useInputMask({ mask: '00' })
      const composed = useCallback(
        (node: HTMLInputElement | null) => {
          own = node
          ref(node)
        },
        [ref]
      )

      return <input ref={composed} aria-label={label} />
    }

    const input = render(<Composed label="first" />)

    await type(input, '1x2')
    render(<Composed label="second" />)
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

    expect(own).toBe(input)
    expect(input.value).toBe('1')
  })
})
