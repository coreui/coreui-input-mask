import {
 afterEach, describe, expect, it, vi
} from 'vitest'
import { userEvent } from 'vitest/browser'
import {
 createMask, listMask, numberMask
} from '../../src/index.ts'
import type { InputMaskOptions, MaskState } from '../../src/index.ts'

const PHONE = '+48 000 000 000'
const isMac = navigator.platform.startsWith('Mac')

const setup = (
  options: string | InputMaskOptions = PHONE,
  attributes: Record<string, string> = {}
) => {
  const form = document.createElement('form')
  const input = document.createElement('input')
  const other = document.createElement('input')
  const events: string[] = []
  const changes: MaskState[] = []

  for (const [name, value] of Object.entries(attributes)) {
    input.setAttribute(name, value)
  }

  form.append(input, other)
  document.body.append(form)

  for (const type of ['input', 'change']) {
    input.addEventListener(type, event => {
      events.push(type === 'input' ? `input:${(event as InputEvent).inputType}` : type)
    })
  }

  const config = typeof options === 'string' ? { mask: options } : options
  const mask = createMask(input, { ...config, onValueChange: state => changes.push(state) })

  return {
    form,
    input,
    other,
    events,
    changes,
    mask
  }
}

const caret = (input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]

const fill = async (input: HTMLInputElement, text: string, start?: number, end = start) => {
  input.focus()

  if (text) {
    await userEvent.keyboard(text)
  }

  if (start !== undefined) {
    input.setSelectionRange(start, end ?? start)
  }
}

const autofill = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('typing', () => {
  it('D3 formats while the user types and reports each accepted character once', async () => {
    const { input, changes, mask } = setup()

    await fill(input, '123456789')

    expect(input.value).toBe('+48 123 456 789')
    expect(caret(input)).toEqual([15, 15])
    expect(changes.map(state => state.raw)).toEqual([
      '1',
      '12',
      '123',
      '1234',
      '12345',
      '123456',
      '1234567',
      '12345678',
      '123456789'
    ])
    expect(mask.complete).toBe(true)
  })

  it('R1 keeps a typed digit that equals a fixed character', async () => {
    const { input } = setup()

    await fill(input, '48')

    expect(input.value).toBe('+48 48')
  })

  it('D8 restores the value and the caret after a rejected character and reports nothing', async () => {
    const { input, changes } = setup()

    await fill(input, '123', 5)
    changes.length = 0
    await userEvent.keyboard('x')

    expect(input.value).toBe('+48 123')
    expect(caret(input)).toEqual([5, 5])
    expect(changes).toEqual([])
  })

  it('D8 keeps the caret where it was after a rejected Backspace', async () => {
    const { input } = setup('00aa')

    await fill(input, '12ab', 2)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('12ab')
    expect(caret(input)).toEqual([2, 2])
  })

  it('D3 shows the formatted value to a listener added before the mask', async () => {
    const input = document.createElement('input')
    const seen: string[] = []

    document.body.append(input)
    input.addEventListener('input', () => seen.push(input.value))
    createMask(input, PHONE)
    await fill(input, '12')

    expect(seen).toEqual(['+48 1', '+48 12'])
  })

  it('D9a reports a rejected character once and nothing for an accepted one or a partly accepted paste', async () => {
    const input = document.createElement('input')
    const other = document.createElement('input')
    const rejected: string[] = []

    document.body.append(input, other)
    createMask(input, {
      mask: '000',
      onReject: (text, state) => rejected.push(`${text}|${state.raw}`)
    })
    await fill(input, '1x')

    expect(rejected).toEqual(['x|1'])

    other.value = '2a3b'
    other.focus()
    other.select()
    await userEvent.copy()
    input.focus()
    await userEvent.paste()

    expect(input.value).toBe('123')
    expect(rejected).toEqual(['x|1'])

    await userEvent.keyboard('9')

    expect(rejected).toEqual(['x|1', '9|123'])

    input.setSelectionRange(0, 1)
    await userEvent.keyboard('1')

    expect(rejected).toEqual(['x|1', '9|123'])
  })

  it('E2 keeps a selected range when the typed character is rejected', async () => {
    const { input } = setup()

    await fill(input, '123456', 5, 9)
    await userEvent.keyboard('x')

    expect(input.value).toBe('+48 123 456')
    expect(caret(input)).toEqual([5, 9])
  })

  it('E3 puts the caret after a character typed in the middle', async () => {
    const { input } = setup()

    await fill(input, '123456', 7)
    await userEvent.keyboard('9')

    expect(input.value).toBe('+48 123 945 6')
    expect(caret(input)).toEqual([9, 9])
  })

  it('E1 replaces a selected range with the typed character', async () => {
    const { input } = setup()

    await fill(input, '123456789', 0, 15)
    await userEvent.keyboard('7')

    expect(input.value).toBe('+48 7')
    expect(caret(input)).toEqual([5, 5])
  })
})

