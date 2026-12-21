import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
 applyEdit, compileMask, createState, createStateFromRaw, format, numberMask, unformat
} from '../../src/index.ts'
import type { Edit, MaskKind, MaskState } from '../../src/index.ts'
import { createStateFromFormatted, rawIndex } from '../../src/state.ts'

const USD = numberMask({ currency: 'USD' })
const EN = numberMask({ maximumFractionDigits: 2 })

const shown = (state: MaskState) =>
  `${state.formatted.slice(0, state.selection.start)}|${state.formatted.slice(state.selection.start)}`

const selected = (state: MaskState) => {
  const { start, end } = state.selection

  return `${state.formatted.slice(0, start)}[${state.formatted.slice(start, end)}]${state.formatted.slice(end)}`
}

const run = (mask: MaskKind, steps: Array<Edit | string> | string, from = createState(mask)) => {
  let state = from

  for (const step of typeof steps === 'string' ? [steps] : steps) {
    if (typeof step === 'string') {
      for (const text of step) {
        state = applyEdit(mask, state, { type: 'insert', text })
      }
    } else {
      state = applyEdit(mask, state, step)
    }
  }

  return state
}

const select = (start: number, end = start): Edit => ({ type: 'select', start, end })
const paste = (text: string): Edit => ({ type: 'paste', text })
const back: Edit = { type: 'deleteBackward' }
const forward: Edit = { type: 'deleteForward' }

describe('number options', () => {
  it('M1 makes a read-only kind of type number, version 1, with pad', () => {
    expect([USD.type, USD.version, Object.isFrozen(USD), typeof USD.pad]).toEqual(['number', 1, true, 'function'])
    expect(compileMask(USD)).toBe(USD)
  })

  it('M1 uses en-US when the locale is omitted or not supported', () => {
    expect(format('1234.5', numberMask())).toBe('1,234.5')
    expect(format('1234.5', numberMask({ locale: 'zz-ZZ' }))).toBe('1,234.5')
    expect(format('1234.5', numberMask({ locale: 'de-DE' }))).toBe('1.234,5')
  })

  it('M1 takes the fraction limits of the currency, and none without one', () => {
    expect(run(USD, '1.239').raw).toBe('1.23')
    expect(run(numberMask({ currency: 'JPY' }), '1.5').raw).toBe('15')
    expect(run(numberMask({ currency: 'KWD' }), '1.2345').raw).toBe('1.234')
    expect(run(numberMask(), '1.123456789').raw).toBe('1.123456789')
  })

  it('M1 lowers a default minimum to an explicit maximum', () => {
    const whole = numberMask({ currency: 'USD', maximumFractionDigits: 0 })

    expect(whole.pad('5')).toBe('5')
    expect(run(whole, '5.').raw).toBe('5')
  })

  it('M2 refuses options that contradict each other or are out of range', () => {
    const bad = [
      { currency: 'USD', prefix: '$' },
      { currency: 'USD', suffix: ' kr' },
      { maximumFractionDigits: -1 },
      { maximumFractionDigits: 1.5 },
      { minimumFractionDigits: 3, maximumFractionDigits: 2 },
      { maximumIntegerDigits: 0 },
      { min: 0.5 },
      { max: '1e5' },
      { max: Number.MAX_SAFE_INTEGER + 1 },
      { min: '10', max: '9' },
      { decimalSeparator: '' },
      { decimalSeparator: '..' },
      { decimalSeparator: ' ' },
      { decimalSeparator: ',', groupSeparator: ',' },
      { locale: 'de-DE', groupSeparator: ',' },
      { prefix: '1 ' },
      { suffix: ' -' },
      { prefix: '٣' },
      { decimalSeparator: '\u{200E}' },
      { locale: 'zh-CN-u-nu-hanidec', decimalSeparator: '一' }
    ]

    for (const options of bad) {
      expect(() => numberMask(options), JSON.stringify(options)).toThrow(TypeError)
    }
  })

  it('M2 lets Intl refuse a currency it does not know, and ignores options it does not list', () => {
    expect(() => numberMask({ currency: 'XXXX' })).toThrow(RangeError)
    expect(format('1234', numberMask({ maxFractionDigits: 0 } as never))).toBe('1,234')
  })

  it('M2 takes a currency symbol that holds a separator', () => {
    const danish = numberMask({ locale: 'da-DK', currency: 'DKK' })
    const text = createStateFromRaw(danish, '1234.5').formatted

    expect(text).toBe('1.234,5\u{A0}kr.')
    expect(unformat(text, danish)).toBe('1234.5')
    expect(createState(danish, text).raw).toBe('1234.5')
  })

  it('M3 pads the fraction of a value with a digit, and leaves anything else', () => {
    expect([USD.pad('5'), USD.pad('5.'), USD.pad('5.1'), USD.pad('5.123'), USD.pad('-5')]).toEqual([
      '5.00', '5.00', '5.10', '5.123', '-5.00'
    ])
    expect([USD.pad(''), USD.pad('-'), USD.pad('1,5'), USD.pad('007')]).toEqual(['', '-', '1,5', '007.00'])
    expect(EN.pad('5')).toBe('5')
  })

  it('M3 pads nothing on its own: typing, format and the raw reader keep the digits as given', () => {
    expect(run(USD, '5').formatted).toBe('$5')
    expect(format('5', USD)).toBe('$5')
    expect(createStateFromRaw(USD, '5').formatted).toBe('$5')
  })
})

