import {
 afterEach, describe, expect, it
} from 'vitest'
import { userEvent } from 'vitest/browser'
import { createMask } from '../../src/index.ts'

const setup = (attributes: Record<string, string> = {}) => {
  const form = document.createElement('form')
  const input = document.createElement('input')
  const other = document.createElement('input')

  for (const [name, value] of Object.entries(attributes)) {
    input.setAttribute(name, value)
  }

  form.append(input, other)
  document.body.append(form)

  return {
    form,
    input,
    other,
    mask: createMask(input, { mask: '00/00/0000', maskPlaceholder: '_' })
  }
}

const caret = (input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]

const fill = async (input: HTMLInputElement, text: string, start?: number, end = start) => {
  input.focus()
  await userEvent.keyboard(text)

  if (start !== undefined) {
    input.setSelectionRange(start, end ?? start)
  }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('placeholder', () => {
  it('G3 leaves an untouched field empty and shows the guide from the first character', async () => {
    const { input } = setup({ required: '' })

    input.focus()

    expect(input.value).toBe('')
    expect(input.validity.valueMissing).toBe(true)

    await userEvent.keyboard('1')

    expect(input.value).toBe('1_/__/____')
    expect(caret(input)).toEqual([1, 1])

    await userEvent.keyboard('23')

    expect(input.value).toBe('12/3_/____')
    expect(caret(input)).toEqual([4, 4])
  })

  it('G3 removes the guide with the last character', async () => {
    const { input } = setup()

    await fill(input, '1')
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('')
  })

  it('G6 Delete at the end of the filled part changes nothing', async () => {
    const { input } = setup()

    await fill(input, '123')
    await userEvent.keyboard('{Delete}')

    expect(input.value).toBe('12/3_/____')
    expect(caret(input)).toEqual([4, 4])
  })

  it('G4 a character typed with the caret inside the guide lands at the end of the filled part', async () => {
    const { input, mask } = setup()

    await fill(input, '123', 8)
    await userEvent.keyboard('4')

    expect(input.value).toBe('12/34/____')
    expect(mask.raw).toBe('1234')
    expect(caret(input)).toEqual([5, 5])
  })

  it('G4 Backspace with the caret inside the guide removes the last character', async () => {
    const { input } = setup()

    await fill(input, '123', 8)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('12/__/____')
    expect(caret(input)).toEqual([3, 3])
  })

  it('G6 a selection that runs into the guide is replaced by the typed character', async () => {
    const { input } = setup()

    await fill(input, '1234', 1, 10)
    await userEvent.keyboard('9')

    expect(input.value).toBe('19/__/____')
    expect(caret(input)).toEqual([2, 2])
  })

  it('G6 a rejected character typed over a selection that runs into the guide changes nothing', async () => {
    const { input } = setup()

    await fill(input, '1234', 1, 10)
    await userEvent.keyboard('x')

    expect(input.value).toBe('12/34/____')
    expect(caret(input)).toEqual([1, 6])
  })

  it('G6 cut of a selection that runs into the guide removes only the filled characters', async () => {
    const { input } = setup()

    await fill(input, '1234', 1, 8)
    await userEvent.cut()

    expect(input.value).toBe('1_/__/____')
    expect(caret(input)).toEqual([1, 1])
  })

  it('G6 Backspace on a selection that holds only the guide removes nothing', async () => {
    const { input } = setup()

    await fill(input, '123', 6, 9)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('12/3_/____')
    expect(caret(input)).toEqual([4, 4])
  })

  it('G6 pasting over everything reads the pasted text, not what the guide leaves behind', async () => {
    const { input, other } = setup()

    other.value = '31/12'
    other.focus()
    other.select()
    await userEvent.copy()
    await fill(input, '12', 0, 10)
    await userEvent.paste()

    expect(input.value).toBe('31/12/____')
    expect(caret(input)).toEqual([5, 5])
  })

  it('G6 select all and Backspace empties the field', async () => {
    const { input } = setup()

    await fill(input, '1234', 0, 10)
    await userEvent.keyboard('{Backspace}')

    expect(input.value).toBe('')
  })

  it('G5 a character the slot does not accept leaves the guide and the caret alone', async () => {
    const { input } = setup()

    await fill(input, '12')
    await userEvent.keyboard('x')

    expect(input.value).toBe('12/__/____')
    expect(caret(input)).toEqual([2, 2])
  })

  it('G5 undo restores the value with its guide', async () => {
    const { input } = setup()

    await fill(input, '123')
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

    expect(input.value).toBe('12/__/____')
    expect(caret(input)).toEqual([2, 2])
  })

  it('G5 reads a default value that holds the guide and formats it after a reset', async () => {
    const { input, form, mask } = setup({ value: '12/3_/____' })

    expect(mask.raw).toBe('123')

    await fill(input, '4')
    form.reset()
    await expect.poll(() => input.value).toBe('12/3_/____')
  })

  it('G1 update switches the guide on and off', () => {
    const { input, mask } = setup()

    mask.setRaw('12')
    mask.update({ maskPlaceholder: undefined } as never)

    expect(input.value).toBe('12')

    mask.update('00-00')

    expect(input.value).toBe('12')

    mask.update({ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' })

    expect(input.value).toBe('12/mm/yyyy')

    mask.update('00.00.0000')

    expect(input.value).toBe('12.mm.yyyy')
  })
})
