import {
 afterEach, describe, expect, it
} from 'vitest'
import { userEvent } from 'vitest/browser'
import {
 createMask, initInputMasks, listMask, regexpMask
} from '../../src/index.ts'
import type { InputMaskOptions, MaskState } from '../../src/index.ts'

const TAX = listMask(['000.000.000-00', '00.000.000/0000-00'])
const PIN = regexpMask({ accept: /\d{0,4}/, complete: /\d{4}/ })

const setup = (options: string | InputMaskOptions) => {
  const input = document.createElement('input')
  const other = document.createElement('input')
  const changes: MaskState[] = []

  document.body.append(input, other)

  const config = typeof options === 'string' ? { mask: options } : options
  const mask = createMask(input, { ...config, onValueChange: state => changes.push(state) })

  return {
 input, other, changes, mask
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

const paste = (input: HTMLInputElement, text: string) => {
  input.focus()

  const { value } = input
  const start = input.selectionStart ?? value.length
  const end = input.selectionEnd ?? start

  input.dispatchEvent(
    new InputEvent('beforeinput', {
 inputType: 'insertFromPaste', data: text, bubbles: true, cancelable: true
})
  )
  input.value = value.slice(0, start) + text + value.slice(end)
  input.setSelectionRange(start + text.length, start + text.length)
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: text, bubbles: true }))
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('list in a field', () => {
  it('L2 L4 switches to the longer pattern while typing and back on Backspace', async () => {
    const { input, mask } = setup({ mask: TAX })

    await type(input, '12345678901')
    expect([input.value, mask.complete]).toEqual(['123.456.789-01', true])

    await type(input, '2')
    expect([input.value, mask.complete]).toEqual(['12.345.678/9012', false])

    await type(input, '{Backspace}')
    expect([input.value, mask.complete]).toEqual(['123.456.789-01', true])
  })

  it('L6 keeps the caret right after a digit typed into the middle that switches the pattern', async () => {
    const { input } = setup({ mask: TAX })

    await type(input, '12345678901')
    await type(input, '9', 2)

    expect([input.value, caret(input)]).toEqual(['12.934.567/8901', [4, 4]])
  })

  it('L3 pastes a formatted value into the pattern it was formatted for', async () => {
    const { input } = setup({ mask: TAX })

    paste(input, '11.222.333/0001-81')

    expect(input.value).toBe('11.222.333/0001-81')
  })

  it('K2 undo and redo restore raw across a pattern switch', async () => {
    const { input } = setup({ mask: TAX })

    await type(input, '123456789012')
    await undo()
    expect(input.value).toBe('123.456.789-01')

    await redo()
    expect(input.value).toBe('12.345.678/9012')
  })

  it('K7 L7 keeps the pattern shown before when D4 reads the whole field the edit left', async () => {
    const list = listMask(['1A0', 'B20'], { tokens: { A: /2/, B: /1/ } })
    const { input, mask } = setup({ mask: list })

    await type(input, '14')
    expect(input.value).toBe('124')

    input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertReplacementText', bubbles: true, cancelable: true }))
    input.value = '123'
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText', bubbles: true }))

    expect([input.value, mask.raw]).toEqual(['123', '13'])
  })

  it('K2 undo restores raw as stored, also when its text would read another way', async () => {
    const { input, mask } = setup({ mask: listMask(['040', '0000']) })

    await type(input, '1425')
    await undo()

    expect([input.value, mask.raw]).toEqual(['142', '142'])
  })

  it('K7 places the caret through the winning reading when the field was written from outside', async () => {
    const { input, mask } = setup({ mask: TAX })

    input.value = '11222333000181'

    expect(mask.formatted).toBe('11.222.333/0001-81')
    await type(input, '{Backspace}', 2)
    expect(mask.raw).toBe('1222333000181')
  })
})

describe('a bare kind', () => {
  it('K6 createMask and update take a kind where they take a pattern string', async () => {
    const input = document.createElement('input')

    document.body.append(input)

    const mask = createMask(input, '000.000.000-00')

    mask.update(TAX)
    await type(input, '123456789012')
    expect(input.value).toBe('12.345.678/9012')

    const other = document.createElement('input')

    document.body.append(other)
    createMask(other, PIN)
    await type(other, '12a3')
    expect(other.value).toBe('123')
  })
})

describe('regular expression in a field', () => {
  it('X2 X3 keeps what accept takes and reports complete', async () => {
    const { input, mask, changes } = setup({ mask: PIN })

    await type(input, '1a2b34')

    expect([input.value, mask.complete]).toEqual(['1234', true])
    expect(changes.map(state => state.raw)).toEqual(['1', '12', '123', '1234'])
  })

  it('X4 lets Backspace empty the field', async () => {
    const letters = regexpMask({ accept: /\p{L}+/u, complete: /\p{L}{2,}/u })
    const { input, mask } = setup({ mask: letters })

    await type(input, 'ab{Backspace}{Backspace}')

    expect([input.value, mask.complete]).toEqual(['', false])
  })
})

describe('options and history', () => {
  it('K3 clears the history when update changes the mask, also when the text stays', async () => {
    const { input, mask } = setup('0000')

    await type(input, '12{Backspace}')
    mask.update({ mask: PIN })
    await undo()

    expect(input.value).toBe('1')
  })

  it('K3 clears the history when update changes only the placeholder or the tokens', async () => {
    for (const [typed, change] of [['1{Backspace}', { maskPlaceholder: '_' }], ['12{Backspace}', { tokens: { X: /x/ } }]] as const) {
      const { input, mask } = setup('0000')

      await type(input, typed)

      const before = mask.raw

      mask.update({ mask: '0000', ...change })
      await undo()

      expect(mask.raw).toBe(before)
      document.body.replaceChildren()
    }
  })

  it('K3 keeps the history when a scan finds the same attributes again', async () => {
    const input = document.createElement('input')

    input.dataset.coreuiInputMask = '0000'
    document.body.append(input)
    initInputMasks(document.body)
    await type(input, '12')
    initInputMasks(document.body)
    await undo()

    expect(input.value).toBe('1')
  })

  it('K4 refuses tokens or a placeholder beside a kind and drops the ones left from a pattern', () => {
    const { input, mask } = setup({ mask: '00-00', maskPlaceholder: '_' })

    expect(() => mask.update({ mask: TAX, tokens: {} })).toThrow(TypeError)
    expect(() => createMask(input, { mask: TAX, maskPlaceholder: '_' })).toThrow(TypeError)

    mask.update({ mask: TAX })
    expect(mask.formatted).toBe('')

    mask.update({ mask: TAX, tokens: undefined, maskPlaceholder: undefined })
    mask.setRaw('12')
    expect(input.value).toBe('12')
  })
})
