import { CFormInput } from '@coreui/vue'
import {
  type App,
  type Component,
  createApp,
  defineComponent,
  effectScope,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
  vModelText,
  withDirectives
} from 'vue'
import {
 afterEach, describe, expect, it, vi
} from 'vitest'
import { cdp, server, userEvent } from 'vitest/browser'
import { dateMask, listMask, numberMask } from '@coreui/input-mask'
import { type VueInputMaskOptions, useInputMask, vInputMask } from '../../src/index.ts'

const PHONE = '+48 000 000 000'
const TAX = listMask(['000.000.000-00', '00.000.000/0000-00'])
const AMOUNT = numberMask({ maximumFractionDigits: 2 })
const DAY = dateMask({ format: 'dd/MM/yyyy' })
const US_DAY = dateMask({ format: 'MM/dd/yyyy' })
const UP_TO_100 = numberMask({ max: 100 })
const UP_TO_10 = numberMask({ max: 10 })
let app: App | undefined

const mount = async (component: Component) => {
  const host = document.createElement('div')

  document.body.append(host)
  app = createApp(component)
  app.mount(host)
  await nextTick()
  await nextTick()

  return host
}

const type = async (input: HTMLInputElement, text: string) => {
  input.focus()
  await userEvent.keyboard(text)
}

const tick = () =>
  new Promise(resolve => {
    setTimeout(resolve, 20)
  })

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
})

describe('kinds', () => {
  it('K7 the directive takes a kind as its value, and useInputMask takes it as mask', async () => {
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: TAX })

        return () => h('div', [withDirectives(h('input'), [[vInputMask, TAX]]), h('input', { ref: field })])
      })
    )
    const [direct, composed] = host.querySelectorAll('input')

    await type(direct!, '123456789012')
    await type(composed!, '12345678901')

    expect([direct!.value, composed!.value]).toEqual(['12.345.678/9012', '123.456.789-01'])
  })
})

describe('number', () => {
  it('K7 M23 the directive takes a bare number kind and reads a typed comma as the decimal', async () => {
    const host = await mount(defineComponent(() => () => withDirectives(h('input'), [[vInputMask, AMOUNT]])))
    const input = host.querySelector('input')!

    await type(input, '1234,5')

    expect(input.value).toBe('1,234.5')
  })
})

describe('date', () => {
  it('K7 T8 T13 the directive takes a bare date kind and keeps the date when the format changes', async () => {
    const current = shallowRef(DAY)
    const host = await mount(defineComponent(() => () => withDirectives(h('input'), [[vInputMask, current.value]])))
    const input = host.querySelector('input')!

    await type(input, '1/2/2026')

    expect(input.value).toBe('01/02/2026')

    current.value = US_DAY
    await nextTick()

    expect(input.value).toBe('02/01/2026')

    input.select()
    await userEvent.keyboard('5/')

    expect(input.value).toBe('05/')
  })
})