describe('typed literals', () => {
  const refusing = (mask: string, options: Partial<InputMaskOptions> = {}) => {
    const rejected: string[] = []

    return { ...setup({ mask, onReject: text => rejected.push(text), ...options }), rejected }
  }

  it('E1a S6 shows a number typed with its prefix as typed and refuses nothing', async () => {
    const { input, events, changes, rejected } = refusing(PHONE)

    input.focus()

    const shown: string[] = []

    for (const key of '+48 1') {
      await userEvent.keyboard(key)
      shown.push(input.value)
      expect(caret(input)).toEqual([input.value.length, input.value.length])
    }

    await userEvent.keyboard('23 456 789')

    expect(shown).toEqual(['+', '+4', '+48', '+48 ', '+48 1'])
    expect(input.value).toBe('+48 123 456 789')
    expect(rejected).toEqual([])
    expect(changes.slice(0, 5).map(state => [state.formatted, state.raw])).toEqual([
      ['+', ''],
      ['+4', ''],
      ['+48', ''],
      ['+48 ', ''],
      ['+48 1', '1']
    ])
    expect(events.filter(type => type !== 'input:insertText')).toEqual([])
  })

  it('D9a reports a separator only when the mask does not show it there', async () => {
    const { input, changes, rejected } = refusing('00/00/0000')

    await fill(input, '12/')

    expect([input.value, rejected]).toEqual(['12/', []])

    await userEvent.keyboard('/')

    expect([input.value, rejected]).toEqual(['12/', ['/']])

    await userEvent.keyboard('34')
    input.setSelectionRange(2, 2)
    changes.length = 0
    await userEvent.keyboard('/')

    expect([input.value, caret(input), rejected]).toEqual(['12/34', [3, 3], ['/']])
    expect(changes).toEqual([])
  })

  it('G3 D9a accepts a separator the guide shows', async () => {
    const { input, rejected } = refusing('00/00', { maskPlaceholder: '_' })

    await fill(input, '12/34')

    expect([input.value, rejected]).toEqual(['12/34', []])
  })

  it('E11 D5 cuts the typed prefix where the removal starts', async () => {
    const { input, mask, rejected } = refusing(PHONE)

    await fill(input, '+48 {Backspace}{Backspace}')

    expect([input.value, caret(input)]).toEqual(['+4', [2, 2]])

    await userEvent.keyboard('8 ')
    input.setSelectionRange(0, 4)
    await userEvent.keyboard('{Delete}')

    expect([input.value, mask.raw, rejected]).toEqual(['', '', []])

    await fill(input, '+48', 1)
    await userEvent.keyboard('{Delete}')

    expect([input.value, caret(input)]).toEqual(['+', [1, 1]])
  })

  it('E10 replaces the whole value with a prefix typed over it', async () => {
    const { input, mask } = setup()

    await fill(input, '123456789', 0, 15)
    await userEvent.keyboard('+48 987')

    expect([input.value, mask.raw]).toEqual(['+48 987', '987'])
  })

  it('H2 undoes and redoes the typed prefix step by step', async () => {
    const { input, changes } = setup()

    await fill(input, '+48 1')
    changes.length = 0

    const shown: string[] = []

    for (let step = 0; step < 5; step++) {
      await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
      shown.push(input.value)
    }

    expect(shown).toEqual(['+48 ', '+48', '+4', '+', ''])

    await userEvent.keyboard('{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}')

    expect(input.value).toBe('+')
    expect(changes).toHaveLength(6)
  })

  it('D14a keeps the typed prefix after blur and sends one change event', async () => {
    const { input, other, events, mask } = setup()

    await fill(input, '+48')
    other.focus()

    expect([input.value, mask.raw, mask.complete]).toEqual(['+48', '', false])
    expect(events.filter(type => type === 'change')).toEqual(['change'])
  })

  it('D4 R4 builds the prefix from input events with no beforeinput', () => {
    const { input, mask } = setup()
    const shown: string[] = []

    for (const value of ['+', '+4', '+48', '+481', '+48 12']) {
      autofill(input, value)
      shown.push(input.value)
    }

    expect(shown).toEqual(['+', '+4', '+48', '+48 1', '+48 12'])
    expect(mask.raw).toBe('12')
  })

  it('D4 reads a number that replaces a typed prefix with no beforeinput as text', async () => {
    const { input, mask } = setup()

    await fill(input, '+48 ')
    autofill(input, '481234567')

    expect([input.value, mask.raw]).toEqual(['+48 481 234 567', '481234567'])
  })

  it('D12 H3 a reset over a typed prefix clears it and the undo history', async () => {
    const { input, form, mask } = setup()

    await fill(input, '+4')
    form.reset()
    await new Promise(resolve => {
      setTimeout(resolve, 10)
    })
    autofill(input, '123456789')
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

    expect([input.value, mask.formatted]).toEqual(['', ''])
  })

  it('D9 D2 a write clears the typed prefix, an update that changes no mask keeps it', async () => {
    const { input, form, mask } = setup()

    await fill(input, '+48')
    mask.update({ mask: PHONE, onValueChange() {} })
    mask.sync()

    expect(input.value).toBe('+48')

    mask.setRaw('')

    expect(input.value).toBe('')

    await userEvent.keyboard('+4')
    mask.update('+49 000 0000')

    expect(input.value).toBe('')

    await userEvent.keyboard('+4')
    form.reset()
    await expect.poll(() => input.value).toBe('')
  })
})