describe('number review cases', () => {
  it('M2 refuses a group separator longer than one character, a fraction limit past 100, and takes an empty affix beside a currency', () => {
    expect(() => numberMask({ groupSeparator: '::' })).toThrow(TypeError)
    expect(() => numberMask({ minimumFractionDigits: 101 })).toThrow(TypeError)
    expect(() => numberMask({ maximumFractionDigits: 101 })).toThrow(TypeError)
    expect(() => numberMask({ maximumIntegerDigits: 2 ** 53 })).toThrow(TypeError)
    expect(createStateFromRaw(numberMask({ currency: 'USD', prefix: '' }), '5').formatted).toBe('$5')
  })

  it('M4 M9 keeps leading zeros of a negative value and refuses a malformed raw value instead of repairing it', () => {
    expect(createStateFromRaw(EN, '-007.50').raw).toBe('-007.50')
    expect(createStateFromRaw(EN, '1.230').raw).toBe('1.23')
    expect(['1.2.0', '1.2.', '--1'].map(value => createStateFromRaw(numberMask(), value).raw)).toEqual(['', '', ''])
  })

  it('M5 treats -0 as 0 against a bound', () => {
    expect(createStateFromRaw(numberMask({ max: '-0' }), '0').complete).toBe(true)
  })

  it('M8 M20 keeps a given selection for a raw value, and maps raw index 0 of a negative value before the sign', () => {
    const state = createStateFromRaw(EN, '007.50', { start: 1, end: 3, direction: 'backward' })

    expect(state.selection).toEqual({ start: 1, end: 3, direction: 'backward' })
    expect(createState(USD, '-$1,234', 0).selection.start).toBe(0)
  })

  it('M10 reads only the four group spaces and only a decimal character as a foreign decimal', () => {
    expect(createState(numberMask({ locale: 'fr-FR' }), '1\t234').raw).toBe('')
    expect(createState(numberMask(), '1\n234.56').raw).toBe('')
    expect(createState(numberMask({ locale: 'ar-EG' }), '12\u{66C}5').raw).toBe('')
  })

  it('M11 reads a sign before the first digit wherever a skipped separator stands, and invents no integer digit', () => {
    const previous = createStateFromRaw(numberMask(), '7')

    expect(unformat(',-12', numberMask())).toBe('-12')
    expect(unformat('.5', numberMask())).toBe('')
    expect(createStateFromFormatted(numberMask(), '.5', 2, previous)).toBe(previous)
  })

  it('M15 replaces a selected separator with a minus like any character, so it changes no sign', () => {
    const plain = numberMask()
    const positive = applyEdit(plain, createStateFromRaw(plain, '1234'), select(1, 2))
    const negative = applyEdit(plain, createStateFromRaw(plain, '-1234'), select(2, 3))

    expect(applyEdit(plain, positive, { type: 'insert', text: '-' })).toBe(positive)
    expect(applyEdit(plain, negative, { type: 'insert', text: '-' })).toBe(negative)
  })

  it('M17 refuses a paste that carries no digit, decimal or sign', () => {
    const state = applyEdit(USD, createStateFromRaw(USD, '1234'), select(1, 2))
    const all = applyEdit(USD, state, select(0, 6))

    for (const text of ['$', ' ', '\u{200E}']) {
      expect(applyEdit(USD, state, paste(text)), JSON.stringify(text)).toBe(state)
      expect(applyEdit(USD, all, paste(text)), JSON.stringify(text)).toBe(all)
    }
  })

  it('M18 selects the 0 put back after the sign', () => {
    expect(selected(run(EN, ['-1.5', select(2), back]))).toBe('-[0].5')
  })

  it('M18 collapses a range of literals to the start of a two-unit separator', () => {
    const emoji = numberMask({ groupSeparator: '\u{1F7E2}' })
    const state = applyEdit(emoji, createStateFromRaw(emoji, '1234'), select(2, 3))

    expect(applyEdit(emoji, state, back).selection.start).toBe(1)
  })

  it('M21 M26 allows no negative value where the locale puts the sign after the number', () => {
    const frisian = numberMask({ locale: 'fy-NL', currency: 'EUR' })

    expect(run(frisian, '-12').raw).toBe('12')
    expect(createState(frisian, '€ 12-').raw).toBe('')
    expect(createStateFromRaw(frisian, '-12').raw).toBe('')
  })
})

