import {
 afterEach, describe, expect, it
} from 'vitest'
import { cdp, server, userEvent } from 'vitest/browser'
import { createMask, numberMask } from '../../src/index.ts'
import type { InputMaskOptions, MaskState } from '../../src/index.ts'

type Session = { send(method: string, params?: Record<string, unknown>): Promise<unknown> }

const USD = numberMask({ currency: 'USD' })
const TWO = numberMask({ maximumFractionDigits: 2 })

const setup = (options: InputMaskOptions) => {
  const input = document.createElement('input')
  const changes: MaskState[] = []
  const rejected: string[] = []

  document.body.append(input)

  const mask = createMask(input, {
    ...options,
    onValueChange: state => changes.push(state),
    onReject: text => rejected.push(text)
  })

  return {
    input,
    changes,
    rejected,
    mask
  }
}

const caret = (input: HTMLInputElement) => [input.selectionStart, input.selectionEnd]
const undo = () => userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')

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

  input.dispatchEvent(new InputEvent('beforeinput', {
    inputType: 'insertFromPaste',
    data: text,
    bubbles: true,
    cancelable: true
  }))
  input.value = value.slice(0, start) + text + value.slice(end)
  input.setSelectionRange(start + text.length, start + text.length)
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: text, bubbles: true }))
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('number in a field', () => {
  it('M6 M13 regroups while typing and keeps the caret after the typed digit', async () => {
    const { input, mask, changes } = setup({ mask: USD })

    await type(input, '1234567')
    expect([input.value, mask.raw, caret(input)]).toEqual(['$1,234,567', '1234567', [10, 10]])

    await type(input, '9', 2)
    expect([input.value, caret(input)]).toEqual(['$19,234,567', [3, 3]])
    expect(changes.at(-1)?.raw).toBe('19234567')
  })

  it('M14 takes a typed comma as the decimal in en-US', async () => {
    const { input, mask } = setup({ mask: TWO })

    await type(input, '12,5')
    expect([input.value, mask.raw]).toEqual(['12.5', '12.5'])
  })

  it('M18 D5 Backspace right after a group separator removes the digit before it', async () => {
    const { input, mask } = setup({ mask: TWO })

    await type(input, '12345')
    await type(input, '{Backspace}', 3)
    expect([input.value, mask.raw, caret(input)]).toEqual(['1,345', '1345', [1, 1]])
  })

  it('M18 D5 Delete right before a group separator removes the digit after it', async () => {
    const { input } = setup({ mask: TWO })

    await type(input, '12345')
    await type(input, '{Delete}', 2)
    expect([input.value, caret(input)]).toEqual(['1,245', [3, 3]])
  })

  it('M17 reads a pasted amount with foreign separators, and refuses a text it cannot read', () => {
    const { input, mask, rejected } = setup({ mask: TWO })

    paste(input, '1.234,56')
    expect([input.value, mask.raw]).toEqual(['1,234.56', '1234.56'])

    input.setSelectionRange(0, input.value.length)
    paste(input, '1e5')
    expect([input.value, mask.raw]).toEqual(['1,234.56', '1234.56'])
    expect(rejected).toEqual(['1e5'])
  })

  it('M16 D9a refuses a letter and tells onReject', async () => {
    const { input, rejected, changes } = setup({ mask: TWO })

    await type(input, '12a')
    expect(input.value).toBe('12')
    expect(rejected).toEqual(['a'])
    expect(changes).toHaveLength(2)
  })

  it('M15 toggles the sign from anywhere and keeps the caret between the same digits', async () => {
    const { input, mask } = setup({ mask: USD })

    await type(input, '12.34')
    await type(input, '-', 4)
    expect([input.value, mask.raw, caret(input)]).toEqual(['-$12.34', '-12.34', [5, 5]])
  })

  it('M20 undo restores the value before the last edit and its grouping', async () => {
    const { input, mask } = setup({ mask: TWO })

    await type(input, '12345')
    await undo()
    expect([input.value, mask.raw]).toEqual(['1,234', '1234'])
  })

  it('M3 pad writes nothing by itself; the page writes the padded raw value', async () => {
    const { input, mask } = setup({ mask: USD })

    await type(input, '5')
    input.blur()
    expect(input.value).toBe('$5')

    mask.setRaw(USD.pad(mask.raw))
    expect(input.value).toBe('$5.00')
  })

  it('D11 starts a new value with Backspace after a written value the mask cannot read', async () => {
    const { input, mask } = setup({ mask: TWO })

    input.focus()
    input.value = '12.3456'
    input.setSelectionRange(7, 7)
    await userEvent.keyboard('{Backspace}')
    expect([input.value, mask.raw]).toEqual(['', ''])
  })

  it('D11 attributes a digit typed after a written value the mask cannot read', async () => {
    const { input, mask } = setup({ mask: TWO })

    input.focus()
    input.value = '12.3456'
    input.setSelectionRange(7, 7)
    await userEvent.keyboard('7')
    expect([input.value, mask.raw]).toEqual(['7', '7'])
  })

  it('D11 M8 replaces a written negative value whole, sign included', async () => {
    const { input, mask } = setup({ mask: numberMask() })

    input.focus()
    input.value = '-1234'
    await type(input, '9', 0, 5)
    expect([input.value, mask.raw]).toEqual(['9', '9'])
  })

  it('D11 reads a written value whole and lets the next edit attribute against it', async () => {
    const { input, mask } = setup({ mask: TWO })

    input.focus()
    input.value = '1234'
    await type(input, '5', 4)
    expect([input.value, mask.raw]).toEqual(['12,345', '12345'])
  })

  it('D11 M18 removes only a written separator the mask does not show, and a digit with one it shows', async () => {
    const polish = numberMask({ locale: 'pl-PL', maximumFractionDigits: 2 })
    const cases: Array<[InputMaskOptions['mask'], string, number, string, string, string, number]> = [
      [numberMask(), '1 234', 2, '{Backspace}', '1,234', '1234', 1],
      [numberMask(), '1 234', 1, '{Delete}', '1,234', '1234', 1],
      [numberMask(), '1234 ', 5, '{Backspace}', '1,234', '1234', 5],
      [polish, '1\u{00A0}234,5', 1, '{Delete}', '1234,5', '1234.5', 1],
      [polish, '12 345,67', 2, '{Delete}', '1245,67', '1245.67', 2],
      [numberMask({ locale: 'fr-FR', currency: 'EUR' }), '12,31€ ', 7, '{Backspace}', '12,31\u{A0}€', '12.31', 5],
      [numberMask({ locale: 'de-CH', currency: 'CHF' }), ' CHF12.31', 0, '{Delete}', 'CHF\u{A0}12.31', '12.31', 4],
      [numberMask(), '1,234', 2, '{Backspace}', '234', '234', 0]
    ]

    for (const [option, written, at, key, value, raw, after] of cases) {
      const { input, mask } = setup({ mask: option })

      input.focus()
      input.value = written
      input.setSelectionRange(at, at)
      await userEvent.keyboard(key)
      expect([written, key, input.value, mask.raw, input.selectionStart]).toEqual([written, key, value, raw, after])
    }
  })
})