describe('deleting', () => {
  it('E6 Backspace right after a fixed character removes the character before it', async () => {
    const { input } = setup()

    await fill(input, '123456789', 8)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('+48 124 567 89')
    expect(caret(input)).toEqual([6, 6])
  })

  it('E7 Delete right before a fixed character removes the character after it', async () => {
    const { input } = setup()

    await fill(input, '123456789', 7)
    await userEvent.keyboard('{Delete}')

    expect(input.value).toBe('+48 123 567 89')
    expect(caret(input)).toEqual([7, 7])
  })

  it('E6 Backspace inside the prefix removes nothing', async () => {
    const { input, changes } = setup()

    await fill(input, '123', 2)
    changes.length = 0
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('+48 123')
    expect(caret(input)).toEqual([2, 2])
    expect(changes).toEqual([])
  })

  it('E4 Backspace on a selection removes its characters', async () => {
    const { input } = setup()

    await fill(input, '123456789', 5, 9)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('+48 156 789')
    expect(caret(input)).toEqual([5, 5])
  })

  it('E5 Backspace on a selected fixed character removes nothing', async () => {
    const { input } = setup()

    await fill(input, '123456789', 7, 8)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('+48 123 456 789')
    expect(caret(input)).toEqual([7, 7])
  })

  it('D5 deleting a word removes the characters the browser removed', async () => {
    const { input } = setup()

    await fill(input, '123456789')
    await userEvent.keyboard(isMac ? '{Alt>}{Backspace}{/Alt}' : '{Control>}{Backspace}{/Control}')

    expect(input.value).toBe('+48 123 456')
    expect(caret(input)).toEqual([11, 11])
  })

  it('D5 E8 a word deletion the mask refuses changes nothing', async () => {
    const { input, mask, changes } = setup('*-0**', { value: 'a-1bc' })

    await fill(input, '', 4)
    await userEvent.keyboard(isMac ? '{Alt>}{Backspace}{/Alt}' : '{Control>}{Backspace}{/Control}')

    expect(input.value).toBe('a-1bc')
    expect(mask.raw).toBe('a1bc')
    expect(changes).toEqual([])
  })

  it('D5 deleting a word in the middle removes its characters and leaves the caret where the word began', async () => {
    const { input } = setup()

    await fill(input, '123456789', 8)
    await userEvent.keyboard(isMac ? '{Alt>}{Backspace}{/Alt}' : '{Control>}{Backspace}{/Control}')

    expect(input.value).toBe('+48 456 789')
    expect(caret(input)).toEqual([4, 4])
  })

  it('E4 emptying the field leaves an empty value', async () => {
    const { input } = setup()

    await fill(input, '1')
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('')
  })
})

describe('clipboard', () => {
  const copy = async (source: HTMLInputElement, text: string) => {
    source.value = text
    source.focus()
    source.select()
    await userEvent.copy()
  }

  it('R3 pastes a formatted number, an unformatted one and one with noise as the same value', async () => {
    for (const text of ['+48 123 456 789', '48123456789', 'tel: 123-456-789']) {
      const { input, other } = setup()

      await copy(other, text)
      input.focus()
      await userEvent.paste()

      expect(input.value).toBe('+48 123 456 789')
      document.body.replaceChildren()
    }
  })

  it('E1 pastes into the middle only what fits before the tail', async () => {
    const { input, other } = setup()

    await copy(other, '999')
    await fill(input, '1234567', 4)
    await userEvent.paste()

    expect(input.value).toBe('+48 991 234 567')
    expect(caret(input)).toEqual([6, 6])
  })

  it('E4 cut removes the selected characters and copies the formatted text', async () => {
    const { input, other } = setup()

    await fill(input, '123456789', 4, 11)
    await userEvent.cut()

    expect(input.value).toBe('+48 789')

    other.focus()
    await userEvent.paste()

    expect(other.value).toBe('123 456')
  })
})