describe('useInputMask', () => {
  it('V1 masks the input of a template ref and formats its value', async () => {
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: PHONE })

        return () => h('input', { ref: field, value: '123' })
      })
    )
    const input = host.querySelector('input')!

    expect(input.value).toBe('+48 123')

    await type(input, '456x')

    expect(input.value).toBe('+48 123 456')
  })

  it('V1 follows the target to another element and removes the mask from the old one', async () => {
    const second = ref(false)
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: '00' })

        return () => [
          h('input', { class: 'a', ref: second.value ? undefined : field }),
          h('input', { class: 'b', ref: second.value ? field : undefined })
        ]
      })
    )
    const [a, b] = [...host.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement]

    await type(a, '1x')

    expect(a.value).toBe('1')

    second.value = true
    await nextTick()
    await type(b, '2x')
    await type(a, 'y')

    expect([a.value, b.value]).toEqual(['1y', '2'])
  })

  it('V1 removes the mask when the component unmounts', async () => {
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: '00' })

        return () => h('input', { ref: field })
      })
    )
    const input = host.querySelector('input')!

    app!.unmount()
    app = undefined
    document.body.append(input)
    await type(input, '1x')

    expect(input.value).toBe('1x')
  })

  it('V2 follows a change of the mask, of the tokens alone and the removal of the placeholder', async () => {
    const hex = { X: /[0-9a-f]/ }
    const octal = { X: /[0-7]/ }
    const options = shallowRef<VueInputMaskOptions>({
      mask: 'XX-XX',
      tokens: hex,
      maskPlaceholder: '_'
    })
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, options)

        return () => h('input', { ref: field })
      })
    )
    const input = host.querySelector('input')!

    await type(input, 'a1')

    expect(input.value).toBe('a1-__')

    options.value = { mask: 'XX-XX', tokens: hex }
    await nextTick()

    expect(input.value).toBe('a1')

    options.value = { mask: 'XX-XX', tokens: octal }
    await nextTick()

    expect(input.value).toBe('1')
  })

  it('V2 calls the callbacks the options hold when the edit happens', async () => {
    const seen: string[] = []
    const options = shallowRef<VueInputMaskOptions>({
      mask: '000',
      onValueChange: () => seen.push('first')
    })
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, options)

        return () => h('input', { ref: field })
      })
    )
    const input = host.querySelector('input')!

    await type(input, '1')
    await tick()
    options.value = {
      mask: '000',
      onValueChange: () => seen.push('second'),
      onReject: text => seen.push(`rejected ${text}`)
    }
    await nextTick()
    await userEvent.keyboard('2x')
    await tick()

    expect(seen).toEqual(['first', 'second', 'rejected x'])
  })

  it('V4 finds the input inside another element, in a component and through resolveElement', async () => {
    const Inner = defineComponent(() => () => h('label', [h('input', { value: '34' })]))
    const host = await mount(
      defineComponent(() => {
        const wrapper = ref<HTMLElement | null>(null)
        const component = ref(null)
        const resolved = ref<HTMLElement | null>(null)

        useInputMask(wrapper, { mask: '0-0' })
        useInputMask(component, { mask: '0-0' })
        useInputMask(resolved, {
          mask: '0-0',
          resolveElement: target =>
            (target as HTMLElement).querySelector<HTMLInputElement>('.second')
        })

        return () => [
          h('div', { ref: wrapper }, [
            h('input', { type: 'hidden', value: '9' }),
            h('input', { value: '12' })
          ]),
          h(Inner, { ref: component }),
          h('div', { ref: resolved }, [
            h('input', { value: '56' }),
            h('input', { class: 'second', value: '78' })
          ])
        ]
      })
    )

    expect([...host.querySelectorAll('input')].map(input => input.value)).toEqual([
      '9',
      '1-2',
      '3-4',
      '56',
      '7-8'
    ])
  })

  it('V4 takes the input a component exposes as inputRef and leaves a component with several roots and nothing exposed alone', async () => {
    const Exposing = defineComponent((_props, { expose }) => {
      const inputRef = ref<HTMLInputElement | null>(null)

      expose({ inputRef })

      return () => [
        h('label', 'Code'),
        h('input', { ref: inputRef, value: '12' }),
        h('small', 'hint')
      ]
    })
    const Silent = defineComponent(() => () => [h('label', 'Code'), h('input', { value: '34' })])
    const host = await mount(
      defineComponent(() => {
        const exposing = ref(null)
        const silent = ref(null)

        useInputMask(exposing, { mask: '0-0' })
        useInputMask(silent, { mask: '0-0' })

        return () => [
          h(Exposing, { ref: exposing }),
          h(Silent, { ref: silent }),
          h('input', { value: '56' })
        ]
      })
    )

    expect([...host.querySelectorAll('input')].map(input => input.value)).toEqual([
      '1-2',
      '34',
      '56'
    ])
  })

  it('V4 masks a CoreUI CFormInput through a wrapper, through resolveElement and, with a floating label, through its ref', async () => {
    const host = await mount(
      defineComponent(() => {
        const wrapper = ref<HTMLElement | null>(null)
        const byId = ref(null)
        const floating = ref(null)

        useInputMask(wrapper, { mask: PHONE })
        useInputMask(byId, {
          mask: '00/00',
          resolveElement: () => document.querySelector('#by-id')
        })
        useInputMask(floating, { mask: '00-00' })

        return () => [
          h('div', { ref: wrapper }, [h(CFormInput, { label: 'Phone', text: 'Nine digits' })]),
          h(CFormInput, { ref: byId, id: 'by-id', label: 'Date' }),
          h(CFormInput, { ref: floating, floatingLabel: 'Code' }),
          h('input', { class: 'after' })
        ]
      })
    )
    const [phone, date, code, after] = [...host.querySelectorAll('input')] as [
      HTMLInputElement,
      HTMLInputElement,
      HTMLInputElement,
      HTMLInputElement
    ]

    await type(phone, '123456789')
    await type(date, '1234')
    await type(code, '1234')
    await type(after, 'x')

    expect([phone.value, date.value, code.value, after.value]).toEqual([
      '+48 123 456 789',
      '12/34',
      '12-34',
      'x'
    ])
    expect(phone.classList.contains('form-control')).toBe(true)
  })

  it('V5 gives v-model the formatted text, leaves it alone for a rejected character and follows it from outside', async () => {
    const text = ref('')
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: PHONE })

        return () =>
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue': (value: string) => (text.value = value)
            }),
            [[vModelText, text.value]]
          )
      })
    )
    const input = host.querySelector('input')!

    await type(input, '12x')

    expect([input.value, text.value]).toEqual(['+48 12', '+48 12'])

    text.value = '+48 555'
    await nextTick()
    await userEvent.keyboard('6')

    expect([input.value, text.value]).toEqual(['+48 555 6', '+48 555 6'])
  })

  it('V5 V6 keeps a prefix typed by hand in the field and the model, and reports it', async () => {
    const model = ref('')
    const raw = ref('-')
    const refused: string[] = []
    const states: string[] = []
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, {
          mask: PHONE,
          onReject: text => refused.push(text),
          onValueChange(state) {
            states.push(`${state.formatted}|${state.raw}`)
            raw.value = state.raw
          }
        })

        return () => [
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue'(value: string) {
                model.value = value
              }
            }),
            [[vModelText, model.value]]
          ),
          h('output', `${model.value}|${raw.value}`)
        ]
      })
    )
    const input = host.querySelector('input')!

    await type(input, '+48 1')
    await tick()

    expect(input.value).toBe('+48 1')
    expect(host.querySelector('output')!.textContent).toBe('+48 1|1')
    expect(states).toEqual(['+|', '+4|', '+48|', '+48 |', '+48 1|1'])
    expect(refused).toEqual([])

    model.value = ''
    await tick()
    await type(input, '+4')
    await tick()
    model.value = ''
    await tick()

    expect(input.value).toBe('')
  })

  it('V5 gives the model of a CoreUI CFormInput the formatted text', async () => {
    const text = ref('')
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLElement | null>(null)

        useInputMask(field, { mask: PHONE })

        return () =>
          h('div', { ref: field }, [
            h(CFormInput, {
              modelValue: text.value,
              'onUpdate:modelValue': (value: string) => (text.value = value)
            })
          ])
      })
    )
    const input = host.querySelector('input')!

    await type(input, '123x4')
    await nextTick()

    expect([input.value, text.value]).toEqual(['+48 123 4', '+48 123 4'])
  })

  it('V5 gives the model the formatted text for a value that was not formatted, at start and when it is set later', async () => {
    const text = ref('123')
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: PHONE })

        return () =>
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue': (value: string) => (text.value = value)
            }),
            [[vModelText, text.value]]
          )
      })
    )
    const input = host.querySelector('input')!

    expect([input.value, text.value]).toEqual(['+48 123', '+48 123'])

    text.value = '555666'
    await nextTick()
    await nextTick()

    expect([input.value, text.value]).toEqual(['+48 555 666', '+48 555 666'])
  })

  it('V5 leaves the model alone for a start value that is formatted', async () => {
    const written: string[] = []
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: PHONE })

        return () =>
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue': (value: string) => written.push(value)
            }),
            [[vModelText, '+48 123 456 789']]
          )
      })
    )

    await nextTick()

    expect(host.querySelector('input')!.value).toBe('+48 123 456 789')
    expect(written).toEqual([])
  })

  it('V2 follows options changed in place', async () => {
    const options = reactive<VueInputMaskOptions>({ mask: '00-00' })
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, options)

        return () => h('input', { ref: field, value: '1234' })
      })
    )
    const input = host.querySelector('input')!

    options.mask = '00/00'
    await nextTick()

    expect(input.value).toBe('12/34')
  })

  it('V1 follows the input when the component it sits in replaces it', async () => {
    const second = ref(false)
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLElement | null>(null)

        useInputMask(field, { mask: '00-00' })

        return () => h('label', { ref: field }, [h('input', { key: second.value ? 'two' : 'one' })])
      })
    )

    await type(host.querySelector('input')!, '1234')

    expect(host.querySelector('input')!.value).toBe('12-34')

    second.value = true
    await nextTick()
    await nextTick()
    await type(host.querySelector('input')!, '5678x')

    expect(host.querySelector('input')!.value).toBe('56-78')
  })

  it('V6 keeps the typed characters when the callback changes state the component renders', async () => {
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)
        const text = ref('')
        const raw = ref('')

        useInputMask(field, { mask: PHONE, onValueChange: state => (raw.value = state.raw) })

        return () => [
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue': (value: string) => (text.value = value)
            }),
            [[vModelText, text.value]]
          ),
          h('output', `${text.value}|${raw.value}`)
        ]
      })
    )
    const input = host.querySelector('input')!

    await type(input, '12')
    await tick()

    expect(input.value).toBe('+48 12')
    expect(host.querySelector('output')!.textContent).toBe('+48 12|12')
  })

  it.runIf(server.browser === 'chromium')(
    'V7 gives v-model the formatted text after a composition is committed',
    async () => {
      const session = cdp() as unknown as {
        send(method: string, params?: Record<string, unknown>): Promise<unknown>
      }
      const text = ref('')
      const host = await mount(
        defineComponent(() => {
          const field = ref<HTMLInputElement | null>(null)

          useInputMask(field, { mask: '00-00' })

          return () =>
            withDirectives(
              h('input', {
                ref: field,
                'onUpdate:modelValue': (value: string) => (text.value = value)
              }),
              [[vModelText, text.value]]
            )
        })
      )
      const input = host.querySelector('input')!

      const composing: boolean[] = []

      input.addEventListener('input', event => composing.push((event as InputEvent).isComposing))
      await type(input, '12')
      await session.send('Input.imeSetComposition', {
        text: '3',
        selectionStart: 1,
        selectionEnd: 1
      })

      expect([input.value, text.value]).toEqual(['123', '12'])
      expect(composing).toContain(true)

      await session.send('Input.insertText', { text: '3' })
      await tick()

      expect([input.value, text.value]).toEqual(['12-3', '12-3'])
    }
  )
})

