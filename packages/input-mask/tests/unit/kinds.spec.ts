import { runInNewContext } from 'node:vm'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
 applyEdit, compileMask, createState, createStateFromRaw, format, listMask, regexpMask, unformat
} from '../../src/index.ts'
import type {
 Edit, Mask, MaskKind, MaskState
} from '../../src/index.ts'
import { createStateFromFormatted, rawIndex } from '../../src/state.ts'

const TAX = listMask(['000.000.000-00', '00.000.000/0000-00'])
const CARDS = listMask(['TU00 000000 00000', '0000 0000 0000 0000'], { tokens: { T: /3/, U: /[47]/ } })
const PHONE = listMask(['(00) N0000-0000', '(00) 0000-0000'], { tokens: { N: /9/ } })
const PIN = regexpMask({ accept: /\d{0,4}/, complete: /\d{4}/ })

const shown = (state: MaskState) =>
  `${state.formatted.slice(0, state.selection.start)}|${state.formatted.slice(state.selection.start)}`

const run = (mask: Mask | MaskKind, steps: Array<Edit | string>, from = createState(mask)) => {
  let state = from

  for (const step of steps) {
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

describe('kinds', () => {
  it('K1 makes read-only kinds of type list and regexp, version 1', () => {
    expect([TAX.type, TAX.version, Object.isFrozen(TAX)]).toEqual(['list', 1, true])
    expect([PIN.type, PIN.version, Object.isFrozen(PIN)]).toEqual(['regexp', 1, true])
    expect(compileMask('00').type).toBe('pattern')
  })

  it('K1 runs a kind through its operations, not its identity', () => {
    const copy = { ...TAX } as MaskKind

    expect(format('11222333000181', copy)).toBe('11.222.333/0001-81')
  })

  it('K1 refuses a kind of an unknown type or version where a mask is taken', () => {
    for (const kind of [{ ...TAX, version: 2 }, { ...TAX, type: 'color' }, { type: 'list', version: 1 }]) {
      expect(() => createState(kind as unknown as MaskKind)).toThrow(TypeError)
      expect(() => compileMask(kind as unknown as MaskKind)).toThrow(TypeError)
      expect(() => format('1', kind as unknown as MaskKind)).toThrow(TypeError)
    }
  })

  it('K2 returns the same state when an edit changes nothing', () => {
    const full = createState(CARDS, '4111111111111111')

    expect(applyEdit(CARDS, full, { type: 'insert', text: '5' })).toBe(full)
    expect(applyEdit(PIN, createState(PIN, '1234'), { type: 'insert', text: '5' })).toEqual(createState(PIN, '1234'))
  })

  it('K2 keeps a raw value some pattern holds as it is', () => {
    expect(createStateFromRaw(listMask(['040', '00-0']), '144').formatted).toBe('14-4')
    expect(createStateFromRaw(regexpMask({ accept: /\d{0,2}|A\d{2}/, complete: /A\d{2}/ }), 'A12').raw).toBe('A12')
  })

  it('K4 refuses tokens or a placeholder given beside a kind, and takes undefined', () => {
    expect(() => compileMask(TAX, { tokens: {} })).toThrow(TypeError)
    expect(() => compileMask(TAX, { maskPlaceholder: '_' })).toThrow(TypeError)
    expect(compileMask(TAX, { tokens: undefined, maskPlaceholder: undefined })).toBe(TAX)
  })

  it('K6 takes a kind in every function of the pure API', () => {
    const state = createState(TAX, '12345678901')

    expect(state.formatted).toBe('123.456.789-01')
    expect(applyEdit(TAX, state, { type: 'insert', text: '2' }).formatted).toBe('12.345.678/9012')
    expect(createStateFromRaw(TAX, '12345678901234').formatted).toBe('12.345.678/9012-34')
    expect(unformat('12.345.678/9012-34', TAX)).toBe('12345678901234')
    expect(rawIndex(TAX, '12345678901', 4)).toBe(3)
  })
})

describe('list', () => {
  it('L1 refuses an empty list, a value that is not a pattern string, an invalid pattern and a longer guide', () => {
    expect(() => listMask([])).toThrow(TypeError)
    expect(() => listMask([compileMask('00')] as unknown as string[])).toThrow(TypeError)
    expect(() => listMask(['00', '\\'])).toThrow(TypeError)
    expect(() => listMask(['00', '0/'], { maskPlaceholder: 'xy' })).toThrow(TypeError)
    expect(() => listMask(['00', '0a'], { maskPlaceholder: 'b' })).toThrow(TypeError)
  })

  it('L1 refuses a string where the list belongs', () => {
    expect(() => listMask('000-00' as never)).toThrow(TypeError)
    expect(() => listMask('0000' as never)).toThrow(TypeError)
  })

  it('L1 counts the guide in code points', () => {
    expect(format('1', listMask(['00', '000'], { maskPlaceholder: '😀' }))).toBe('1😀')
  })

  it('L1 refuses a sparse list', () => {
    expect(() => listMask(Array.from({ length: 1 }) as string[])).toThrow(TypeError)
    const sparse: string[] = []

    sparse[1] = '00'
    expect(() => listMask(sparse)).toThrow(TypeError)
  })

  it('L1 applies a one-character guide to every pattern', () => {
    const list = listMask(['00-00', '00/000'], { maskPlaceholder: '_' })

    expect(format('1', list)).toBe('1_-__')
    expect(format('12345', list)).toBe('12/345')
  })

  it('L2 shows the first pattern that holds raw, and complete follows it', () => {
    expect(run(TAX, ['12345678901'])).toMatchObject({ formatted: '123.456.789-01', complete: true })
    expect(run(TAX, ['123456789012'])).toMatchObject({ formatted: '12.345.678/9012', complete: false })
    expect(run(TAX, ['12345678901234', back, back, back])).toMatchObject({
      formatted: '123.456.789-01',
      complete: true
    })
  })

  it('L2 holds a character only unchanged, so a transform applies to new input', () => {
    const list = listMask(['U-0', 'a0'], { tokens: { U: { test: /[A-Z]/, transform: char => char.toUpperCase() } } })

    expect(run(list, ['b1']).formatted).toBe('B-1')
    expect(run(list, [paste('b1')]).formatted).toBe('B-1')
  })

  it('L3 L4 tries the shown pattern first for one character, then the others in order', () => {
    expect(shown(run(CARDS, ['3782822463', '10005']))).toBe('3782 822463 10005|')
    expect(shown(run(CARDS, ['36227206271667']))).toBe('3622 7206 2716 67|')
    expect(shown(run(PHONE, [paste('1187654321'), select(5), '9']))).toBe('(11) 9|8765-4321')
  })

  it('L4 reads one character with the shown pattern before an earlier one', () => {
    const list = listMask(['UUU', 'aaa'], { tokens: { U: { test: /[A-Z]/, transform: char => char.toUpperCase() } } })

    expect(run(list, [select(0), 'z'], createStateFromRaw(list, 'xy')).formatted).toBe('zxy')
  })

  it('L3 never drops what an earlier pattern read: a character the full field rejects changes nothing', () => {
    const full = run(CARDS, [paste('4111111111111111'), select(4)])

    expect(applyEdit(CARDS, full, { type: 'insert', text: '3' })).toBe(full)
    expect(run(CARDS, [paste('37')], run(CARDS, [paste('4111111111111111')]))).toMatchObject({
      formatted: '4111 1111 1111 1111'
    })
  })

  it('L3 ranks text by kept data, then matched literals, then length, then list order', () => {
    expect(format('+48123456789', listMask(['+48 000 000 000', '000 000 0000']))).toBe('+48 123 456 789')
    expect(format('+48 123 456 789', listMask(['+48 000 000 000', '+49 000 000 0000']))).toBe('+48 123 456 789')
    expect(format('11.222.333/0001-81', TAX)).toBe('11.222.333/0001-81')
    expect(format('123.456.789-01234', TAX)).toBe('12.345.678/9012-34')
    expect(format('212-555-0123', listMask(['000-0000', '(000) 000 0000']))).toBe('(212) 555 0123')
    expect(format('212-5550123', listMask(['000-0000', '(000) 000-0000']))).toBe('(212) 555-0123')
    expect(format('555-0123', listMask(['000-0000', '(000) 000 0000']))).toBe('555-0123')
    expect(format('1-23', listMask(['00', '1-0a', '000']))).toBe('123')
  })

  it('L3 keeps the data only for the pattern that shows the result', () => {
    expect(format('+1 2', listMask(['0a', '+1 00']))).toBe('1')
  })

  it('L3 starts the shown pattern at the literal the selection stands after', () => {
    const list = listMask(['+1 00'])

    expect(run(list, [select(3), paste('1 2')], createState(list, '+1 2')).formatted).toBe('+1 12')
  })

  it('L3 counts matched literals only for the pattern that shows the result', () => {
    expect(format('1-23', listMask(['00', '1-0a']))).toBe('12')
  })

  it('L3 L4 reads an insertion of several characters as text', () => {
    expect(applyEdit(TAX, createState(TAX), { type: 'insert', text: '11.222.333/0001-81' }).formatted).toBe(
      '11.222.333/0001-81'
    )
  })

  it('L3 replaces a selection with text another pattern holds', () => {
    expect(shown(run(PHONE, [paste('1187654321'), select(5, 6), paste('98')]))).toBe('(11) 98|765-4321')
  })

  it('L3 starts the literal position at zero for a pattern that is not shown', () => {
    expect(run(listMask(['0-0', '04000']), ['12', select(2, 3), paste('4-56')]).formatted).toBe('1456')
  })

  it('L5 lets a removal the shown pattern rejects pass when another pattern holds the result', () => {
    expect(shown(run(CARDS, [paste('378282246310005'), select(1), forward]))).toBe('3|828 2246 3100 05')
    expect(shown(run(CARDS, [paste('378282246310005'), select(2), back]))).toBe('3|828 2246 3100 05')
  })

  it('L6 puts the caret before the literals that follow when the pattern changes', () => {
    expect(shown(run(listMask(['000 kg', '0000 kg']), ['1234', back]))).toBe('123| kg')
    expect(shown(run(TAX, ['12345678901', select(2), '9']))).toBe('12.9|34.567/8901')
  })

  it('L7 reads a whole value without turning the guide into data', () => {
    expect(format('34-12__', listMask(['00-1200', '00-0000'], { maskPlaceholder: '_' }))).toBe('34-12__')
    expect(format('34_-12', listMask(['000-12', '00_00'], { maskPlaceholder: '_' }))).toBe('34_-12')
  })

  it('L7 prefers the pattern shown before only for the whole-value read of D4', () => {
    const list = listMask(['1A0', 'B20'], { tokens: { A: /2/, B: /1/ } })
    const before = run(list, ['14'])

    expect(createState(list, '123').raw).toBe('23')
    expect(createStateFromFormatted(list, '123').raw).toBe('23')
    expect(createStateFromFormatted(list, '123', undefined, before).raw).toBe('13')
  })

  it('L7 places the caret after the characters the winning reading took left of it', () => {
    expect(createState(TAX, '11.222.333/0001-81', 6).selection.start).toBe(6)
    expect(createState(listMask(['040', '0000']), '142', 2).selection.start).toBe(1)
  })

  it('L3 L7 matches a literal after the last slot by code point', () => {
    expect(createState(listMask(['0😀2', '000']), '1😀2')).toMatchObject({ raw: '1', formatted: '1😀2', complete: true })
  })

  it('L7 reads a raw value no pattern holds with the data reader of the one that keeps most', () => {
    expect(createStateFromRaw(TAX, '1234567890123456').formatted).toBe('12.345.678/9012-34')
  })

  it('L8 reads ambiguous text the way the ranking puts first', () => {
    const list = listMask(['040', '0000'])

    expect(createState(list, '142')).toMatchObject({ raw: '12', complete: true })
    expect(run(list, ['142'])).toMatchObject({ raw: '142', formatted: '142', complete: false })
    expect(createState(listMask(['+1 000', '00000']), '1234').formatted).toBe('+1 234')
  })

  it('L7 breaks a tie of the data reader by list order', () => {
    expect(createStateFromRaw(listMask(['aa', '00']), 'x1').raw).toBe('x')
  })

  it('L4 sends a sixteenth digit after 37 to the general card pattern', () => {
    expect(run(CARDS, [paste('378282246310005'), '1'])).toMatchObject({
      formatted: '3782 8224 6310 0051',
      complete: true
    })
  })

  it('L9 tells countries apart by a token: the country digit alone is typed, or the whole prefix', () => {
    const list = listMask(['+4E 000 000 000', '+4N 000 000 0000'], { tokens: { E: /8/, N: /9/ } })

    expect(run(list, ['4'])).toMatchObject({ formatted: '4', raw: '' })
    expect(run(list, ['48123456789'])).toMatchObject({ formatted: '+48 123 456 789', complete: true })
    expect(run(list, ['+48 123 456 789'])).toMatchObject({ formatted: '+48 123 456 789', complete: true })
    expect(run(list, ['+49 123 456 7890'])).toMatchObject({ formatted: '+49 123 456 7890', complete: true })
    expect(run(list, ['8123456789'])).toMatchObject({ formatted: '+48 123 456 789', complete: true })
    expect(run(list, ['91234567890'])).toMatchObject({ formatted: '+49 123 456 7890', complete: true })
  })

  it('L3 does not count a literal that comes again', () => {
    expect(format('4-', listMask(['0-', '-40']))).toBe('4-')
  })

  it('L5 E6 Backspace before the first character changes nothing', () => {
    const start = run(TAX, [paste('1234567'), select(0)])

    expect(applyEdit(TAX, start, back)).toBe(start)
  })

  it('L7 places the caret after what the list kept of a text a transform changes twice', () => {
    const list = listMask(['aa'], {
      tokens: { a: { test: /[a-d]/, transform: char => ({ b: 'c', c: 'd' })[char] ?? char } }
    })

    expect(createState(list, 'ab', 2)).toMatchObject({ formatted: 'a', selection: { start: 1, end: 1 } })
  })

  it('L9 keeps the order of the page', () => {
    expect(run(listMask(['000', '0000']), ['1234']).formatted).toBe('1234')
    expect(run(listMask(['0000', '000']), ['123'])).toMatchObject({ formatted: '123', complete: false })
  })
})

const COUNTRIES = listMask(['+4E 000 000 000', '+4N 0000 0000000', '+000 000 000 000 000'], {
  tokens: { E: /8/, N: /9/ }
})
const COUNTRY_LAST = listMask(['000 000 000', '+4E 000 000 000'], { tokens: { E: /8/ } })
const NATIONAL = listMask(['(000) 000-0000', '0 (000) 000-0000'])
const LOCAL = listMask(['000-0000', '(000) 000-0000'])
const typing = (list: MaskKind, text: string, from = createState(list)) => {
  let state = from
  let refused = ''

  for (const char of text) {
    const next = applyEdit(list, state, { type: 'insert', text: char })

    refused += next === state ? char : ''
    state = next
  }

  return { ...state, refused }
}

describe('optional parts and country codes as lists', () => {
  const zip = listMask(['00000', '00000-0000'])
  const iban = listMask(
    Array.from({ length: 20 }, (_, index) => '*'.repeat(index + 15).match(/.{1,4}/g)!.join(' ')),
    { tokens: { '*': { test: /[A-Z\d]/, transform: character => character.toUpperCase() } } }
  )
  const countries = ['+PL 000 000 000', '+FF 0 00 00 00 00', '+U (000) 000-0000']
  const tokens = {
    P: /4/,
    L: /8/,
    F: /3/,
    U: /1/
  }
  const phones = listMask([...countries, `+${'0'.repeat(30)}`], { tokens })
  const listed = listMask(countries, { tokens })

  it.each([
    ['ZIP code', zip, '12345', '12345', true],
    ['ZIP code', zip, '123456', '12345-6', false],
    ['ZIP code', zip, '12345-', '12345-', false],
    ['ZIP code', zip, '12345-6789', '12345-6789', true],
    ['IBAN', iban, 'no938601111794', 'NO93 8601 1117 94', false],
    ['IBAN', iban, 'no9386011117947', 'NO93 8601 1117 947', true],
    ['IBAN', iban, 'PL61 1090 1014 0000 0712 1981 2874 ', 'PL61 1090 1014 0000 0712 1981 2874 ', false],
    ['IBAN', iban, 'pl61109010140000071219812874', 'PL61 1090 1014 0000 0712 1981 2874', true],
    ['section before others', listMask(['00/00', '00-00/00']), '12345', '12-34/5', false],
    ['phone', phones, '48123456789', '+48 123 456 789', true],
    ['phone', phones, '+48 123 456 789', '+48 123 456 789', true],
    ['phone', phones, '33123456789', '+33 1 23 45 67 89', true],
    ['phone', phones, '+1 (555) 123-4567', '+1 (555) 123-4567', true],
    ['phone', phones, '+49 151 23456789', '+4915123456789', false],
    ['phone', phones, '512345678', '+512345678', false],
    ['phone', phones, '481234567890', '+481234567890', false],
    ['phone', phones, '0048123456789', '+0048123456789', false],
    ['phone', phones, '491512345678912', '+491512345678912', false],
    ['phone', phones, '131 2555 0123', '+1 (312) 555-0123', true],
    ['phone of one country', compileMask('+48 000 000 000'), '48512345678', '+48 485 123 456', true],
    ['phone, listed countries only', listed, '4915123456789', '+48 9', false]
  ])('L2 L9 %s, %#: a typed value picks its pattern', (_name, mask, text, formatted, complete) => {
    const state = run(mask, [text])

    expect([state.formatted, state.complete]).toEqual([formatted, complete])
  })

  it.each([
    [phones, '+48 123 456 789', '+48 123 456 789', true],
    [phones, '+49 151 23456789', '+4915123456789', false],
    [phones, '512 345 678', '+512345678', false],
    [phones, '+33 (0)1 23 45 67 89', '+330123456789', false],
    [listed, '4915123456789', '+1 (512) 345-6789', true],
    [phones, '+49 1512 3456789 ext. 123', '+4915123456789123', false],
    [phones, '+48 123 456 789 ext. 12', '+4812345678912', false],
    [phones, '+1 555 123 4567', '+1 (555) 123-4567', true],
    [phones, '+49 1512 3456789 ext. 12345678', '+491512345678912345678', false],
    [iban, 'PL61-1090-1014-0000-0712-1981-2874', 'PL61 1090 1014 0000 0712 1981 2874', true]
  ])('L7 a pasted value picks its pattern, %#', (mask, text, formatted, complete) => {
    const state = run(mask, [{ type: 'paste', text }])

    expect([state.formatted, state.complete]).toEqual([formatted, complete])
  })

  it('L4 the check digits of an IBAN with letters after them can be typed over', () => {
    const state = run(iban, [{ type: 'paste', text: 'GB81 WEST 1234 5698 7654 32' }, {
      type: 'select',
      start: 2,
      end: 4
    }, '82'])

    expect([state.formatted, state.complete]).toEqual(['GB82 WEST 1234 5698 7654 32', true])
  })

  it('L5 Backspace over the only digit of an optional part brings the shorter pattern back', () => {
    const state = run(zip, ['123456', { type: 'deleteBackward' }])

    expect([state.formatted, state.complete]).toEqual(['12345', true])
  })
})

describe('typed literals in a list', () => {
  it.each([
    [COUNTRIES, '+48 123 456 789'],
    [COUNTRIES, '+49 1511 2345678'],
    [COUNTRIES, '+414 466 818 00'],
    [NATIONAL, '(555) 123-4567'],
    [NATIONAL, '1 (555) 123-4567'],
    [LOCAL, '555-1234'],
    [LOCAL, '(555) 123-4567'],
    [TAX, '123.456.789-09'],
    [TAX, '12.345.678/0001-95']
  ])('E1a L4 typing %o the text %s gives what pasting it gives and refuses nothing', (list, text) => {
    const typed = typing(list, text)

    expect([typed.formatted, typed.refused]).toEqual([text, ''])
    expect(typed.raw).toBe(run(list, [paste(text)]).raw)
  })

  it('L3 waits for the next digit while the text is a beginning of one pattern and data of another', () => {
    expect(typing(COUNTRIES, '+4')).toMatchObject({ formatted: '+4', raw: '' })
    expect(typing(COUNTRIES, '+48')).toMatchObject({ formatted: '+48', raw: '8' })
    expect(typing(COUNTRIES, '+41')).toMatchObject({ formatted: '+41', raw: '41' })
  })

  it('S6 E10 puts the caret after a typed literal the shown pattern does not have', () => {
    expect(run(NATIONAL, ['(']).selection).toMatchObject({ start: 1, end: 1 })
    expect(run(LOCAL, ['(']).selection).toMatchObject({ start: 1, end: 1 })
  })

  it('E1a reads no literal the user did not type as data of another pattern', () => {
    expect(typing(listMask(['000-0000', '+1 (000) 000-0000']), '(555) 123-4567')).toMatchObject({
      formatted: '+1 (555) 123-4567',
      refused: ''
    })

    const extension = listMask(['000-0000 ext. 1', '(000) 000-0000'])

    expect(run(extension, [paste('5551234'), select(99), '567']).formatted).toBe('(555) 123-4567')
  })

  it.each([
    [undefined, '212)', '212-9'],
    ['_', '+1 (212) 555-0199', '212-9___']
  ])('L4 S6 types a literal over a selection that changes the pattern, with the guide %j', (maskPlaceholder, literal, digit) => {
    const list = listMask(['000-0000', '+1 (000) 000-0000'], { maskPlaceholder })
    const range = run(list, [paste('2125550199'), select(7, 17)])

    expect(run(list, [')'], range).formatted).toBe(literal)
    expect(shown(run(list, [')9'], range))).toBe(digit.replace('9', '9|'))
    expect(run(list, [paste(')9')], range)).toMatchObject({ formatted: digit, raw: '2129' })
  })

  it.each([undefined, '_'])('E2 E10 refuses a separator typed over the digits after it, with the guide %j', maskPlaceholder => {
    const zip = listMask(['00000', '00000-0000'], { maskPlaceholder })
    const range = run(zip, [paste('12345-6789'), select(6, 10)])

    expect(applyEdit(zip, range, { type: 'insert', text: '-' })).toBe(range)
  })

  it('S6 is not complete while a typed literal stands after a full pattern', () => {
    const zip = listMask(['00000', '00000-0000'])

    expect(typing(zip, '12345')).toMatchObject({ formatted: '12345', complete: true })
    expect(typing(zip, '12345-')).toMatchObject({ formatted: '12345-', raw: '12345', complete: false })
    expect(run(zip, ['12345-', back])).toMatchObject({ formatted: '12345', complete: true })
    expect(typing(zip, '12345-6789')).toMatchObject({ formatted: '12345-6789', complete: true })
  })

  it('E10 moves the caret only over literals of the shown pattern', () => {
    expect(run(COUNTRY_LAST, [paste('1234567'), select(0), '48']).formatted).toBe('481 234 567')
    expect(run(TAX, [paste('123456'), select(2), '.9']).formatted).toBe('129.345.6')
  })

  it('E10 refuses a literal that only another pattern has where the shown one has its own', () => {
    const before = run(LOCAL, [paste('1234'), select(3)])

    expect(applyEdit(LOCAL, before, { type: 'insert', text: ')' })).toBe(before)
  })

  it('L3 takes no pattern that reads nothing of the text', () => {
    expect(createState(listMask(['00', '(aa)']), '123').formatted).toBe('12')
    expect(createState(listMask(['(aa)', '00']), '123').formatted).toBe('12')
  })

  it('L3 asks no pattern that cannot hold the value', () => {
    expect(typing(listMask(['aa 00', '00-00']), 'ab-')).toMatchObject({ formatted: 'ab', refused: '-' })
  })

  it('E2 refuses a literal of another pattern typed over the whole value of the shown one', () => {
    const before = run(listMask(['ID-0000', 'ID-7-000']), [paste('8566'), select(3, 7)])

    expect(applyEdit(listMask(['ID-0000', 'ID-7-000']), before, { type: 'insert', text: 'D' })).toBe(before)
  })

  it.each([
    [listMask(['000-0000', '+1 (000) 000-0000']), '+1 (555) 123-4567', '+1 (555) 123-4567', '5551234567'],
    [listMask(['000 000 000', '+48 000 000 000']), '+48 123 456 789', '123 456 789', '123456789'],
    [listMask(['000 000 000', '+48 000 000 000']), '+491', '491', '491'],
    [listMask(['000-0000 ext. 1', '(000) 000-0000']), '5551234123', '(555) 123-4123', '5551234123'],
    [listMask(['00/2\\000', '00/00/0000'], { maskPlaceholder: '_' }), '12/2026', '12/2026', '1226']
  ])('L3 L4 typing into %o the text %s takes no typed literal for data and stores every digit', (list, text, formatted, raw) => {
    expect(typing(list, text)).toMatchObject({ formatted, raw, refused: '' })
  })

  it('L3 counts the literals of a pattern that would not be shown only after typed ones', () => {
    const list = listMask(['000 000 000', '+48 000 000 000'])

    expect(typing(list, '+4')).toMatchObject({ formatted: '+4', raw: '' })
    expect(typing(list, '48').raw).toBe('48')
    expect(createState(list, '48').raw).toBe('48')
    expect(createStateFromFormatted(list, '48', 2, createState(list, '9')).raw).toBe('48')
    expect(createState(list, '48 123 45 67').raw).toBe('481234567')
  })

  it('E2 refuses an empty text', () => {
    const typed = run(COUNTRIES, ['+4'])

    expect(applyEdit(COUNTRIES, typed, paste(''))).toBe(typed)
  })

  it('L4 shows a literal of a pattern that is not shown, until the next character', () => {
    expect(typing(LOCAL, '(')).toMatchObject({ formatted: '(', raw: '' })
    expect(typing(LOCAL, '(5')).toMatchObject({ formatted: '5', refused: '' })
    expect(typing(LOCAL, '555)')).toMatchObject({ formatted: '555)', raw: '555' })
  })

  it('E10 E11 moves over a literal before other characters, refuses it a second time and removes a typed one', () => {
    const middle = run(TAX, [paste('123456'), select(3)])
    const moved = typing(TAX, '.', middle)

    expect([moved.formatted, moved.selection.start, moved.refused]).toEqual(['123.456', 4, ''])
    expect(typing(TAX, '..', middle).refused).toBe('.')
    expect(run(TAX, [paste('123'), '.', back]).formatted).toBe('123')
    expect(run(COUNTRIES, ['+4', back, back]).formatted).toBe('')
  })

  it('R4 L7 keeps a whole text of literals alone, with the caret where it was', () => {
    expect(createState(COUNTRIES, '+4')).toMatchObject({ formatted: '+4', raw: '' })
    expect(createState(COUNTRIES, '+4', 1).selection.start).toBe(1)
    expect(createState(COUNTRIES, '+4', 2).selection.start).toBe(2)
  })
})

describe('selection and characters, for patterns and kinds', () => {
  const kinds = [compileMask('0000'), listMask(['0000']), regexpMask({ accept: /\d{0,4}/, complete: /\d{4}/ })] as const

  it('S3 orders a selection given end first, so Delete removes it once', () => {
    for (const mask of kinds) {
      const state = createStateFromRaw(mask, '12', { start: 2, end: 0, direction: 'backward' })

      expect([state.selection.start, state.selection.end]).toEqual([0, 2])
      expect(applyEdit(mask, state, forward).raw).toBe('')
    }
  })

  it('E9 reads an offset that is not a number as 0, the other end as given', () => {
    for (const mask of kinds) {
      const state = applyEdit(mask, createStateFromRaw(mask, '123'), { type: 'select', start: 'x' as unknown as number, end: 2 })

      expect([state.selection.start, state.selection.end]).toEqual([0, 2])
    }
  })

  it('P2 never accepts half of a surrogate pair, also through a transform', () => {
    const tokens = { X: { test: /[A-Z]/, transform: () => 'X' } }

    for (const mask of [compileMask('XXX', { tokens }), listMask(['XXX'], { tokens })]) {
      const empty = createState(mask)

      expect(applyEdit(mask, empty, { type: 'insert', text: '\u{D800}' })).toBe(empty)
    }
  })
})

describe('regexp', () => {
  it('X1 matches the whole value and strips the g and y flags', () => {
    const mask = regexpMask({ accept: /\d{0,2}/gy, complete: /\d{2}/ })

    expect(format('123', mask)).toBe('12')
    expect(format('12', mask)).toBe('12')
    expect(createState(mask, '12').complete).toBe(true)
  })

  it('X1 takes any RegExp, from another realm or with its own tag, and nothing that only looks like one', () => {
    const mask = regexpMask({ accept: runInNewContext('/A?/') as RegExp, complete: /A/ })
    const tagged = Object.assign(/A?/, { [Symbol.toStringTag]: 'Custom' })
    const fake = { [Symbol.toStringTag]: 'RegExp', source: 'A', flags: '' }

    expect(createState(mask, 'A').complete).toBe(true)
    expect(createState(regexpMask({ accept: tagged, complete: /A/ }), 'A').complete).toBe(true)
    expect(() => regexpMask({ accept: fake as unknown as RegExp, complete: /A/ })).toThrow(TypeError)
  })

  it('X1 matches complete against the whole value too', () => {
    expect(createState(regexpMask({ accept: /\d{0,6}/, complete: /\d{4}/ }), '12345').complete).toBe(false)
  })

  it('X1 refuses the m flag and a missing expression', () => {
    expect(() => regexpMask({ accept: /\d*/m, complete: /\d/ })).toThrow(TypeError)
    expect(() => regexpMask({ accept: /\d*/ } as never)).toThrow(TypeError)
  })

  it('X1 never accepts a lone surrogate', () => {
    const mask = regexpMask({ accept: /.*/u, complete: /.+/u })

    expect(format('a\u{D800}b', mask)).toBe('ab')
  })

  it('X2 shows raw as typed and counts it complete when complete matches', () => {
    expect(run(PIN, ['12'])).toMatchObject({ raw: '12', formatted: '12', complete: false })
    expect(run(PIN, ['1234'])).toMatchObject({ raw: '1234', complete: true })
    expect(createState(PIN).complete).toBe(false)
    expect(createState(regexpMask({ accept: /\d*/, complete: /\d*/ })).complete).toBe(false)
  })

  it('X3 takes text whole when accept matches it, and filters it otherwise', () => {
    const mask = regexpMask({ accept: /\d{0,2}|A\d{2}/, complete: /A\d{2}/ })

    expect(run(mask, ['12', select(0), paste('A')])).toMatchObject({ raw: 'A12', complete: true })
    expect(shown(run(PIN, [paste('12x345')]))).toBe('1234|')
    expect(format('🇵🇱', regexpMask({ accept: /(?:🇵🇱)?/u, complete: /🇵🇱/u }))).toBe('🇵🇱')
  })

  it('X3 rejects an empty text and a text of which nothing fits', () => {
    const state = run(PIN, ['1234', select(1, 3)])

    expect(applyEdit(PIN, state, paste(''))).toBe(state)
    expect(applyEdit(PIN, state, paste('x'))).toBe(state)
  })

  it('X4 always lets a removal empty the field, and rejects another result accept does not match', () => {
    const letters = regexpMask({ accept: /[\p{L} ]+/u, complete: /[\p{L} ]+/u })

    expect(run(letters, ['𐐀', back]).raw).toBe('')
    expect(run(letters, ['𐐀', select(0, 2), back]).raw).toBe('')

    const prefixed = regexpMask({ accept: /A\d{0,3}/, complete: /A\d{3}/ })
    const typed = run(prefixed, ['A12', select(1)])

    expect(applyEdit(prefixed, typed, back)).toBe(typed)
  })

  it('X3 X4 edits in the middle of the value with the caret of E3, E4, E6 and E7', () => {
    expect(shown(run(PIN, ['1234', select(1), forward]))).toBe('1|34')
    expect(shown(run(PIN, ['1234', select(2), back]))).toBe('1|34')
    expect(shown(run(PIN, ['1234', select(1, 3), back]))).toBe('1|4')
    expect(shown(run(PIN, ['1234', select(1, 3), '9']))).toBe('19|4')
    expect(shown(run(PIN, ['1234', select(4), forward]))).toBe('1234|')
  })

  it('X5 places the caret of a whole value after the kept characters left of it', () => {
    expect(createState(PIN, '1234', 2).selection.start).toBe(2)
    expect(createState(PIN, '1x234', 3).selection.start).toBe(2)
  })

  it('X2 counts raw indexes in code points', () => {
    const letters = regexpMask({ accept: /\p{L}*/u, complete: /\p{L}+/u })

    expect(rawIndex(letters, '𐐀b', 2)).toBe(1)
    expect(rawIndex(letters, '𐐀b', 3)).toBe(2)
  })

  it('X5 formats and unformats with the same filter', () => {
    expect(format('12-34', PIN)).toBe('1234')
    expect(unformat('12-34', PIN)).toBe('1234')
    expect(createStateFromRaw(PIN, '9x8').raw).toBe('98')
  })

  it('X6 inserts no separator and keeps what fits', () => {
    const zip = regexpMask({ accept: /\d{0,5}(-\d{0,4})?/, complete: /\d{5}(-\d{4})?/ })

    expect(format('123456789', zip)).toBe('12345')
    expect(format('123456-7890', zip)).toBe('12345-7890')
  })
})

const ONE = ['000.000.000-00', '+48 000 000 000|_', '0400', '0a0', 'aa 00 kg|_', '00/00/0000']
const TEXT = fc.string({ unit: fc.constantFrom(...'0123456789ab+/ -()x𐐀.'), maxLength: 20 })
const EDITS = fc.array(
  fc.oneof(
    fc.record({ type: fc.constant('insert' as const), text: TEXT }),
    fc.record({ type: fc.constant('paste' as const), text: TEXT }),
    fc.constant({ type: 'deleteBackward' as const }),
    fc.constant({ type: 'deleteForward' as const }),
    fc.record({ type: fc.constant('select' as const), start: fc.nat(20), end: fc.nat(20) })
  ),
  { maxLength: 30 }
)

describe('properties', () => {
  it('L1 to L7 a list of one pattern behaves exactly like the pattern', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ONE), TEXT, EDITS, (entry, text, sequence) => {
        const [pattern, maskPlaceholder] = entry.split('|') as [string, string | undefined]
        const mask = compileMask(pattern, { maskPlaceholder })
        const list = listMask([pattern], { maskPlaceholder })
        const plain = (state: MaskState) => ({ ...state, selection: { ...state.selection } })

        expect(plain(createState(list, text, 3))).toEqual(plain(createState(mask, text, 3)))
        expect(plain(createStateFromFormatted(list, text))).toEqual(plain(createStateFromFormatted(mask, text)))
        expect(plain(createStateFromRaw(list, text))).toEqual(plain(createStateFromRaw(mask, text)))

        let a = createState(mask, text)
        let b = createState(list, text)

        for (const edit of sequence) {
          const nextA = applyEdit(mask, a, edit)
          const nextB = applyEdit(list, b, edit)

          expect(plain(nextB)).toEqual(plain(nextA))
          expect(nextB === b).toBe(nextA === a)
          a = nextA
          b = nextB
        }
      }),
      { numRuns: 1500 }
    )
  })

  it('X2 to X4 every regexp edit keeps raw accepted, formatted equal to raw and the selection in bounds', () => {
    const mask = regexpMask({ accept: /[0-9a]{0,6}/, complete: /[0-9a]{6}/ })

    fc.assert(
      fc.property(EDITS, sequence => {
        let state = createState(mask)

        for (const edit of sequence) {
          state = applyEdit(mask, state, edit)
          expect(/^[0-9a]{0,6}$/.test(state.raw)).toBe(true)
          expect(state.formatted).toBe(state.raw)
          expect(state.selection.start).toBeLessThanOrEqual(state.selection.end)
          expect(state.selection.end).toBeLessThanOrEqual(state.raw.length)
          expect(state.complete).toBe(state.raw.length === 6)
        }
      }),
      { numRuns: 1000 }
    )
  })
})
