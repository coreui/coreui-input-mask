import {
 afterEach, describe, expect, it, vi
} from 'vitest'
import { cdp, server } from 'vitest/browser'
import { createMask } from '../../src/index.ts'
import type { InputMaskOptions } from '../../src/index.ts'

type Session = { send(method: string, params?: Record<string, unknown>): Promise<unknown> }

const setup = (options: string | InputMaskOptions) => {
  const input = document.createElement('input')
  const events: string[] = []

  document.body.append(input)

  for (const type of ['compositionstart', 'compositionend', 'beforeinput', 'input']) {
    input.addEventListener(type, event => {
      events.push(type.startsWith('comp') ? type : `${type}:${(event as InputEvent).inputType}`)
    })
  }

  return { input, events, mask: createMask(input, options) }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe.runIf(server.browser === 'chromium')('composition in Chromium', () => {
  const session = () => cdp() as unknown as Session

  it('D6 reads one committed character as data and leaves the value alone while composing', async () => {
    const { input, events } = setup('+48 000 000 000')

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '4',
      selectionStart: 1,
      selectionEnd: 1
    })

    expect(input.value).toBe('4')

    await session().send('Input.insertText', { text: '4' })

    expect(input.value).toBe('+48 4')
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 5])
    expect(events).toContain('compositionstart')
    expect(events).toContain('compositionend')
  })

  it('D6 writes nothing after a composition that commits the selected literal', async () => {
    const rejected: string[] = []
    const { input, mask } = setup({ mask: '+48 000 000 000', onReject: text => rejected.push(text) })

    input.focus()
    await session().send('Input.insertText', { text: '1234' })
    input.setSelectionRange(7, 8)
    await session().send('Input.imeSetComposition', {
      text: ' ',
      selectionStart: 1,
      selectionEnd: 1
    })
    await session().send('Input.insertText', { text: ' ' })

    expect([input.value, mask.raw]).toEqual(['+48 123 4', '1234'])
    expect([input.selectionStart, input.selectionEnd]).toEqual([8, 8])
    expect(rejected).toEqual([])
  })

  it('D6 leaves the caret where the browser put it after a composition that commits the selected character', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    await session().send('Input.insertText', { text: '12' })
    input.setSelectionRange(1, 2)
    await session().send('Input.imeSetComposition', {
      text: '2',
      selectionStart: 1,
      selectionEnd: 1
    })
    await session().send('Input.insertText', { text: '2' })
    await session().send('Input.insertText', { text: '3' })

    expect([input.value, mask.raw]).toEqual(['12-3', '123'])
  })

  it('D6 D11 attributes a composition on a written value that ends with the text it began with', async () => {
    const { input, mask } = setup({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

    input.focus()
    input.value = 'dd/mm/yyyy1'
    input.setSelectionRange(10, 11)
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })
    await session().send('Input.insertText', { text: '1' })
    await session().send('Input.insertText', { text: '2' })

    expect([input.value, mask.raw]).toEqual(['12/mm/yyyy', '12'])
  })

  it('D6 rejects a committed character the slot does not accept', async () => {
    const { input } = setup('000')

    input.focus()
    await session().send('Input.insertText', { text: '12' })
    input.setSelectionRange(1, 1)
    await session().send('Input.imeSetComposition', {
      text: 'か',
      selectionStart: 1,
      selectionEnd: 1
    })

    expect(input.value).toBe('1か2')

    await session().send('Input.insertText', { text: 'か' })

    expect(input.value).toBe('12')
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 1])
  })

  it('D6a holds setRaw, setValue, sync and update made during a composition until it ends', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })
    mask.setRaw('77')
    mask.sync()
    mask.update('0/0/0/0')
    mask.setValue('34')

    expect(input.value).toBe('1')

    await session().send('Input.insertText', { text: '1' })
    await vi.waitFor(() => expect(input.value).toBe('3/4'))

    expect(mask.raw).toBe('34')
  })

  it('D6a reconciles the composition with the mask it began with and then runs the held updates in order', async () => {
    const { input, mask } = setup('aa')
    const changes: string[] = []

    mask.update({ mask: 'aa', onValueChange: state => changes.push(state.raw) })
    input.focus()
    await session().send('Input.imeSetComposition', {
      text: 'b',
      selectionStart: 1,
      selectionEnd: 1
    })
    mask.update({ mask: '0-a', tokens: { a: /[b-c]/ } } as never)
    mask.update({ maskPlaceholder: '_' } as never)
    await session().send('Input.insertText', { text: 'b' })

    expect(changes).toEqual(['b'])

    await vi.waitFor(() => expect(mask.raw).toBe(''))
    mask.setRaw('1b')

    expect(input.value).toBe('1-b')

    mask.setRaw('1')

    expect(input.value).toBe('1-_')
  })

  it('D6a lets a write made from the callback of the committed composition win over the held ones', async () => {
    const input = document.createElement('input')

    document.body.append(input)

    const mask = createMask(input, { mask: '00-00', onValueChange: () => mask.setRaw('99') })

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })
    mask.setRaw('55')
    await session().send('Input.insertText', { text: '1' })
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(input.value).toBe('99')
  })

  it('D6a drops the held calls when the mask is destroyed from the callback of the composition', async () => {
    const input = document.createElement('input')

    document.body.append(input)

    const mask = createMask(input, { mask: '00-00', onValueChange: () => mask.destroy() })

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })
    mask.setValue('34')
    await session().send('Input.insertText', { text: '1' })
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(input.value).toBe('1')
  })

  it('D6a throws for an invalid mask when update is called, also during a composition', async () => {
    const { input, mask } = setup('00')

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })

    expect(() => mask.update('abc\\')).toThrow(TypeError)

    await session().send('Input.insertText', { text: '1' })

    expect(input.value).toBe('1')
  })

  it('D6 sends an input event when the committed composition is rewritten', async () => {
    const { input, events } = setup('00-00')

    input.focus()
    await session().send('Input.insertText', { text: '12' })
    const sent: string[] = []

    input.addEventListener('input', event => {
      if (!event.isTrusted) {
        sent.push(`${(event as InputEvent).inputType} ${input.value}`)
      }
    })
    events.length = 0
    await session().send('Input.imeSetComposition', {
      text: '3',
      selectionStart: 1,
      selectionEnd: 1
    })
    await session().send('Input.insertText', { text: '3' })

    expect(input.value).toBe('12-3')
    expect(sent).toEqual(['insertCompositionText 12-3'])
    expect(events.at(-1)).toBe('compositionend')
  })

  it('D6 formats a committed composition typed in the middle', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    await session().send('Input.insertText', { text: '124' })
    input.setSelectionRange(2, 2)
    await session().send('Input.imeSetComposition', {
      text: '3',
      selectionStart: 1,
      selectionEnd: 1
    })
    await session().send('Input.insertText', { text: '3' })

    expect(input.value).toBe('12-34')
    expect(mask.raw).toBe('1234')
    expect([input.selectionStart, input.selectionEnd]).toEqual([4, 4])
  })
})