describe('number gate cases', () => {
  it('M10 reads a full-width comma and point as the half-width ones', () => {
    const ja = numberMask({ locale: 'ja-JP' })

    expect(['１，２３４', '１，２３４，５６７', '１２．５'].map(text => createState(ja, text).raw)).toEqual(['1234', '1234567', '12.5'])
    expect(createState(numberMask({ locale: 'de-DE' }), '１，５').raw).toBe('1.5')
  })

  it('M10 keeps a full-width separator given as an option', () => {
    expect(createState(numberMask({ locale: 'ja-JP', groupSeparator: '，' }), '1，234').raw).toBe('1234')
    expect(createState(numberMask({ locale: 'de-DE', decimalSeparator: '．' }), '1．234').raw).toBe('1.234')
    expect(createState(numberMask({ decimalSeparator: '．', groupSeparator: '_' }), '1_234．56').raw).toBe('1234.56')
  })

  it('M10 reads one separator that cannot be a decimal as a group between valid groups', () => {
    expect(['1 234', '1’234', '1\u{A0}234', '1 23'].map(text => createState(numberMask(), text).raw)).toEqual(['1234', '1234', '1234', ''])
    expect(createState(numberMask({ locale: 'de-DE' }), '1’234').raw).toBe('1234')
  })

  it('M10 M15 takes the full-width minus as a sign and the en dash as nothing', () => {
    const mask = numberMask()

    expect([createState(mask, '－５').raw, createState(mask, '–5').raw]).toEqual(['-5', ''])
    expect(run(mask, '12－').formatted).toBe('-12')
    expect(() => numberMask({ prefix: '－' })).toThrow(TypeError)
  })

  it('M15 M18 puts the 0 back before a lone decimal when a minus replaces it', () => {
    const mask = numberMask()
    const state = run(mask, [{ type: 'select', start: 0, end: 5 }, { type: 'deleteBackward' }, '-'], createStateFromRaw(mask, '1234.56'))

    expect(selected(state)).toBe('-[0].56')
    expect(run(mask, '9', state).formatted).toBe('-9.56')

    const signed = run(mask, [{ type: 'select', start: 0, end: 2 }, '-'], createStateFromRaw(mask, '-0.56'))

    expect(selected(signed)).toBe('-[0].56')
  })

  it('M10 reads the locale group separator when groupSeparator turns grouping off', () => {
    expect(createState(numberMask({ groupSeparator: '' }), '1,234').raw).toBe('1234')
  })

  it('M2 throws the RangeError of Intl.NumberFormat for a locale it cannot parse', () => {
    expect(() => numberMask({ locale: 'en_US' })).toThrow(RangeError)
  })
})