describe.runIf(server.browser === 'chromium')('number and composition in Chromium', () => {
  const session = () => cdp() as unknown as Session

  it('D6 a composition that ends with the text it began with over a selected group separator changes nothing', async () => {
    const { input, mask, changes } = setup({ mask: numberMask() })

    await type(input, '1234')
    input.setSelectionRange(1, 2)
    await session().send('Input.imeSetComposition', { text: ',', selectionStart: 1, selectionEnd: 1 })
    await session().send('Input.insertText', { text: ',' })

    expect([input.value, mask.raw]).toEqual(['1,234', '1234'])
    expect(changes).toHaveLength(4)
  })

  it('D6 D11 attributes a cancelled composition on a written value the mask cannot read against the empty value', async () => {
    const { input, mask } = setup({ mask: TWO })

    input.focus()
    input.value = '12.345'
    input.setSelectionRange(1, 2)
    await session().send('Input.imeSetComposition', { text: '2', selectionStart: 1, selectionEnd: 1 })
    await session().send('Input.insertText', { text: '2' })

    expect([input.value, mask.raw]).toEqual(['2', '2'])
  })

  it('D6 M13 reads a committed full-width digit as a digit', async () => {
    const { input, mask } = setup({ mask: TWO })

    await type(input, '123')
    await session().send('Input.imeSetComposition', { text: '４', selectionStart: 1, selectionEnd: 1 })
    await session().send('Input.insertText', { text: '４' })

    expect([input.value, mask.raw, caret(input)]).toEqual(['1,234', '1234', [5, 5]])
  })
})