describe('history', () => {
  const undo = () => userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
  const redo = () => userEvent.keyboard('{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}')

  it('H2 undo and redo restore the value and the caret and send an input event', async () => {
    const { input, events, changes } = setup()

    await fill(input, '1234')
    events.length = 0
    changes.length = 0
    await undo()

    expect(input.value).toBe('+48 123')
    expect(caret(input)).toEqual([7, 7])
    expect(events).toEqual(['input:historyUndo'])

    await undo()

    expect(caret(input)).toEqual([6, 6])

    await redo()

    expect(input.value).toBe('+48 123')
    expect(caret(input)).toEqual([7, 7])
    expect(changes.map(state => state.raw)).toEqual(['123', '12', '123'])
  })

  it('D11 reads the selection of a focused field into the state', async () => {
    const { input, mask } = setup()

    await fill(input, '123456', 5, 9)

    expect(mask.state.selection).toMatchObject({ start: 5, end: 9 })
  })

  it('H2 undo restores the selection the edit replaced', async () => {
    const { input } = setup('00')

    await fill(input, '12', 0, 1)
    await userEvent.keyboard('9')

    expect(input.value).toBe('92')

    await undo()

    expect(input.value).toBe('12')
    expect(caret(input)).toEqual([0, 1])
  })

  it('D10 serves a historyUndo beforeinput and Ctrl+Y from its own history', async () => {
    const { input } = setup()

    await fill(input, '12')

    const event = new InputEvent('beforeinput', {
      inputType: 'historyUndo',
      cancelable: true,
      bubbles: true
    })

    input.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(input.value).toBe('+48 1')

    const key = new KeyboardEvent('keydown', {
      key: 'y',
      code: 'KeyY',
      ctrlKey: true,
      cancelable: true
    })

    input.dispatchEvent(key)

    expect(key.defaultPrevented).toBe(!isMac)
    expect(input.value).toBe(isMac ? '+48 1' : '+48 12')
  })

  it('D10 matches the undo key by its position when the layout has no Latin letter on it', async () => {
    const { input } = setup()

    await fill(input, '12')
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'я',
        code: 'KeyZ',
        ctrlKey: true,
        cancelable: true
      })
    )

    expect(input.value).toBe('+48 1')
  })

  it('D10 leaves a shortcut another listener has already handled', async () => {
    const { input, form } = setup()

    await fill(input, '12')
    form.addEventListener('keydown', event => event.preventDefault(), { capture: true })
    await undo()

    expect(input.value).toBe('+48 12')
  })

  it('H3 setRaw, update and a write from outside clear the history', async () => {
    for (const write of ['setRaw', 'update', 'outside'] as const) {
      const { input, mask } = setup()

      await fill(input, '12')

      if (write === 'setRaw') {
        mask.setRaw('55')
      } else if (write === 'update') {
        mask.update('00-00')
      } else {
        input.value = '+48 55'
      }

      const expected = input.value

      await undo()

      expect(input.value).toBe(expected)
      document.body.replaceChildren()
    }
  })

  it('D10 leaves a read-only or disabled field alone on undo', async () => {
    for (const property of ['readOnly', 'disabled'] as const) {
      const { input } = setup()

      await fill(input, '12')
      input[property] = true

      if (property === 'readOnly') {
        await undo()
      }

      const event = new InputEvent('beforeinput', {
        inputType: 'historyUndo',
        cancelable: true,
        bubbles: true
      })

      input.dispatchEvent(event)

      expect(input.value).toBe('+48 12')
      expect(event.defaultPrevented).toBe(false)
      document.body.replaceChildren()
    }
  })

  it('H2 a new edit clears redo', async () => {
    const { input } = setup()

    await fill(input, '12')
    await undo()
    await userEvent.keyboard('9')
    await redo()

    expect(input.value).toBe('+48 19')
  })

  it('H3 setValue clears the history', async () => {
    const { input, mask } = setup()

    await fill(input, '12')
    mask.setValue('555')
    await undo()

    expect(input.value).toBe('+48 555')
  })

  it('H1 keeps the last 100 edits', async () => {
    const { input } = setup('0'.repeat(110))

    await fill(input, '1'.repeat(105))

    for (let step = 0; step < 105; step++) {
      await undo()
    }

    expect(input.value).toBe('11111')
  })

  it('D10 undo with an empty history sends nothing', async () => {
    const { input, events } = setup()

    input.focus()
    await undo()

    expect(events).toEqual([])
  })
})