describe('number value and text', () => {
  it('M4 keeps digits as typed, zeros included', () => {
    expect(run(EN, '007').raw).toBe('007')
    expect(run(EN, '12.00').raw).toBe('12.00')
    expect(run(EN, '007').formatted).toBe('007')
    expect(run(EN, '0007').formatted).toBe('0,007')
  })

  it('M4 keeps the limits: integer digits, fraction digits, no decimal in an integer field', () => {
    const small = numberMask({ maximumIntegerDigits: 3, maximumFractionDigits: 1 })

    expect(run(small, '12345').raw).toBe('123')
    expect(run(small, '1.234').raw).toBe('1.2')
    expect(run(numberMask({ maximumFractionDigits: 0 }), '1.2').raw).toBe('12')
  })

  it('M5 is complete for a whole number within the bounds, and never for a draft', () => {
    const bounded = numberMask({ min: '-10', max: 100, maximumFractionDigits: 2 })

    expect(['', '-', '12.', '5', '5.00', '-0', '100', '100.01', '-10', '-10.5', '007'].map(value =>
      createStateFromRaw(bounded, value).complete)).toEqual([
      false, false, false, true, true, true, true, false, true, false, true
    ])
  })

  it('M5 compares bounds as decimals, past the precision of a number', () => {
    const exact = numberMask({ max: '99999999999999.99' })

    expect(createStateFromRaw(exact, '99999999999999.99').complete).toBe(true)
    expect(createStateFromRaw(exact, '99999999999999.991').complete).toBe(false)
  })

  it('M6 renders the locale layout of the currency and the sign', () => {
    const cases: Array<[Record<string, string>, string, string]> = [
      [{ currency: 'USD' }, '-1234.5', '-$1,234.5'],
      [{ locale: 'nl-NL', currency: 'EUR' }, '-1234.5', '€\u{A0}-1.234,5'],
      [{ locale: 'pl-PL', currency: 'PLN' }, '-1234.5', '-1234,5\u{A0}zł'],
      [{ locale: 'pl-PL' }, '12345.5', '12\u{A0}345,5'],
      [{ locale: 'en-IN' }, '1234567', '12,34,567'],
      [{ locale: 'ar-EG' }, '-12.5', '\u{61C}-١٢٫٥'],
      [{ locale: 'fa-IR' }, '-5', '\u{200E}\u{2212}۵'],
      [{ locale: 'en-US-u-nu-fullwide' }, '12', '１２'],
      [{ locale: 'zh-CN-u-nu-hanidec' }, '1234', '一,二三四']
    ]

    for (const [options, value, text] of cases) {
      expect(createStateFromRaw(numberMask(options), value).formatted, JSON.stringify(options)).toBe(text)
    }
  })

  it('M6 keeps a draft: a trailing decimal, a lone sign with the currency layout, and empty', () => {
    expect(createStateFromRaw(USD, '12.').formatted).toBe('$12.')
    expect(createStateFromRaw(USD, '-').formatted).toBe('-$')
    expect(createStateFromRaw(numberMask({ locale: 'nl-NL', currency: 'EUR' }), '-').formatted).toBe('€\u{A0}-')
    expect(createStateFromRaw(USD, '').formatted).toBe('')
  })

  it('M6 renders any length exactly, past the precision of a number and of Intl fraction digits', () => {
    const long = '9'.repeat(310)
    const fraction = `1.${'3'.repeat(101)}`

    expect(createStateFromRaw(numberMask({ groupSeparator: '' }), long).formatted).toBe(long)
    expect(createStateFromRaw(numberMask(), fraction).formatted).toBe(fraction)
  })

  it('M6 puts a prefix right before the digits and a suffix right after the number, inside the sign', () => {
    const kg = numberMask({ prefix: '≈', suffix: ' kg' })

    expect(createStateFromRaw(kg, '-12.5').formatted).toBe('-≈12.5 kg')
    expect(createStateFromRaw(numberMask({ locale: 'ar-EG', prefix: 'X' }), '-12').formatted).toBe('\u{61C}-X١٢')
  })

  it('M6 replaces the separators, and an empty group separator turns grouping off', () => {
    expect(createStateFromRaw(numberMask({ decimalSeparator: ',', groupSeparator: ' ' }), '1234.5').formatted)
      .toBe('1 234,5')
    expect(createStateFromRaw(numberMask({ groupSeparator: '' }), '1234.5').formatted).toBe('1234.5')
  })

  it('M7 counts raw characters wholly left of an offset, a two-unit digit as one', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(offset => rawIndex(USD, '-1234', offset))).toEqual([0, 1, 1, 2, 2, 3, 4, 5])

    const bold = numberMask({ locale: 'en-US-u-nu-mathbold' })

    expect([0, 1, 2, 3].map(offset => rawIndex(bold, '12', offset))).toEqual([0, 0, 1, 1])
  })

  it('M8 puts the caret at the first digit when nothing but the sign stands before it', () => {
    expect(shown(createStateFromRaw(USD, '-', { start: 9, end: 9, direction: 'none' }))).toBe('-$|')
    expect(shown(run(USD, '-'))).toBe('-$|')
    expect(shown(run(USD, '-5'))).toBe('-$5|')
    expect(shown(run(numberMask({ locale: 'pl-PL', currency: 'PLN' }), '-'))).toBe('-|\u{A0}zł')
  })
})