describe('v-input-mask', () => {
  it('V3 masks the input with a pattern string and with options, and follows a new value', async () => {
    const seen: string[] = []
    const pattern = ref('00-00')
    const options = shallowRef<VueInputMaskOptions>({
      mask: '000',
      onValueChange: state => seen.push(state.raw)
    })
    const host = await mount(
      defineComponent(() => () => [
        withDirectives(h('input', { class: 'a', value: '1234' }), [[vInputMask, pattern.value]]),
        withDirectives(h('input', { class: 'b' }), [[vInputMask, options.value]])
      ])
    )
    const [a, b] = [...host.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement]

    expect(a.value).toBe('12-34')

    pattern.value = '00/00'
    await nextTick()

    expect(a.value).toBe('12/34')

    await type(b, '1x')
    await tick()
    options.value = { mask: '0-0-0', onValueChange: state => seen.push(`new ${state.raw}`) }
    await nextTick()
    await userEvent.keyboard('2')
    await tick()

    expect(b.value).toBe('1-2')
    expect(seen).toEqual(['1', 'new 12'])
  })

  it('V3 gives v-model the formatted text whichever directive comes first', async () => {
    for (const maskFirst of [true, false]) {
      const text = ref('1234')
      const host = await mount(
        defineComponent(() => () => {
          const model: [typeof vModelText, string] = [vModelText, text.value]
          const mask: [typeof vInputMask, string] = [vInputMask, '00-00']

          return withDirectives(
            h('input', { 'onUpdate:modelValue': (value: string) => (text.value = value) }),
            maskFirst ? [mask, model] : [model, mask]
          )
        })
      )

      await nextTick()

      expect([host.querySelector('input')!.value, text.value]).toEqual(['12-34', '12-34'])

      app!.unmount()
      app = undefined
      document.body.replaceChildren()
    }
  })

  it('V3 keeps the caret and the history when the parent renders with an equal inline value', async () => {
    const other = ref(0)
    const host = await mount(
      defineComponent(() => () => [
        withDirectives(h('input'), [[vInputMask, { mask: PHONE }]]),
        h('output', String(other.value))
      ])
    )
    const input = host.querySelector('input')!

    await type(input, '123456')
    input.setSelectionRange(5, 5)
    other.value++
    await nextTick()

    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 5])

    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

    expect(input.value).toBe('+48 123 45')
  })

  it('V3 finds the input inside the element it is put on and removes the mask on unmount', async () => {
    const shown = ref(true)
    const host = await mount(
      defineComponent(
        () => () =>
          shown.value ? withDirectives(h('label', [h('input')]), [[vInputMask, '00']]) : h('span')
      )
    )
    const input = host.querySelector('input')!

    await type(input, '1x')

    expect(input.value).toBe('1')

    shown.value = false
    await nextTick()
    document.body.append(input)
    await type(input, 'y')

    expect(input.value).toBe('1y')
  })
})

