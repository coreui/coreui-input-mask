import {
 afterEach, describe, expect, it
} from 'vitest'
import { cdp, server, userEvent } from 'vitest/browser'
import { createMask, dateMask } from '../../src/index.ts'
import type { MaskState } from '../../src/index.ts'

type Session = { send(method: string, params?: Record<string, unknown>): Promise<unknown> }

const DAY = dateMask({ format: 'dd/MM/yyyy' })
const TIME = dateMask({ format: 'HH:mm' })

const setup = (mask = DAY, value = '') => {
  const form = document.createElement('form')
  const input = document.createElement('input')
  const changes: MaskState[] = []
  const rejected: string[] = []

  input.defaultValue = value
  form.append(input)
  document.body.append(form)

  return {
    form,
    input,
    changes,
    rejected,
    mask: createMask(input, {
      mask,
      onValueChange: state => changes.push(state),
      onReject: text => rejected.push(text)
    })
  }
}

const caret = (input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]
const undo = () => userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
const redo = () => userEvent.keyboard('{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}')

const type = async (input: HTMLInputElement, text: string, start?: number, end = start) => {
  input.focus()

  if (start !== undefined) {
    input.setSelectionRange(start, end ?? start)
  }

  await userEvent.keyboard(text)
}

const send = (input: HTMLInputElement, text: string, inputType = 'insertFromPaste', before = true) => {
  input.focus()

  const { value } = input
  const start = input.selectionStart ?? value.length
  const end = input.selectionEnd ?? start

  if (before) {
    input.dispatchEvent(new InputEvent('beforeinput', {
      inputType,
      data: text,
      bubbles: true,
      cancelable: true
    }))
  }

  input.value = value.slice(0, start) + text + value.slice(end)
  input.setSelectionRange(start + text.length, start + text.length)
  input.dispatchEvent(new InputEvent('input', { inputType, data: text, bubbles: true }))
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('date in a field', () => {
  it('T7 T8 takes a date typed with its separators and without leading zeros', async () => {
    const { input, mask, changes, rejected } = setup()

    await type(input, '1/2/2026')
    expect([input.value, mask.raw, mask.complete, caret(input)]).toEqual(['01/02/2026', '2026-02-01', true, [10, 10]])
    expect(changes.map(state => state.formatted)).toEqual([
      '1', '01/', '01/2', '01/02/', '01/02/2', '01/02/20', '01/02/202', '01/02/2026'
    ])
    expect(rejected).toEqual([])
  })

  it('T8 keeps a typed separator in the field after blur', async () => {
    const { input, mask } = setup()

    await type(input, '16/')
    input.blur()
    expect([input.value, mask.raw]).toEqual(['16/', '--16'])

    await type(input, '05', 3)
    expect(input.value).toBe('16/05')
  })

  it('T8 a separator that only moves the caret calls neither callback', async () => {
    const { input, changes, rejected } = setup(DAY, '16/05/2019')

    await type(input, '/', 2)
    expect([input.value, caret(input), changes.length, rejected]).toEqual(['16/05/2019', [3, 3], 0, []])
  })

  it('T7 T8 D9a tells onReject about a digit with no room, a letter and a separator with nothing before it', async () => {
    const { input, rejected } = setup()

    await type(input, '/16052019')
    await type(input, '9x/')
    expect([input.value, rejected]).toEqual(['16/05/2019', ['/', '9', 'x', '/']])
  })

  it('T10 D5 Backspace and Delete at a separator take the digit next to it and leave the other sections', async () => {
    const { input, mask } = setup(DAY, '16/05/2019')

    await type(input, '{Backspace}', 3)
    expect([input.value, mask.raw, caret(input)]).toEqual(['1/05/2019', '2019-05-1', [1, 1]])

    await type(input, '7')
    expect([input.value, caret(input)]).toEqual(['17/05/2019', [2, 2]])

    await type(input, '{Delete}')
    expect([input.value, caret(input)]).toEqual(['17/5/2019', [2, 2]])
  })

  it('T10 E11 Backspace removes a typed separator, then the digits', async () => {
    const { input } = setup()

    await type(input, '1/{Backspace}')
    expect(input.value).toBe('01')

    await type(input, '{Backspace}{Backspace}')
    expect(input.value).toBe('')
  })

  it('T6 T10 corrects the month of a date that does not exist for a moment', async () => {
    const { input, mask } = setup(DAY, '31/01/2026')

    await type(input, '02', 3, 5)
    expect([input.value, mask.complete]).toEqual(['31/02/2026', false])

    await type(input, '03', 3, 5)
    expect([input.value, mask.complete]).toEqual(['31/03/2026', true])
  })

  it('K2 undo and redo go through what the field showed', async () => {
    const { input } = setup(TIME)

    await type(input, '9:3')
    expect(input.value).toBe('09:3')
    await undo()
    expect(input.value).toBe('09:')
    await undo()
    expect([input.value, caret(input)]).toEqual(['9', [1, 1]])
    await redo()
    expect(input.value).toBe('09:')
  })

  it('T9 T11 pastes an ISO date in the order of the field, and refuses a text it cannot read', () => {
    const { input, mask, rejected } = setup(DAY, '16/05/2019')

    input.focus()
    input.setSelectionRange(0, 10)
    send(input, '2026-12-31')
    expect([input.value, mask.raw, caret(input)]).toEqual(['31/12/2026', '2026-12-31', [10, 10]])

    input.setSelectionRange(0, 10)
    send(input, '31 December 2026')
    expect([input.value, caret(input), rejected]).toEqual(['31/12/2026', [0, 10], ['31 December 2026']])
  })

  it('T11 D11 reads an autofilled birthday, a value the page wrote and the value of a reset', async () => {
    const { form, input, mask } = setup(DAY, '1/2/2026')

    expect(input.value).toBe('01/02/2026')

    input.value = '1990-05-16'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect([input.value, mask.raw]).toEqual(['16/05/1990', '1990-05-16'])

    input.value = '1.2.2026'
    mask.sync()
    expect(input.value).toBe('01/02/2026')

    form.reset()
    await expect.poll(() => input.value).toBe('01/02/2026')
  })

  it('T11 D11 K7 edits a value the page wrote at the digit the caret was at', async () => {
    const { input } = setup()

    input.focus()
    input.value = '12052026'
    await type(input, '{Backspace}', 4)
    expect([input.value, caret(input)]).toEqual(['12/0/2026', [4, 4]])
  })

  it('T12 D4 follows a field that sends no beforeinput', () => {
    const { input } = setup()

    for (const char of '1/052') {
      send(input, char, 'insertText', false)
    }

    expect(input.value).toBe('01/05/2')

    input.value = '01/05/'
    input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }))
    expect(input.value).toBe('01/05')
  })

  it('T13 update keeps the date when the order changes', () => {
    const { input, mask } = setup(DAY, '16/05/2019')

    mask.update(dateMask({ format: 'yyyy-MM-dd' }))
    expect([input.value, mask.raw]).toEqual(['2019-05-16', '2019-05-16'])
  })

  it('T11 K7 an edit of a value the page wrote in ISO order changes the section the user sees at the caret', async () => {
    const both = setup(dateMask({ format: 'dd/MM/yyyy HH:mm' }))

    both.input.value = '2026-12-10T09:30'
    both.input.focus()
    both.input.setSelectionRange(8, 10)
    send(both.input, '05')
    expect([both.input.value, both.mask.raw]).toEqual(['05/12/2026 09:30', '2026-12-05T09:30'])

    const { input, mask } = setup()

    input.value = '2026-12-31'
    await type(input, '{Backspace}', 10)
    expect([input.value, mask.raw, caret(input)]).toEqual(['3/12/2026', '2026-12-3', [1, 1]])
  })

  it('T11 K7 all of a value the page wrote in ISO order is all of the value', async () => {
    const { input, mask } = setup()

    input.value = '2026-12-05'
    await type(input, '3/1/2027', 0, 10)
    expect(mask.raw).toBe('2027-01-03')

    input.value = '1/2/2026'
    await type(input, '{Backspace}', 0, 8)
    expect([input.value, mask.raw]).toEqual(['', ''])
  })

  it.each([
    ['dd/MM/yyyy HH:mm', '2026-12-10T09:30', 11, '{Backspace}', '10/12/202 09:30'],
    ['dd/MM/yyyy HH:mm', '2026-12-10 09:30', 11, '{Backspace}', '10/12/202 09:30'],
    ['dd/MM/yyyy HH:mm', '2026-12-10T09:30', 10, '{Backspace}', '1/12/2026 09:30'],
    ['dd/MM/yyyy HH:mm', '2026-12-10T09:30', 10, '{Delete}', '10/2/2026 09:30'],
    ['MM/dd/yyyy HH:mm', '2026-12-10T09:30', 11, '{Backspace}', '12/10/202 09:30'],
    ['dd/MM/yyyy', '1/2/2026', 1, '{Backspace}', '/02/2026']
  ])('T11 D11 %s over %s, caret %i, %s removes one written digit', async (format, written, offset, key, value) => {
    const { input } = setup(dateMask({ format }))

    input.value = written
    await type(input, key, offset)
    expect(input.value).toBe(value)
  })

  it.each([
    [1, '05/12/026', 6],
    [4, '05/12/202', 9],
    [5, '0/12/2026', 1],
    [6, '05/2/2026', 3],
    [8, '05/12/2026', 0],
    [9, '5/12/2026', 0]
  ])('T11 K7 Backspace at %i of 2026-12-05 written by the page removes one digit at most', async (offset, value, place) => {
    const { input } = setup()

    input.value = '2026-12-05'
    await type(input, '{Backspace}', offset)
    expect([input.value, caret(input)]).toEqual([value, [place, place]])
  })

  it('T11 D11 a selection that comes out backwards in the order of the format removes nothing', async () => {
    const { input } = setup()

    input.value = '2026-12-10'
    await type(input, '{Backspace}', 0, 8)
    expect([input.value, caret(input)]).toEqual(['10/12/2026', [0, 0]])
  })

  it('T11 D11 a selection that would take in more than was selected removes nothing', async () => {
    const { input } = setup(dateMask({ format: 'dd/MM/yyyy HH:mm' }))

    input.value = '2026-12-10T09:30'
    await type(input, '{Backspace}', 8, 16)
    expect(input.value).toBe('10/12/2026 09:30')

    input.value = '1/2/2026 3:4'
    await type(input, '{Backspace}', 0, 3)
    expect(input.value).toBe('//2026 03:04')
  })

  it.each([
    '12/10/202',
    '12/10/2026'
  ])('D4 D5 reads the text when a deletion left %s instead of removing at the caret', left => {
    const { input } = setup()

    input.value = '12/10/2026'
    input.focus()
    input.setSelectionRange(3, 3)
    input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }))
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, left)
    input.setSelectionRange(3, 3)
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))

    expect([input.value, caret(input)]).toEqual([left, [3, 3]])
  })

  it('T12 a digit removed without beforeinput leaves the caret in its section', async () => {
    const { input, mask } = setup(dateMask({ format: 'HH:mm:ss' }))

    mask.setRaw('1:2:45')
    input.focus()
    input.value = '1::45'
    input.setSelectionRange(2, 2)
    input.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }))
    expect([input.value, caret(input)]).toEqual(['1::45', [2, 2]])
    await type(input, '3')
    expect(input.value).toBe('1:3:45')
  })
})

describe.runIf(server.browser === 'chromium')('date and composition in Chromium', () => {
  const session = () => cdp() as unknown as Session
  const commit = async (text: string) => {
    await session().send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await session().send('Input.insertText', { text })
  }

  it('T7 T8 T9 D6 reads committed characters like typed ones', async () => {
    const { input, mask } = setup()

    input.focus()
    await commit('1')
    await commit('/')
    expect(input.value).toBe('01/')

    await commit('\u{FF12}/2026')
    expect([input.value, mask.raw]).toEqual(['01/02/2026', '2026-02-01'])
  })
})