describe('writes from outside', () => {
  it('D14 formats the initial value without an event', () => {
    const { input, events, changes } = setup(PHONE, { value: '123456789' })

    expect(input.value).toBe('+48 123 456 789')
    expect(events).toEqual([])
    expect(changes).toEqual([])
  })

  it('D11 reads a value written by script before the next edit', async () => {
    const { input, mask } = setup()

    input.value = '123'

    expect(mask.raw).toBe('123')
    expect(mask.formatted).toBe('+48 123')

    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('4')

    expect(input.value).toBe('+48 123 4')
  })

  it('D11 reads a value written by script when the next thing that happens is an edit', async () => {
    const { input } = setup()

    input.value = '123'
    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('4')

    expect(input.value).toBe('+48 123 4')
  })

  it('D11 reports an edit that follows a write from outside once, also when a listener reads the state first', async () => {
    const { input, mask, changes, form } = setup('0-00')

    form.addEventListener('input', () => mask.raw, { capture: true })
    input.value = '12'
    input.focus()
    input.setSelectionRange(2, 2)
    await userEvent.keyboard('3')

    expect(input.value).toBe('1-23')
    expect(changes.map(state => state.raw)).toEqual(['123'])
  })

  it('D11 sync formats a value written from outside and leaves its own value alone', () => {
    const { input, mask } = setup('0400')

    mask.setRaw('12')
    mask.sync()

    expect(input.value).toBe('142')
    expect(mask.raw).toBe('12')

    input.value = '9-9'
    mask.sync()

    expect(input.value).toBe('949')
  })

  it('D4 puts the caret of a whole-value read after the characters left of the element caret', () => {
    const { input, mask } = setup('00-00')
    const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

    mask.setRaw('1234')
    input.focus()
    write.call(input, '129-34')
    input.setSelectionRange(3, 3)
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))

    expect([input.value, caret(input)]).toEqual(['12-93', [4, 4]])
  })

  it('D3 does not use a cancelled beforeinput for the next input event', async () => {
    const { input, form, mask } = setup('0400')

    mask.setRaw('1')
    form.addEventListener('beforeinput', event => event.preventDefault(), { once: true })
    input.focus()
    await userEvent.keyboard('4')

    expect(input.value).toBe('1')

    autofill(input, '14')

    expect(input.value).toBe('1')
  })

  it('D12 formats the default value after a reset when the mask was attached before the field was in the form', async () => {
    const form = document.createElement('form')
    const input = document.createElement('input')

    input.setAttribute('value', '12')
    createMask(input, '0-00')
    form.append(input)
    document.body.append(form)
    await fill(input, '3')

    expect(input.value).toBe('1-23')

    input.setSelectionRange(1, 1)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('2-3')
    expect(caret(input)).toEqual([0, 0])

    form.reset()
    await vi.waitFor(() => expect(input.value).toBe('1-2'))
  })

  it('D4 reads a value that fills an empty field with no beforeinput as text, not as its own formatted value', () => {
    const { input, mask } = setup()

    autofill(input, '481234567')

    expect([input.value, mask.raw]).toEqual(['+48 481 234 567', '481234567'])
  })

  it('D11 keeps the characters of a value written from outside when the next edit follows', async () => {
    const { input, mask } = setup()

    input.value = '412'
    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('3')

    expect(mask.raw).toBe('4123')
    expect(input.value).toBe('+48 412 3')
    expect(caret(input)).toEqual([9, 9])
  })

  it('D3 closes an edit the browser did not carry out, so a later write from outside is seen', async () => {
    const { input, mask } = setup()

    await fill(input, '123')
    await userEvent.keyboard('{Enter}')
    await new Promise(resolve => {
      setTimeout(resolve, 10)
    })
    input.value = '555'

    expect(mask.raw).toBe('555')
  })

  it('D11 maps the caret of a value written from outside with one reader', async () => {
    const { input } = setup()

    input.value = '4812345678'
    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('+48 234 567 8')
  })

  it('D14 reads an unformatted default value as text, at start and after a reset', async () => {
    const { input, form, mask } = setup(PHONE, { value: '481234567' })

    expect(input.value).toBe('+48 481 234 567')

    mask.setValue('481234567')

    expect(mask.raw).toBe('481234567')

    mask.setRaw('1')
    form.reset()
    await vi.waitFor(() => expect(input.value).toBe('+48 481 234 567'))
  })

  it('D12 formats the default value after a reset of a form in a shadow tree and ignores another form', async () => {
    const host = document.createElement('div')
    const shadow = host.attachShadow({ mode: 'open' })
    const form = document.createElement('form')
    const input = document.createElement('input')
    const { form: other } = setup()

    input.setAttribute('value', '12')
    form.append(input)
    shadow.append(form)
    document.body.append(host)

    const mask = createMask(input, '0-00')

    mask.setRaw('9')
    other.reset()
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(input.value).toBe('9')

    form.reset()
    await vi.waitFor(() => expect(input.value).toBe('1-2'))
  })

  it('D11 sync between beforeinput and input leaves the edit in progress alone', async () => {
    const { input, mask } = setup('00-00')

    input.addEventListener('beforeinput', () => mask.sync())
    mask.setRaw('1234')
    input.focus()
    input.setSelectionRange(0, 0)
    await userEvent.keyboard('5')

    expect(input.value).toBe('12-34')
    expect(caret(input)).toEqual([0, 0])
  })

  it('D4 leaves the selection alone for an input event that changed nothing', async () => {
    const { input } = setup()

    await fill(input, '123456', 5, 9)
    input.dispatchEvent(new Event('input', { bubbles: true }))

    expect(caret(input)).toEqual([5, 9])
  })

  it('D11 removes the digit next to a written character the mask does not show, as next to a literal', async () => {
    const cases: Array<[string | InputMaskOptions, string, number, string, string, string, number]> = [
      ['00-00', '12x34', 3, '{Backspace}', '13-4', '134', 1],
      ['00-00', '12x34', 2, '{Delete}', '12-4', '124', 2],
      [{ mask: numberMask() }, '1 234', 2, '{Backspace}', '234', '234', 0]
    ]

    for (const [options, written, at, key, value, raw, after] of cases) {
      const { input, mask } = setup(options)

      input.focus()
      input.value = written
      input.setSelectionRange(at, at)
      await userEvent.keyboard(key)

      expect([written, key, input.value, mask.raw, input.selectionStart]).toEqual([written, key, value, raw, after])
      document.body.replaceChildren()
    }
  })

  it('D11 edits a written value after sync() as the masked text', async () => {
    const { input, mask } = setup('00-00')

    input.value = '12x34'
    mask.sync()

    expect(input.value).toBe('12-34')

    input.focus()
    input.setSelectionRange(5, 5)
    await userEvent.keyboard('{Backspace}')

    expect([input.value, mask.raw, input.selectionStart]).toEqual(['12-3', '123', 4])
  })

  it('D11 keeps the raw value when selected characters the mask does not show are deleted from a written value', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    input.value = '12xx34'
    input.setSelectionRange(2, 4)
    await userEvent.keyboard('{Backspace}')

    expect([input.value, mask.raw]).toEqual(['12-34', '1234'])
  })

  it('D11 removes the digit before a written literal with Backspace, as in the masked text', async () => {
    const { input, mask } = setup('00-00')

    input.focus()
    input.value = '12-34'
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('{Backspace}')

    expect([input.value, mask.raw]).toEqual(['13-4', '134'])
  })

  it('D11 takes a written space of another kind for the literal space the mask shows, and an invisible character for none', async () => {
    const { input, mask } = setup('+48 000 000 000')

    input.focus()
    input.value = '+48 412\u{A0}345 678'
    input.setSelectionRange(7, 7)
    await userEvent.keyboard('{Delete}')

    expect([input.value, mask.raw]).toEqual(['+48 412 456 78', '41245678'])
    expect(caret(input)).toEqual([7, 7])

    const after = setup('+48 000 000 000')

    after.input.focus()
    after.input.value = '+48 412\u{A0}345 678'
    after.input.setSelectionRange(8, 8)
    await userEvent.keyboard('{Delete}')

    expect([after.input.value, after.mask.raw, ...caret(after.input)]).toEqual(['+48 412 456 78', '41245678', 8, 8])

    const invisible = setup('00 00')

    invisible.input.focus()
    invisible.input.value = '12 \u{FEFF}34'
    invisible.input.setSelectionRange(2, 2)
    await userEvent.keyboard('{Delete}')

    expect([invisible.input.value, invisible.mask.raw]).toEqual(['12 4', '124'])
  })

  const copies: Array<[string, string | InputMaskOptions, string]> = [
    ['a pattern with a prefix', PHONE, '412345678'],
    ['a pattern with literal runs', '(000) 000-0000', '1234567890'],
    ['a repeated literal', '00--00', '1234'],
    ['a placeholder', { mask: '00-00', maskPlaceholder: '_' }, '1'],
    ['a digit literal', '04-00', '423'],
    ['a placeholder guide', { mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' }, '1203'],
    ['a list', { mask: listMask(['000-000', '000-000-000']) }, '123456789'],
    ['a fr-FR amount', { mask: numberMask({ locale: 'fr-FR', currency: 'EUR' }) }, '1234.5'],
    ['a pl-PL number', { mask: numberMask({ locale: 'pl-PL', maximumFractionDigits: 2 }) }, '-12345.67'],
    ['a number with a prefix and a suffix', { mask: numberMask({ prefix: 'USD ', suffix: ' kg' }) }, '-12']
  ]

  it.each(copies)('D11 edits a written copy of the masked text the way it edits the masked text, caret included: %s', async (_name, options, raw) => {
    const play = async (written: string | undefined, at: number, key: string, spaces = false) => {
      const { input, mask } = setup(options)

      input.focus()
      mask.setRaw(raw)

      if (written !== undefined) {
        mask.setRaw('')
        input.value = written
      }

      input.setSelectionRange(at, at)
      await userEvent.keyboard(key)

      const result = [spaces ? input.value.replaceAll(/\p{Zs}/gu, ' ') : input.value, mask.raw, ...caret(input)]

      document.body.replaceChildren()

      return result
    }

    const { input, mask } = setup(options)

    mask.setRaw(raw)

    const shown = input.value

    document.body.replaceChildren()

    for (const text of new Set([shown, shown.replaceAll(/\p{Zs}/gu, ' ')])) {
      for (let at = 0; at <= text.length; at++) {
        for (const key of ['{Backspace}', '{Delete}', '7']) {
          const spaces = text !== shown
          const masked = await play(undefined, at, key, spaces)

          expect([text, at, key, ...await play(text, at, key, spaces)]).toEqual([text, at, key, ...masked])
        }
      }
    }
  })

  it('D11 maps a selection on a written copy of the masked text unchanged and on other written text after the raw characters before it', async () => {
    const { input, other, mask } = setup('04-00')

    other.value = '4-5'
    other.focus()
    other.select()
    await userEvent.copy()
    input.focus()
    input.value = '44-23'
    input.setSelectionRange(1, 4)
    await userEvent.paste()

    expect([input.value, mask.raw]).toEqual(['44-53', '453'])

    const euro = setup({ mask: numberMask({ locale: 'fr-FR', currency: 'EUR' }) })

    euro.input.focus()
    euro.input.value = '12,31\u{A0}€ '
    euro.input.setSelectionRange(7, 8)
    await userEvent.keyboard('-')

    expect([euro.input.value, euro.mask.raw]).toEqual(['-12,31\u{A0}€', '-12.31'])
  })

  it('D11 does not read written literals as data after a deletion', async () => {
    const { input, mask } = setup()

    input.focus()
    input.value = '+4'
    input.setSelectionRange(0, 0)
    await userEvent.keyboard('{Delete}')

    expect([input.value, mask.raw]).toEqual(['', ''])
  })

  it('D11 keeps a value written from outside when the character typed after it is rejected', async () => {
    const { input, mask } = setup()

    input.value = '412'
    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('x')

    expect(mask.raw).toBe('412')
    expect(input.value).toBe('+48 412')
  })

  it('D11 edits a value written from outside at the caret the user had in it', async () => {
    const { input } = setup()

    input.value = '412'
    input.focus()
    input.setSelectionRange(1, 1)
    await userEvent.keyboard('9')

    expect(input.value).toBe('+48 491 2')
    expect(caret(input)).toEqual([6, 6])
  })

  it('D11 masks a digit typed after a written placeholder guide that reads as empty', async () => {
    const { input, mask } = setup({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

    input.focus()
    input.value = 'dd/mm/yyyy'
    input.setSelectionRange(10, 10)
    await userEvent.keyboard('1')

    expect([input.value, mask.raw]).toEqual(['1d/mm/yyyy', '1'])
  })

  it('D11 attributes a paste into a written placeholder guide', async () => {
    const { input, other, mask } = setup({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

    other.value = '31/12/2026'
    other.focus()
    other.select()
    await userEvent.copy()
    input.focus()
    input.value = 'dd/mm/yyyy'
    input.setSelectionRange(9, 9)
    await userEvent.paste()

    expect([input.value, mask.raw]).toEqual(['31/12/2026', '31122026'])
  })

  it('D11 refuses a letter typed over a written placeholder guide', async () => {
    const { input, mask } = setup({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

    input.focus()
    input.value = 'dd/mm/yyyy'
    input.setSelectionRange(0, 10)
    await userEvent.keyboard('x')

    expect([input.value, mask.raw]).toEqual(['', ''])
  })

  it('D11 reads a digit typed into written literals as data, not as the literal it matches', async () => {
    const { input, mask } = setup()

    input.focus()
    input.value = '+48'
    input.setSelectionRange(1, 1)
    await userEvent.keyboard('8')

    expect([input.value, mask.raw]).toEqual(['+48 8', '8'])
  })

  it('D11 deletes written literals without reading the rest as data', async () => {
    const { input, mask } = setup()

    input.focus()
    input.value = '+48'
    input.setSelectionRange(0, 0)
    await userEvent.keyboard('{Delete}')

    expect([input.value, mask.raw]).toEqual(['', ''])
  })

  it('D11 reads a digit typed after written literals together with them', async () => {
    const { input, mask } = setup()

    input.focus()
    input.value = '+'
    input.setSelectionRange(1, 1)
    await userEvent.keyboard('4')

    expect([input.value, mask.raw]).toEqual(['+4', ''])

    input.value = '+48 '
    await userEvent.keyboard('5')

    expect([input.value, mask.raw]).toEqual(['+48 5', '5'])
  })

  it('D4 formats a value that arrives with an input event and no beforeinput', () => {
    const { input, changes } = setup()

    autofill(input, '123456789')

    expect(input.value).toBe('+48 123 456 789')
    expect(changes.map(state => state.raw)).toEqual(['123456789'])
  })

  it('D3 leaves the selection of a field that has no focus alone', () => {
    const { input, other, mask } = setup()
    const setSelectionRange = vi.spyOn(input, 'setSelectionRange')

    other.focus()
    mask.setRaw('123')

    expect(input.value).toBe('+48 123')
    expect(setSelectionRange).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(other)
  })

  it('D9 setValue, setRaw and update report nothing', () => {
    const { input, mask, changes, events } = setup()

    mask.setValue('+48 111 222 333')
    expect(input.value).toBe('+48 111 222 333')
    mask.setRaw('48')
    expect(input.value).toBe('+48 48')
    mask.update('00-00')
    expect(input.value).toBe('48')
    expect(changes).toEqual([])
    expect(events).toEqual([])
  })

  it('D12 formats the default value after a form reset, also when nothing was typed', async () => {
    const { input, form } = setup(PHONE, { value: '123456789' })

    form.reset()
    await vi.waitFor(() => expect(input.value).toBe('+48 123 456 789'))
    await fill(input, '')
    await userEvent.keyboard('{Backspace}')
    form.reset()
    await vi.waitFor(() => expect(input.value).toBe('+48 123 456 789'))
  })

  it('D12 leaves the value alone when the reset is cancelled', async () => {
    const { input, form } = setup(PHONE, { value: '123456789' })

    form.addEventListener('reset', event => event.preventDefault())
    input.value = '999'
    form.dispatchEvent(new Event('reset', { bubbles: true, cancelable: true }))
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(input.value).toBe('999')
  })

  it('D7 corrects a user edit past a value tracker on the element and writes silently through it', async () => {
    const { input, mask } = setup()
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
    let tracked = input.value

    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => descriptor.get!.call(input),
      set(value: string) {
        tracked = value
        descriptor.set!.call(input, value)
      }
    })

    await fill(input, '1')

    expect(input.value).toBe('+48 1')
    expect(tracked).toBe('')

    mask.setRaw('22')

    expect(tracked).toBe('+48 22')
  })
})

describe('change event', () => {
  it('D13 sends one change event on blur after an edit', async () => {
    const { input, other, events } = setup()

    await fill(input, '123')
    other.focus()

    expect(events.filter(type => type === 'change')).toEqual(['change'])
  })

  it('D13 sends one change event on blur after an undo alone', async () => {
    const { input, other, events } = setup()

    await fill(input, '123')
    other.focus()
    events.length = 0
    input.focus()
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    other.focus()

    expect(events).toEqual(['input:historyUndo', 'change'])
  })

  it('D13 sends no change event on blur after setRaw alone', () => {
    const { input, other, events, mask } = setup()

    input.focus()
    mask.setRaw('123')
    other.focus()

    expect(events).toEqual([])
  })

  it('D13 sends no change event when the edits end at the value the field had on focus', async () => {
    const { input, other, events } = setup()

    await fill(input, '1')
    await userEvent.keyboard('{Backspace}')
    other.focus()

    expect(events.filter(type => type === 'change')).toEqual([])
  })
})

describe('lifecycle', () => {
  it('D1 throws for an input type without a selection API', () => {
    const input = document.createElement('input')

    input.type = 'email'

    expect(() => createMask(input, PHONE)).toThrow(TypeError)
    expect(() => createMask(document.createElement('textarea') as never, PHONE)).toThrow(TypeError)
  })

  it('D1 accepts text, tel, search, url and password inputs', () => {
    for (const type of ['text', 'tel', 'search', 'url', 'password']) {
      const input = document.createElement('input')

      input.type = type
      input.value = '12'
      createMask(input, '0-0')

      expect(input.value).toBe('1-2')
    }
  })

  it('D2 update follows complete when the new mask leaves the text as it is', () => {
    const input = document.createElement('input')

    input.value = '123'
    document.body.append(input)

    const mask = createMask(input, '000')

    expect(mask.complete).toBe(true)

    mask.update('0000')

    expect([input.value, mask.complete]).toEqual(['123', false])

    mask.update('000')

    expect(mask.complete).toBe(true)
  })

  it('D2 update keeps the options it does not name', async () => {
    const input = document.createElement('input')
    const seen: string[] = []

    document.body.append(input)

    const mask = createMask(input, {
      mask: 'A0',
      tokens: { A: /[a-c]/ },
      onValueChange: state => seen.push(state.raw),
      onReject: text => seen.push(`rejected ${text}`)
    })

    mask.update('A-0')
    await fill(input, 'bx1')

    expect(input.value).toBe('b-1')
    expect(seen).toEqual(['b', 'rejected x', 'b1'])

    mask.update({ onReject: undefined } as never)
    await userEvent.keyboard('9')

    expect(seen).toEqual(['b', 'rejected x', 'b1'])
  })

  it('D9 setValue and setRaw with the value the field already has keep the caret and the history', async () => {
    const { input, mask } = setup()

    await fill(input, '123456', 5)
    mask.setValue(mask.formatted)
    mask.setRaw(mask.raw)
    mask.update(PHONE)

    expect(caret(input)).toEqual([5, 5])

    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

    expect(input.value).toBe('+48 123 45')
  })

  it('D9 setValue and setRaw read null as an empty value', () => {
    const { input, mask } = setup(PHONE, { value: '123' })

    mask.setValue(null as never)

    expect(input.value).toBe('')

    mask.setRaw(123 as never)

    expect(input.value).toBe('+48 123')
  })

  it('D2 returns the same instance for the same element and reports each edit once', async () => {
    const { input, mask, changes } = setup()
    const again = createMask(input, { mask: PHONE, onValueChange: state => changes.push(state) })

    await fill(input, '1')

    expect(again).toBe(mask)
    expect(changes).toHaveLength(1)
  })

  it('D2 a second createMask updates the instance', () => {
    const { input, mask } = setup()

    mask.setRaw('1234')
    createMask(input, '00-00')

    expect(input.value).toBe('12-34')
  })

  it('D2 destroy removes every listener it added and a second destroy leaves a newer instance alone', () => {
    const input = document.createElement('input')
    const added: string[] = []
    const removed: string[] = []

    document.body.append(input)

    for (const target of [input, document]) {
      vi.spyOn(target, 'addEventListener').mockImplementation(type => {
        added.push(type)
      })
      vi.spyOn(target, 'removeEventListener').mockImplementation(type => {
        removed.push(type)
      })
    }

    const first = createMask(input, PHONE)

    first.destroy()

    expect(added.length).toBeGreaterThan(0)
    expect(removed).toEqual(added)

    const second = createMask(input, PHONE)

    first.destroy()

    expect(createMask(input, PHONE)).toBe(second)
    vi.restoreAllMocks()
  })

  it('D2 destroy removes the behavior and keeps the value', async () => {
    const { input, mask } = setup()

    await fill(input, '12')
    mask.destroy()
    await userEvent.keyboard('x')

    expect(input.value).toBe('+48 12x')
  })

  it('S2 leaves an untouched required field empty', () => {
    const { input } = setup(PHONE, { required: '' })

    expect(input.validity.valueMissing).toBe(true)
  })
})