describe('after review', () => {
  it('V1 takes getters for the target and the options, also a target that is not reactive', async () => {
    let plain: HTMLInputElement | null = null
    const mask = ref('00-00')
    const host = await mount(
      defineComponent(() => {
        useInputMask(
          () => plain,
          () => ({ mask: mask.value })
        )

        return () =>
          h('input', {
            ref(node) {
              plain = node as HTMLInputElement | null
            },
            value: '1234'
          })
      })
    )
    const input = host.querySelector('input')!

    expect(input.value).toBe('12-34')

    mask.value = '00/00'
    await nextTick()

    expect(input.value).toBe('12/34')
  })

  it('V1 attaches once the mask becomes valid and stays off after its scope is stopped', async () => {
    const mask = ref('')
    const other = ref(0)
    let scope: ReturnType<typeof effectScope> | undefined
    const host = document.createElement('div')

    document.body.append(host)
    app = createApp(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        scope = effectScope()
        scope.run(() => useInputMask(field, () => ({ mask: mask.value })))

        return () => [h('input', { ref: field, value: '1234' }), h('output', String(other.value))]
      })
    )
    app.config.errorHandler = () => {}
    app.config.warnHandler = () => {}
    app.mount(host)
    await nextTick()

    const input = host.querySelector('input')!

    expect(input.value).toBe('1234')

    mask.value = '00-00'
    await nextTick()

    expect(input.value).toBe('12-34')

    scope!.stop()
    other.value++
    await nextTick()
    await type(input, 'x')

    expect(input.value).toBe('1234x')
  })

  it('V4 passes over an exposed inputRef of a type that cannot be masked', async () => {
    const Hidden = defineComponent((_props, { expose }) => {
      const inputRef = ref<HTMLInputElement | null>(null)

      expose({ inputRef })

      return () => h('input', { ref: inputRef, type: 'hidden', value: '1234' })
    })
    const host = await mount(
      defineComponent(() => {
        const component = ref(null)

        useInputMask(component, { mask: '00-00' })

        return () => h(Hidden, { ref: component })
      })
    )

    expect(host.querySelector('input')!.value).toBe('1234')
  })

  it('V5 keeps the model and the raw value in step after a new mask and a value written by the model', async () => {
    const mask = ref(PHONE)
    const text = ref('')
    const raw = ref('')
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, () => ({
          mask: mask.value,
          onValueChange: state => (raw.value = state.raw)
        }))

        return () =>
          withDirectives(
            h('input', {
              ref: field,
              'onUpdate:modelValue': (value: string) => (text.value = value)
            }),
            [[vModelText, text.value]]
          )
      })
    )
    const input = host.querySelector('input')!

    await type(input, '123456789')
    await tick()
    mask.value = '00-000'
    await nextTick()
    await tick()

    expect([input.value, text.value, raw.value]).toEqual(['12-345', '12-345', '12345'])

    text.value = '99111'
    await nextTick()
    await tick()

    expect([input.value, text.value, raw.value]).toEqual(['99-111', '99-111', '99111'])
  })

  it('V6 reports a new mask that changes only whether the value is complete, how it is shown or the raw value', async () => {
    const seen: string[] = []
    const report = async (mask: VueInputMaskOptions['mask'], text: string) => {
      const current = ref(mask)
      const host = await mount(
        defineComponent(() => {
          const field = ref<HTMLInputElement | null>(null)

          useInputMask(field, () => ({
            mask: current.value,
            onValueChange: state => seen.push(`${state.formatted}|${state.raw}|${state.complete}`)
          }))

          return () => h('input', { ref: field })
        })
      )

      await type(host.querySelector('input')!, text)
      await tick()

      return async (next: VueInputMaskOptions['mask']) => {
        current.value = next
        await nextTick()
        await tick()
      }
    }

    const phone = await report(PHONE, '123456789')

    expect(seen.at(-1)).toBe('+48 123 456 789|123456789|true')

    await phone('+48 000 000 0000')

    expect(seen.at(-1)).toBe('+48 123 456 789|123456789|false')

    await phone('+48-000-000-0000')

    expect(seen.at(-1)).toBe('+48-123-456-789|123456789|false')

    await userEvent.keyboard('{ArrowLeft}')
    const count = seen.length

    await phone('+48-000-000-00000')

    expect(seen).toHaveLength(count)

    const short = await report('000', '123')

    expect(seen.at(-1)).toBe('123|123|true')

    await short('003')

    expect(seen.at(-1)).toBe('123|12|true')

    const amount = await report(UP_TO_100, '50')

    expect(seen.at(-1)).toBe('50|50|true')

    await amount(UP_TO_10)

    expect(seen.at(-1)).toBe('50|50|false')

    await amount(UP_TO_100)

    expect(seen.at(-1)).toBe('50|50|true')
  })

  it('V6 calls nothing at attach for an empty field, with a placeholder or a number mask', async () => {
    const seen: string[] = []

    for (const options of [{ mask: '00/00/0000', maskPlaceholder: '_' }, { mask: AMOUNT }]) {
      await mount(
        defineComponent(() => {
          const field = ref<HTMLInputElement | null>(null)

          useInputMask(field, () => ({ ...options, onValueChange: state => seen.push(state.formatted) }))

          return () => h('input', { ref: field })
        })
      )
    }

    await tick()

    expect(seen).toEqual([])
  })

  it('V6 does not call a callback after the mask is gone', async () => {
    const seen: string[] = []
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: '00', onValueChange: state => seen.push(state.raw) })

        return () => h('input', { ref: field })
      })
    )

    const input = host.querySelector('input')!

    input.value = '1'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    app!.unmount()
    app = undefined
    await tick()

    expect(input.value).toBe('1')
    expect(seen).toEqual([])
  })

  it('V1 rejects a character when the component renders between beforeinput and input', async () => {
    const count = ref(0)
    const host = await mount(
      defineComponent(() => {
        const field = ref<HTMLInputElement | null>(null)

        useInputMask(field, { mask: '00-00' })

        return () => [
          h('input', { ref: field, value: '1234', onBeforeinput: () => count.value++ }),
          h('output', String(count.value))
        ]
      })
    )
    const input = host.querySelector('input')!

    input.focus()
    input.setSelectionRange(0, 0)
    await userEvent.keyboard('5')

    expect(input.value).toBe('12-34')
  })

  it('V3 follows options changed in place, a value the model writes later and a replaced input', async () => {
    const options = reactive<VueInputMaskOptions>({ mask: '00-00' })
    const text = ref('1234')
    const second = ref(false)
    const host = await mount(
      defineComponent(() => () => [
        withDirectives(
          h('input', {
            class: 'a',
            'onUpdate:modelValue': (value: string) => (text.value = value)
          }),
          [
            [vModelText, text.value],
            [vInputMask, options]
          ]
        ),
        withDirectives(h('label', [h('input', { key: second.value ? 'two' : 'one' })]), [
          [vInputMask, '00']
        ])
      ])
    )
    const a = host.querySelector<HTMLInputElement>('.a')!

    await nextTick()
    options.mask = '00/00'
    await nextTick()
    await nextTick()

    expect([a.value, text.value]).toEqual(['12/34', '12/34'])

    text.value = '5566'
    await nextTick()
    await nextTick()

    expect([a.value, text.value]).toEqual(['55/66', '55/66'])

    second.value = true
    await nextTick()
    await type(host.querySelector<HTMLInputElement>('label input')!, '1x')

    expect(host.querySelector<HTMLInputElement>('label input')!.value).toBe('1')
  })

  it('V3 applies to the root element of a component and is not run for a component with several roots', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const host = await mount(
      defineComponent(() => () => [
        withDirectives(h(CFormInput, { floatingLabel: 'Code', modelValue: '1234' }), [
          [vInputMask, '00-00']
        ]),
        withDirectives(h(CFormInput, { label: 'Code', modelValue: '1234' }), [
          [vInputMask, '00-00']
        ])
      ])
    )

    await nextTick()

    expect([...host.querySelectorAll('input')].map(input => input.value)).toEqual(['12-34', '1234'])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
