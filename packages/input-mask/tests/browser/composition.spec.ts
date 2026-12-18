import {
 afterEach, describe, expect, it
} from 'vitest'
import { cdp, server } from 'vitest/browser'
import { createMask } from '../../src/index.ts'

type Session = { send(method: string, params?: Record<string, unknown>): Promise<unknown> }

const setup = (pattern: string) => {
  const input = document.createElement('input')
  const events: string[] = []

  document.body.append(input)

  for (const type of ['compositionstart', 'compositionend', 'beforeinput', 'input']) {
    input.addEventListener(type, event => {
      events.push(type.startsWith('comp') ? type : `${type}:${(event as InputEvent).inputType}`)
    })
  }

  return { input, events, mask: createMask(input, pattern) }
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

  it('D6a holds setRaw, setValue and update made during a composition until it ends', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    await session().send('Input.imeSetComposition', {
      text: '1',
      selectionStart: 1,
      selectionEnd: 1
    })
    mask.setRaw('77')
    mask.update('0/0/0/0')
    mask.setValue('34')

    expect(input.value).toBe('1')

    await session().send('Input.insertText', { text: '1' })

    expect(input.value).toBe('3/4')
    expect(mask.raw).toBe('34')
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

    expect(input.value).toBe('99')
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