describe('number readers', () => {
  it('M9 keeps a raw value as it is, drops zeros at the end of the fraction when needed, and empties anything else', () => {
    const yen = numberMask({ currency: 'JPY' })

    expect(createStateFromRaw(USD, '007.50').raw).toBe('007.50')
    expect(createStateFromRaw(yen, '5.00').raw).toBe('5')
    expect(createStateFromRaw(yen, '5.10').raw).toBe('')
    expect(['1,234', '1e5', ' 12', '.5', '+5'].map(value => createStateFromRaw(USD, value).raw)).toEqual(['', '', '', '', ''])
    expect(createStateFromRaw(numberMask({ min: 0 }), '-5').raw).toBe('')
  })

  it('M10 reads text with the local separators first', () => {
    const de = numberMask({ locale: 'de-DE', maximumFractionDigits: 3 })

    expect(['1,234', '1,234.56', '12.5', '12,5', '1.234,56'].map(text => createState(EN, text).raw)).toEqual([
      '1234', '1234.56', '12.5', '12.5', '1234.56'
    ])
    expect(['1.234', '1.234,5', '12,5', '1,234.56'].map(text => createState(de, text).raw)).toEqual([
      '1234', '1234.5', '12.5', '1234.56'
    ])
  })

  it('M10 reads groups of the locale sizes, and two separators of one character as an integer', () => {
    const india = numberMask({ locale: 'en-IN' })

    expect(createState(india, '12,34,567').raw).toBe('1234567')
    expect(createState(india, '1,234,567').raw).toBe('1234567')
    expect(createState(EN, '1.234.567').raw).toBe('1234567')
    expect(createState(numberMask({ locale: 'fr-FR' }), '1.234').raw).toBe('1.234')
    expect(createState(numberMask({ locale: 'pl-PL' }), '1 234,5').raw).toBe('1234.5')
  })

  it('M10 takes only a decimal character as a foreign decimal, and bounds the first group', () => {
    expect(createState(numberMask(), "12'5").raw).toBe('')
    expect(createState(numberMask(), '1234,567').raw).toBe('1234.567')
    expect(createState(numberMask({ locale: 'en-IN' }), '123,45,678').raw).toBe('')
  })

  it('M10 takes the affixes off whole, with the sign before or after them, and refuses anything else', () => {
    expect(['-$1,234.56', '$-1,234.56', '$ 1 234,56', '$1234', '1234'].map(text => createState(USD, text).raw)).toEqual([
      '-1234.56', '-1234.56', '1234.56', '1234', '1234'
    ])
    expect(['US$5', '€5', '5$', '1e5', '(5)', '5-', '--5', '1,2,3'].map(text => createState(USD, text).raw)).toEqual([
      '', '', '', '', '', '', '', ''
    ])
    expect(createState(numberMask({ locale: 'ar-EG-u-nu-latn', currency: 'EGP' }), '1,234.5 ج.م.').raw).toBe('1234.5')
  })

  it('M10 reads every digit system it lists, and a decimal with no digit before it as 0.', () => {
    expect(createState(EN, '١٢٣').raw).toBe('123')
    expect(createState(EN, '۱۲').raw).toBe('12')
    expect(createState(EN, '１２．５').raw).toBe('12.5')
    expect(createState(EN, '.5').raw).toBe('0.5')
  })

  it('M10 refuses a text that does not meet the limits as it stands', () => {
    expect(createState(numberMask({ currency: 'JPY' }), '5.00').raw).toBe('')
    expect(createState(EN, '1.234').raw).toBe('')
    expect(createState(numberMask({ min: 0 }), '-5').raw).toBe('')
  })

  it('M10 puts the caret after the characters read from the text left of it', () => {
    expect(shown(createState(EN, '1,234', 3))).toBe('1,2|34')
    expect(shown(createState(USD, '-$12', 1))).toBe('-$|12')
  })

  it('M11 skips the group separator of the mask, so its own text reads back', () => {
    expect(unformat('1,234.56', EN)).toBe('1234.56')
    expect(unformat('-$1,234.56', USD)).toBe('-1234.56')
    expect(unformat('1234,56', EN)).toBe('123456')
  })

  it('M11 gives previous for a text it cannot read, or one that breaks the limits', () => {
    const previous = createStateFromRaw(EN, '7')

    expect(createStateFromFormatted(EN, '1e5', 3, previous)).toBe(previous)
    expect(createStateFromFormatted(EN, '12.345', 6, previous)).toBe(previous)
    expect(createStateFromFormatted(EN, '1.2.3', 5, previous)).toBe(previous)
    expect(createStateFromFormatted(EN, '1e5').raw).toBe('')
  })

  it('M12 round-trips every raw value the kind holds through its own text', () => {
    const masks = [EN,
USD,
numberMask({ locale: 'de-DE', currency: 'EUR' }),
numberMask({ locale: 'ar-EG' }),
      numberMask({ decimalSeparator: ',', groupSeparator: '' }),
numberMask({ locale: 'en-IN', prefix: '≈' })]

    fc.assert(fc.property(
      fc.constantFrom(...masks),
      fc.boolean(),
      fc.stringMatching(/^\d{1,12}$/),
      fc.stringMatching(/^\d{0,2}$/),
      fc.boolean(),
      (mask, negative, integer, fraction, dot) => {
        const value = (negative ? '-' : '') + integer + (dot ? `.${fraction}` : '')
        const state = createStateFromRaw(mask, value)

        return state.raw !== value || unformat(state.formatted, mask) === value
      }
    ))
  })

  it('M12 formats text, so a dot the locale reads as a group is a group', () => {
    const de = numberMask({ locale: 'de-DE', maximumFractionDigits: 3 })

    expect(format('1.234', de)).toBe('1.234')
    expect(createStateFromRaw(de, '1.234').formatted).toBe('1,234')
  })
})

describe('number edits', () => {
  it('M13 stores a digit in ASCII and refuses one past a limit, a full fraction included', () => {
    expect(run(EN, '١٢').raw).toBe('12')
    const full = run(EN, ['12.34', select(4)])

    expect(run(EN, ['12.34', select(1), '9']).raw).toBe('192.34')
    expect(applyEdit(EN, full, { type: 'insert', text: '9' })).toBe(full)
  })

  it('M13 types a digit at raw index 0 of a negative value after the sign', () => {
    expect(shown(run(USD, ['-12', select(0), '9']))).toBe('-$9|12')
    expect(shown(applyEdit(USD, run(USD, ['-12', select(0)]), paste('9')))).toBe('-$9|12')
  })

  it('M13 replaces a selection that holds the sign', () => {
    expect(run(USD, ['-12', select(0, 4), '9']).raw).toBe('9')
  })

  it('M14 takes . , and the locale decimal as the decimal in every locale', () => {
    const de = numberMask({ locale: 'de-DE' })

    expect(run(EN, '12,5').raw).toBe('12.5')
    expect(run(EN, '12.5').raw).toBe('12.5')
    expect(run(de, '12.5').raw).toBe('12.5')
    expect(run(de, '12,5').raw).toBe('12.5')
    expect(run(EN, '12٫5').raw).toBe('12.5')
  })

  it('M14 puts a 0 before a decimal with no digit before it', () => {
    expect(shown(run(USD, '.'))).toBe('$0.|')
    expect(shown(run(USD, '-.'))).toBe('-$0.|')
  })

  it('M14 moves the caret past the decimal right after it, and refuses a second one elsewhere', () => {
    const state = run(EN, ['12.5', select(2)])

    const elsewhere = run(EN, ['12.5', select(1)])

    expect(shown(applyEdit(EN, state, { type: 'insert', text: ',' }))).toBe('12.|5')
    expect(applyEdit(EN, elsewhere, { type: 'insert', text: ',' })).toBe(elsewhere)
  })

  it('M14 replaces a selection that holds the decimal', () => {
    expect(shown(run(EN, ['12.34', select(1, 3), ',']))).toBe('1.|34')
  })

  it('M14 refuses a decimal that would leave too many fraction digits, and any in an integer field', () => {
    const long = run(EN, ['12345', select(1)])

    expect(applyEdit(EN, long, { type: 'insert', text: '.' })).toBe(long)
    expect(run(numberMask({ maximumFractionDigits: 0 }), '1.').raw).toBe('1')
  })

  it('M14 refuses other separators typed alone, unless given as the decimal', () => {
    expect(run(EN, '1 2').raw).toBe('12')
    expect(run(EN, "1'2").raw).toBe('12')
    expect(run(numberMask({ decimalSeparator: "'" }), "1'2").raw).toBe('1.2')
  })

  it('M15 changes the sign and keeps the caret after the same digits and decimal', () => {
    expect(shown(run(USD, ['-12.34', select(5), '-']))).toBe('$12.|34')
    expect(shown(run(USD, ['12.34', select(4), '-']))).toBe('-$12.|34')
    expect(shown(run(USD, ['12', select(1), '\u{2212}']))).toBe('-$|12')
  })

  it('M15 gives a lone sign in an empty field, empty on a lone sign, and a lone sign over everything selected', () => {
    expect(run(USD, '-').raw).toBe('-')
    expect(run(USD, '--').raw).toBe('')
    expect(run(USD, ['12', select(0, 3), '-']).raw).toBe('-')
    const middle = run(USD, ['12', select(2, 3)])

    expect(applyEdit(USD, middle, { type: 'insert', text: '-' })).toBe(middle)
  })

  it('M15 M21 refuses a minus from a minimum of zero', () => {
    const positive = numberMask({ min: 0 })

    expect(run(positive, '-5').raw).toBe('5')
    expect(createState(positive, '-5').raw).toBe('')
  })

  it('M16 refuses any other character typed alone', () => {
    const state = run(EN, '12')

    for (const text of ['a', '+', ' ', '$', 'e']) {
      expect(applyEdit(EN, state, { type: 'insert', text })).toBe(state)
    }
  })

  it('M17 reads a whole value pasted over everything, and a fragment inside', () => {
    expect(run(EN, [paste('1,234.5')]).raw).toBe('1234.5')
    expect(run(EN, ['99', select(0, 2), paste('1.234,56')]).raw).toBe('1234.56')
    expect(shown(run(EN, ['12', paste('.5')]))).toBe('12.5|')
    expect(shown(run(EN, [paste('.5')]))).toBe('0.5|')
    expect(shown(run(EN, ['-', paste('.5')]))).toBe('-0.5|')
    expect(shown(run(EN, ['12', select(0), paste('-3')]))).toBe('-3|12')
    expect(run(USD, ['12.34', select(3), paste('$5')]).raw).toBe('125.34')
  })

  it('M17 refuses a text as a whole: unreadable, a second decimal, a sign away from the start, too long', () => {
    const state = run(EN, ['12.34', select(3)])

    for (const text of ['1e5', '5.6', '-5', '1x', '123']) {
      expect(applyEdit(EN, state, paste(text)), text).toBe(state)
    }
  })

  it('M18 removes the digit before a group separator with Backspace and the one after it with Delete', () => {
    expect(shown(run(EN, ['12345', select(3), back]))).toBe('1|,345')
    expect(shown(run(EN, ['12345', select(2), forward]))).toBe('1,2|45')
  })

  it('M18 removes nothing for a range of literals only', () => {
    const state = run(USD, ['12', select(0, 1)])

    expect(shown(applyEdit(USD, state, forward))).toBe('|$12')
  })

  it('M18 puts back a 0 before a lone decimal and selects it, so the next digit replaces it', () => {
    const state = run(EN, ['1234.56', select(0, 5), back])

    expect(selected(state)).toBe('[0].56')
    expect(run(EN, ['9'], state).raw).toBe('9.56')
    expect(run(EN, ['1.5', select(1), back]).raw).toBe('0.5')
  })

  it('M18 refuses a removal that leaves raw as it was, or joins too many integer digits', () => {
    const zero = run(EN, ['0.5', select(1)])
    const small = numberMask({ maximumIntegerDigits: 3 })
    const joined = run(small, ['12.34', select(3)])

    expect(applyEdit(EN, zero, back)).toBe(zero)
    expect(applyEdit(small, joined, back)).toBe(joined)
  })

  it('M19 Backspace and Delete across -$1,234.56', () => {
    const start = createStateFromRaw(USD, '-1234.56')
    const rows: string[] = []

    for (let p = 0; p <= 10; p++) {
      const at = applyEdit(USD, start, select(p))
      const before = applyEdit(USD, at, back)
      const after = applyEdit(USD, at, forward)

      rows.push(`${p} ${before === at ? '-' : shown(before)} ${after === at ? '-' : shown(after)}`)
    }

    expect(rows).toEqual([
      '0 - $|1,234.56',
      '1 $|1,234.56 -$|234.56',
      '2 $|1,234.56 -$|234.56',
      '3 -$|234.56 -$1|34.56',
      '4 -$|234.56 -$1|34.56',
      '5 -$1|34.56 -$12|4.56',
      '6 -$12|4.56 -$123|.56',
      '7 -$123|.56 -$123,4|56',
      '8 -$123,4|56 -$1,234.|6',
      '9 -$1,234.|6 -$1,234.5|',
      '10 -$1,234.5| -'
    ])
  })

  it('M19 regroups around a typed digit in en-IN', () => {
    expect(shown(run(numberMask({ locale: 'en-IN' }), ['1234567', select(2), '9']))).toBe('1,29|,34,567')
  })

  it('M20 restores raw exactly from history: a refitted value needs no new reading', () => {
    expect(createStateFromRaw(EN, '007.50').raw).toBe('007.50')
  })

  it('M21 never clamps: a value outside the bounds stays, incomplete', () => {
    const bounded = numberMask({ max: '100', maximumFractionDigits: 2 })
    const state = run(bounded, ['99.99', select(2), forward])

    expect([state.raw, state.complete]).toEqual(['9999', false])
  })

  it('M22 runs the pure API through the readers of section 14', () => {
    expect(format('1234.5', USD)).toBe('$1,234.5')
    expect(unformat('$1,234.5', USD)).toBe('1234.5')
    expect(createState(USD, '$1,234.5').raw).toBe('1234.5')
  })
})
