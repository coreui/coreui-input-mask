import { runInNewContext } from 'node:vm'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
 applyEdit, compileMask, createState, createStateFromRaw, format, unformat
} from '../../src/index.ts'
import type { Edit, Mask, MaskState } from '../../src/index.ts'
import { createStateFromFormatted, rawIndex } from '../../src/state.ts'

const PHONE = compileMask('+48 000 000 000')

const at = (mask: Mask, text: string, start: number, end = start): MaskState =>
  applyEdit(mask, createState(mask, text), { type: 'select', start, end })

const run = (mask: Mask, text: string, start: number, end: number, edit: Edit) => {
  const state = applyEdit(mask, at(mask, text, start, end), edit)

  return [state.formatted, state.selection.start, state.selection.end]
}

const press = (mask: Mask, keys: string, from = '') => {
  let state = createState(mask, from)
  let refused = ''

  for (const key of keys) {
    const next = applyEdit(
      mask,
      state,
      key === '⌫' ? { type: 'deleteBackward' } : { type: 'insert', text: key }
    )

    refused += next === state ? key : ''
    state = next
  }

  return { ...state, refused }
}

describe('pattern', () => {
  it('P1 adds a token with a transform that runs before the test', () => {
    const mask = compileMask('AA-00', {
      tokens: { A: { test: /[A-Z]/, transform: char => char.toUpperCase() } }
    })

    expect(format('ab12', mask)).toBe('AB-12')
  })

  it('P1 replaces a built-in token', () => {
    expect(format('819', compileMask('00', { tokens: { 0: /[0-7]/ } }))).toBe('1')
  })

  it('G1 reads an empty placeholder as no guide', () => {
    expect(format('1', compileMask('00/00', { maskPlaceholder: '' }))).toBe('1')
  })

  it('P1 strips the g and y flags so a token keeps no lastIndex', () => {
    const mask = compileMask('XXX', { tokens: { X: /\d/gy } })

    expect(format('123', mask)).toBe('123')
    expect(format('123', mask)).toBe('123')
  })

  it('P1 rejects a transform result that is not one code point', () => {
    const mask = compileMask('AA', {
      tokens: { A: { test: /./su, transform: char => char.toUpperCase() } }
    })

    expect(format('ßa', mask)).toBe('A')
  })

  it('P1 accepts a token definition from another realm', () => {
    const foreign = runInNewContext('/A/') as RegExp

    expect(format('A', compileMask('X', { tokens: { X: foreign } }))).toBe('A')
  })

  it('P2 does not accept half of a surrogate pair', () => {
    expect(format('\u{D83D}1\u{DE00}', compileMask('XXX', { tokens: { X: /^.$/ } }))).toBe('1')
  })

  it('P2 accepts one code point per token, also outside the BMP', () => {
    expect(format('𐐀b', 'aa')).toBe('𐐀b')
  })

  it('P3 throws for a pattern with no token and for an unfinished escape', () => {
    expect(() => compileMask('+48')).toThrow(TypeError)
    expect(() => compileMask('00\\')).toThrow(TypeError)
  })

  it('P3 reads a backslash as the escape even when it is a token key', () => {
    expect(() => compileMask('0\\', { tokens: { '\\': /\d/ } })).toThrow(TypeError)
  })

  it('P3 reads an escaped token character as a literal', () => {
    expect(format('12', '\\0-00')).toBe('0-12')
  })
})

describe('state', () => {
  it('S2 shows a literal only when a filled slot follows it', () => {
    expect(format('', PHONE)).toBe('')
    expect(format('1', PHONE)).toBe('+48 1')
    expect(format('123', PHONE)).toBe('+48 123')
    expect(format('1234', PHONE)).toBe('+48 123 4')
  })

  it('S2 shows the literals after the last slot when that slot is filled', () => {
    expect(format('12', '00 kg')).toBe('12 kg')
    expect(format('1', '00 kg')).toBe('1')
  })

  it('S2 reports complete when every slot is filled', () => {
    expect(createState(PHONE, '12345678').complete).toBe(false)
    expect(createState(PHONE, '123456789').complete).toBe(true)
  })

  it('R1 builds the state of a raw value without reading it as text', () => {
    expect(createStateFromRaw(PHONE, '48123456789').formatted).toBe('+48 481 234 567')
    expect(createState(PHONE, '48123456789').formatted).toBe('+48 123 456 789')
    expect(createStateFromRaw(PHONE, '12x3').raw).toBe('123')
    expect(
      createStateFromRaw(PHONE, '123', { start: 5, end: 6, direction: 'forward' }).selection
    ).toEqual({ start: 5, end: 6, direction: 'forward' })
  })
})

describe('readers', () => {
  it('R1 reads one typed character as data, never as a literal', () => {
    expect(run(PHONE, '', 0, 0, { type: 'insert', text: '4' })).toEqual(['+48 4', 5, 5])
  })

  it.each([
    ['+48 123 456 789'],
    ['+48123456789'],
    ['48123456789'],
    ['123456789'],
    ['tel:+48 123 456 789'],
    ['(+48) 123-456-789']
  ])('R3 reads %s as 123456789', text => {
    expect(unformat(format(text, PHONE), PHONE)).toBe('123456789')
  })

  it('R3 reads text made only of accepted characters that fits the free slots as data', () => {
    expect(format('812345678', PHONE)).toBe('+48 812 345 678')
    expect(format('481234567', PHONE)).toBe('+48 481 234 567')
    expect(format('48', PHONE)).toBe('+48 48')
  })

  it('R2 does not match a literal that stands before the selection', () => {
    expect(run(compileMask('0400'), '123', 2, 4, { type: 'paste', text: '45' })).toEqual([
      '1445',
      4,
      4
    ])
  })

  it('R2 does not match a literal that stands before the selection when the text holds noise', () => {
    expect(run(compileMask('0400'), '123', 2, 4, { type: 'paste', text: '4-5' })).toEqual([
      '1445',
      4,
      4
    ])
  })

  it('R2 counts the literals left of the selection in code points', () => {
    expect(run(compileMask('😀400'), '12', 2, 5, { type: 'paste', text: '4-5' })).toEqual([
      '😀45',
      4,
      4
    ])
  })

  it('D4 puts the caret of a whole-value read before a surrogate pair it stands in', () => {
    const state = createStateFromFormatted(compileMask('X', { tokens: { X: /./u } }), '😀', 1)

    expect([state.raw, state.selection.start]).toEqual(['😀', 0])
  })

  it('R3 reads a typed insertion longer than one code point as text', () => {
    expect(run(PHONE, '', 0, 0, { type: 'insert', text: '+48 123' })).toEqual(['+48 123', 7, 7])
  })
})

describe('edits', () => {
  it('E1 keeps the longest prefix of the inserted text that leaves the tail in place', () => {
    expect(run(PHONE, '1234567', 4, 4, { type: 'paste', text: '999' })).toEqual([
      '+48 991 234 567',
      6,
      6
    ])
    expect(run(compileMask('0a0'), '1', 0, 0, { type: 'paste', text: '2B' })).toEqual(['2B1', 2, 2])
  })

  it('E2 rejects a character the slot does not accept and keeps the selection', () => {
    const state = at(PHONE, '123456789', 4, 7)

    expect(applyEdit(PHONE, state, { type: 'insert', text: 'x' })).toBe(state)
  })

  it('E2 rejects an insertion into a full mask', () => {
    const state = at(PHONE, '123456789', 5)

    expect(applyEdit(PHONE, state, { type: 'insert', text: '0' })).toBe(state)
  })

  it('E2 rejects an insertion that would move the tail into slots that do not accept it', () => {
    const mask = compileMask('00aa')
    const state = at(mask, '12AB', 0, 2)

    expect(applyEdit(mask, state, { type: 'insert', text: '9' })).toBe(state)
  })

  it('E3 puts the caret right after the last inserted character', () => {
    expect(run(PHONE, '123456', 7, 7, { type: 'insert', text: '9' })).toEqual([
      '+48 123 945 6',
      9,
      9
    ])
  })

  it('E4 removes the token characters of a range and collapses to its start', () => {
    expect(run(PHONE, '123456789', 5, 9, { type: 'deleteBackward' })).toEqual(['+48 156 789', 5, 5])
    expect(run(PHONE, '123456789', 0, 15, { type: 'deleteForward' })).toEqual(['', 0, 0])
  })

  it('E5 removes nothing when only literals are selected', () => {
    expect(run(PHONE, '123456789', 7, 8, { type: 'deleteBackward' })).toEqual([
      '+48 123 456 789',
      7,
      7
    ])
  })

  const table: Array<[number, string, number, string, number]> = [
    [0, '+48 123 456 789', 0, '+48 234 567 89', 0],
    [4, '+48 123 456 789', 4, '+48 234 567 89', 4],
    [5, '+48 234 567 89', 4, '+48 134 567 89', 5],
    [6, '+48 134 567 89', 5, '+48 124 567 89', 6],
    [7, '+48 124 567 89', 6, '+48 123 567 89', 7],
    [8, '+48 124 567 89', 6, '+48 123 567 89', 8],
    [9, '+48 123 567 89', 8, '+48 123 467 89', 9],
    [10, '+48 123 467 89', 9, '+48 123 457 89', 10],
    [11, '+48 123 457 89', 10, '+48 123 456 89', 11],
    [12, '+48 123 457 89', 10, '+48 123 456 89', 12],
    [13, '+48 123 456 89', 12, '+48 123 456 79', 13],
    [14, '+48 123 456 79', 13, '+48 123 456 78', 14],
    [15, '+48 123 456 78', 14, '+48 123 456 789', 15]
  ]

  it.each(table)(
    'E6 E7 caret at %i: Backspace gives %s|%i, Delete gives %s|%i',
    (caret, back, backCaret, forward, forwardCaret) => {
      expect(run(PHONE, '123456789', caret, caret, { type: 'deleteBackward' })).toEqual([
        back,
        backCaret,
        backCaret
      ])
      expect(run(PHONE, '123456789', caret, caret, { type: 'deleteForward' })).toEqual([
        forward,
        forwardCaret,
        forwardCaret
      ])
    }
  )

  it('E7 treats a caret inside a surrogate pair as standing before the pair', () => {
    expect(run(compileMask('aa'), '𐐀B', 1, 1, { type: 'deleteForward' })).toEqual(['B', 0, 0])
  })

  it('E7 treats a caret inside a literal surrogate pair as standing before the pair', () => {
    expect(run(compileMask('😀00'), '12', 1, 1, { type: 'deleteForward' })).toEqual(['😀2', 0, 0])
  })

  it('E8 rejects a removal that would move the tail into slots that do not accept it', () => {
    const mask = compileMask('00aa')
    const state = at(mask, '12AB', 2)

    expect(applyEdit(mask, state, { type: 'deleteBackward' })).toBe(state)
    expect(run(mask, '12AB', 1, 4, { type: 'deleteBackward' })).toEqual(['1', 1, 1])
  })

  it('E9 clamps and orders a selection', () => {
    const state = applyEdit(PHONE, createState(PHONE, '123'), {
      type: 'select',
      start: 99,
      end: -1
    })

    expect(state.selection).toEqual({ start: 0, end: 7, direction: 'none' })
  })
})

describe('placeholder', () => {
  const DATE = compileMask('00/00/0000', { maskPlaceholder: '_' })

  it('G1 uses one character for every empty slot, or one per pattern character', () => {
    expect(format('123', DATE)).toBe('12/3_/____')
    expect(format('123', compileMask('00/00/0000', { maskPlaceholder: 'dd/mm/yyyy' }))).toBe(
      '12/3m/yyyy'
    )
    expect(format('1', compileMask('0\\0-0', { maskPlaceholder: 'a0-b' }))).toBe('10-b')
  })

  it('G1 throws for a placeholder that is neither one character nor as long as the pattern', () => {
    expect(() => compileMask('00/00/0000', { maskPlaceholder: 'dd/mm' })).toThrow(TypeError)
    expect(() => compileMask('0\\0-0', { maskPlaceholder: 'a\\0-b' })).toThrow(TypeError)
  })

  it('G2 throws for a placeholder character its slot accepts', () => {
    expect(() => compileMask('0000 0000', { maskPlaceholder: '0' })).toThrow(TypeError)
    expect(() => compileMask('00 aa', { maskPlaceholder: '__ _x' })).toThrow(TypeError)
    expect(() => compileMask('00 aa', { maskPlaceholder: 'xx __' })).toThrow(TypeError)
    expect(() => compileMask('00aa', { maskPlaceholder: '__01' })).toThrow(TypeError)
    expect(() => compileMask('00 aa', { maskPlaceholder: '## __' })).not.toThrow()
  })

  it('G3 shows the guide only when something is typed and drops it when the mask is complete', () => {
    expect(format('', DATE)).toBe('')
    expect(format('1', DATE)).toBe('1_/__/____')
    expect(format('12345678', DATE)).toBe('12/34/5678')
    expect(format('1', compileMask('00 kg', { maskPlaceholder: '_' }))).toBe('1_ kg')
  })

  it('G5 reads its own partly filled value back, also when a fixed character further on is one a slot accepts', () => {
    const weight = compileMask('aa 00 kg', { maskPlaceholder: '_' })
    const code = compileMask('0040', { maskPlaceholder: '_' })

    expect(format('b', weight)).toBe('b_ __ kg')
    expect(unformat('b_ __ kg', weight)).toBe('b')
    expect(unformat('1_4_', code)).toBe('1')
    expect(unformat('1_42_', code)).toBe('12')
  })

  it('G4 keeps the selection out of the guide', () => {
    const state = applyEdit(DATE, createState(DATE, '123'), { type: 'select', start: 2, end: 10 })

    expect(createState(DATE, '123').selection).toEqual({ start: 4, end: 4, direction: 'none' })
    expect(state.selection).toEqual({ start: 2, end: 4, direction: 'none' })
    expect(at(DATE, '12', 0, 10).selection).toEqual({ start: 0, end: 3, direction: 'none' })
  })

  it('G5 stores a character found after an empty slot only when the next free slot accepts it', () => {
    const mask = compileMask('0-a0', { maskPlaceholder: '_' })

    expect(unformat('1-_5', mask)).toBe('1')
    expect(unformat('1-_x', mask)).toBe('1x')
  })

  it('G4 a value without a caret puts it at the end, before the next empty slot of a guide', () => {
    expect(createState(compileMask('00 kg'), '12').selection).toMatchObject({ start: 5, end: 5 })
    expect(createState(compileMask('00/00', { maskPlaceholder: '_' }), '12').selection).toMatchObject({
      start: 3,
      end: 3
    })
  })

  it('G5 applies edits at the end of the filled part and never reads the guide as data', () => {
    expect(run(DATE, '123', 10, 10, { type: 'insert', text: '4' })).toEqual(['12/34/____', 5, 5])
    expect(run(DATE, '123', 10, 10, { type: 'deleteBackward' })).toEqual(['12/__/____', 3, 3])
    expect(run(DATE, '123', 4, 4, { type: 'deleteForward' })).toEqual(['12/3_/____', 4, 4])
    expect(run(DATE, '1', 0, 10, { type: 'deleteBackward' })).toEqual(['', 0, 0])
    expect(unformat('12/3_/____', DATE)).toBe('123')
    expect(format('12/3_/____', DATE)).toBe('12/3_/____')
  })
})

describe('selection', () => {
  it('E9 reads a selection offset that is not a number as 0', () => {
    const mask = compileMask('00')
    const state = applyEdit(mask, createState(mask, '12'), {
      type: 'select',
      start: NaN,
      end: 1
    })

    expect(state.selection).toEqual({ start: 0, end: 1, direction: 'none' })
  })
})

describe('typed literals', () => {
  it.each([
    ['+48 000 000 000', '+48 123 456 789', '+48 123 456 789'],
    ['+48 000 000 000', '+48123456789', '+48 123 456 789'],
    ['+48 000 000 000', '+48481234567', '+48 481 234 567'],
    ['+48 000 000 000', '+41', '+48 41'],
    ['+48 000 000 000', '+812', '+48 812'],
    ['+48000 000', '+41', '+4841'],
    ['+48000 000', '+48123', '+48123'],
    ['+1 (000) 000-0000', '+1 (555) 123-4567', '+1 (555) 123-4567'],
    ['+1 (000) 000-0000', '(555) 123-4567', '+1 (555) 123-4567'],
    ['+38\\0 00 000 00 00', '+380 67 123 45 67', '+380 67 123 45 67'],
    ['00-7-00', '12-7-34', '12-7-34'],
    ['00-7-00', '12-34', '12-7-34'],
    ['00-7-00', '12-73', '12-7-3'],
    ['00/00/0000', '12/31/2026', '12/31/2026'],
    ['0000 0000', '1234 5678', '1234 5678'],
    ['(000)', '(123)', '(123)'],
    ['00 kg', '12 kg', '12 kg']
  ])('E1a typing into %s the text %s shows %s and refuses nothing', (pattern, keys, shown) => {
    const { formatted, refused } = press(compileMask(pattern), keys)

    expect([formatted, refused]).toEqual([shown, ''])
  })

  it('S6 shows the prefix as it is typed and keeps it out of raw', () => {
    const texts = ['+', '+4', '+48', '+48 ']

    for (const [index, text] of texts.entries()) {
      const state = press(PHONE, '+48 '.slice(0, index + 1))

      expect([state.formatted, state.raw, state.complete]).toEqual([text, '', false])
      expect(state.selection.start).toBe(text.length)
    }

    expect(press(compileMask('00/00'), '12/')).toMatchObject({ formatted: '12/', raw: '12' })
  })

  it('E1a reads a first character the slot accepts as data, also when it equals the prefix', () => {
    expect(press(PHONE, '4').formatted).toBe('+48 4')
    expect(press(PHONE, '481234567').formatted).toBe('+48 481 234 567')
    expect(press(compileMask('ID-aa'), 'ID-XY')).toMatchObject({ formatted: 'ID-ID', refused: '-XY' })
  })

  it.each([
    ['812 345 678', '+48 812 345 678'],
    ['412 345 678', '+48 412 345 678'],
    ['85-123-45-67', '+48 851 234 567'],
    ['+41 123 456 789', '+48 411 234 567'],
    ['481 234 567 8', '+48 123 456 78'],
    [' +48 123 456 789', '+48 123 456 789'],
    [' 48 123 456 789', '+48 123 456 789']
  ])('R2a keeps the digits of %j that are not the whole prefix', (text, shown) => {
    expect(format(text, PHONE)).toBe(shown)
  })

  it('R1 R3 reads a text that is all data without matching literals the slot accepts', () => {
    const mask = compileMask('00-7-00')

    expect(createStateFromRaw(mask, '1273').raw).toBe('1273')
    expect(createState(mask, '1273').raw).toBe('1273')
    expect(createState(mask, '12-73').raw).toBe('123')
  })

  it('R2a matches the group the text goes on with, not only the nearest one', () => {
    const uk = compileMask('+44 (\\0) 00 0000 0000')

    expect(format('020 7946 0958', uk)).toBe('+44 (0) 20 7946 0958')
    expect(format('+44 (0) 20 7946 0958', uk)).toBe('+44 (0) 20 7946 0958')
    expect(format('+44 20 7946 0958', uk)).toBe('+44 (0) 20 7946 0958')
    expect(press(uk, '+44 (0) 20').formatted).toBe('+44 (0) 20')
  })

  it('R2b does not let a space pass over literals the slot accepts', () => {
    expect(press(PHONE, ' +48 1')).toMatchObject({ formatted: '+48 1', refused: ' ' })
    expect(format(' (555) 123-4567', '+1 (000) 000-0000')).toBe('+1 (555) 123-4567')
  })

  it.each(['+', '+4', '+48', '+48 '])('E1a starts the literals over when the text brings its own prefix after %j', typed => {
    const pasted = applyEdit(PHONE, press(PHONE, typed), { type: 'paste', text: '+48 123 456 789' })

    expect(pasted.formatted).toBe('+48 123 456 789')
  })

  it('E1a goes on to a literal that comes twice before the slot', () => {
    expect(press(compileMask('00-7-00'), '12-7-')).toMatchObject({ formatted: '12-7-', refused: '' })
    expect(press(compileMask('00-7-00'), '12--34')).toMatchObject({ formatted: '12-7-34', refused: '' })
  })

  it.each([
    [PHONE, '+48 ', '+'],
    [PHONE, '+48', '+'],
    [compileMask('00-7-00'), '12-7-', '-']
  ])('E1a E10 refuses the first literal typed again after the typed ones', (mask, keys, again) => {
    expect(press(mask, keys + again)).toMatchObject({
      formatted: keys,
      selection: { start: keys.length, end: keys.length },
      refused: again
    })
  })

  it('E1a E2 a prefix pasted again after itself changes nothing, and over a selection cuts it', () => {
    const typed = press(PHONE, '+4')
    const range = applyEdit(PHONE, press(PHONE, '+48 '), { type: 'select', start: 2, end: 4 })

    expect(applyEdit(PHONE, typed, { type: 'paste', text: '+4' })).toBe(typed)
    expect(applyEdit(PHONE, range, { type: 'paste', text: '+4' })).toMatchObject({
      formatted: '+4',
      selection: { start: 2, end: 2 }
    })
  })

  it.each([
    ['00-7-00', '-', 3],
    ['00 / 00', ' ', 4]
  ])('E10 moves the caret in %s past a %j that comes again right of it', (pattern, text, caret) => {
    const mask = compileMask(pattern)
    const before = at(mask, '1234', caret)

    expect(applyEdit(mask, before, { type: 'insert', text })).toMatchObject({
      formatted: before.formatted,
      selection: { start: 5, end: 5 }
    })
  })

  it('E10 refuses a literal that already stands left of the caret', () => {
    const before = at(PHONE, '123', 3)

    expect(applyEdit(PHONE, before, { type: 'insert', text: '+' })).toBe(before)
    expect(applyEdit(PHONE, before, { type: 'paste', text: '+4' })).toBe(before)
  })

  it('E1a replaces a selected number and the prefix typed over it', () => {
    const state = applyEdit(PHONE, at(PHONE, '123', 4, 7), { type: 'paste', text: '+48 555' })

    expect(state.formatted).toBe('+48 555')
  })

  it('R4 keeps a text of literals alone and nothing of a text with other characters', () => {
    expect(createState(PHONE, '+48')).toMatchObject({ formatted: '+48', raw: '', complete: false })
    expect(createState(PHONE, '+48', 2).selection).toEqual({ start: 2, end: 2, direction: 'none' })
    expect(createState(PHONE, ' ').formatted).toBe('')
    expect(createState(PHONE, '+48 ', 4).selection.start).toBe(4)
    expect(createState(PHONE, '48').formatted).toBe('+48 48')
    expect(format('(___) ___', '(000) 000')).toBe('')
    expect(format('+x', PHONE)).toBe('')
    expect(format('12/', '00/00')).toBe('12')
    expect(createStateFromRaw(PHONE, '+48').formatted).toBe('+48 48')
  })

  it('E10 shows the literals the user typed and no others', () => {
    const us = compileMask('+1 (000) 000-0000')

    expect(press(us, '(').formatted).toBe('(')
    expect(press(us, '(5').formatted).toBe('+1 (5')
    expect(press(PHONE, '+x')).toMatchObject({ formatted: '+', refused: 'x' })
    expect(press(PHONE, '++')).toMatchObject({ formatted: '+', refused: '+' })
  })

  it('R1 reads a digit typed into the prefix before other digits as data', () => {
    expect(run(PHONE, '123', 2, 2, { type: 'insert', text: '8' })).toEqual(['+48 812 3', 5, 5])
    expect(run(PHONE, '123', 1, 1, { type: 'insert', text: '4' })).toEqual(['+48 412 3', 5, 5])
  })

  it('E10 moves the caret over a literal that stands before other characters', () => {
    const mask = compileMask('00/00/0000')
    const moved = applyEdit(mask, at(mask, '1234', 2), { type: 'insert', text: '/' })

    expect([moved.formatted, moved.selection.start]).toEqual(['12/34', 3])
    expect(applyEdit(mask, { ...press(mask, '12/31/'), selection: { start: 2, end: 2, direction: 'none' } }, { type: 'insert', text: '/' })).toMatchObject({ formatted: '12/31/', selection: { start: 3 } })
    expect(applyEdit(mask, moved, { type: 'insert', text: '/' })).toBe(moved)
  })

  it('E10 moves the caret over the literals that end the mask', () => {
    const mask = compileMask('(00)')
    const closed = applyEdit(mask, at(mask, '12', 3), { type: 'insert', text: ')' })

    expect([closed.formatted, closed.selection.start]).toEqual(['(12)', 4])
    expect(applyEdit(mask, closed, { type: 'insert', text: ')' })).toBe(closed)
  })

  it('E10 G4 moves the caret over a literal the guide shows', () => {
    const mask = compileMask('00/00', { maskPlaceholder: '_' })
    const next = applyEdit(mask, createState(mask, '12'), { type: 'insert', text: '/' })

    expect([next.formatted, next.selection.start]).toEqual(['12/__', 3])
    expect(applyEdit(mask, next, { type: 'insert', text: '/' })).toBe(next)
    expect(press(compileMask('+48 000', { maskPlaceholder: '_' }), '+4').formatted).toBe('+4')
  })

  it('E1a reads a century typed into the guide as the one the mask shows', () => {
    const mask = compileMask('00/2\\000', { maskPlaceholder: '_' })

    expect(press(mask, '12/2026')).toMatchObject({ formatted: '12/2026', refused: '' })
    expect(press(mask, '12/26').formatted).toBe('12/2026')
    expect(press(mask, '1226').formatted).toBe('12/2026')
  })

  it('G5 reads a guide of a character the mask also shows back as it was', () => {
    const mask = compileMask('00-00-2\\000', { maskPlaceholder: '-' })

    expect(format(format('12', mask), mask)).toBe('12----20--')
  })

  it('R2 reads a long text in one pass', () => {
    const text = `123456789${'x'.repeat(200_000)}`
    const start = performance.now()

    expect(format(text, PHONE)).toBe('+48 123 456 789')
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('E10 replaces a selection that ends the value and refuses one with characters after it', () => {
    const all = at(PHONE, '123', 0, 7)

    expect(applyEdit(PHONE, all, { type: 'insert', text: '+' })).toMatchObject({
      formatted: '+',
      raw: ''
    })

    const mask = compileMask('00/00')
    const middle = at(mask, '1234', 2, 4)

    expect(applyEdit(mask, middle, { type: 'insert', text: '/' })).toBe(middle)
  })

  it('E11 removes typed literals one at a time and all at once', () => {
    expect(press(PHONE, '+48⌫').formatted).toBe('+4')
    expect(press(PHONE, '+48⌫⌫⌫')).toMatchObject({ formatted: '', refused: '' })
    expect(press(compileMask('00/00'), '12/⌫').formatted).toBe('12')
    expect(press(compileMask('00/00'), '12/⌫⌫').formatted).toBe('1')

    const typed = press(PHONE, '+48 ')
    const pick = (start: number, end = start) =>
      applyEdit(PHONE, typed, { type: 'select', start, end })

    expect(applyEdit(PHONE, pick(0, 4), { type: 'deleteBackward' }).formatted).toBe('')
    expect(applyEdit(PHONE, pick(1, 2), { type: 'deleteForward' }).formatted).toBe('+')
    expect(applyEdit(PHONE, pick(2), { type: 'deleteForward' }).formatted).toBe('+4')
    expect(applyEdit(PHONE, pick(4), { type: 'deleteForward' })).toBe(typed)
  })

  it('E11 drops them with a removed character', () => {
    const mask = compileMask('00/00')
    const typed = applyEdit(mask, press(mask, '12/'), { type: 'select', start: 1, end: 3 })

    expect(applyEdit(mask, typed, { type: 'deleteBackward' }).formatted).toBe('1')
  })

  it('E1a E10 keeps the typed literals right of the caret only when the typed one leads to them', () => {
    const typed = applyEdit(PHONE, press(PHONE, '+48 '), { type: 'select', start: 1, end: 1 })

    expect(applyEdit(PHONE, typed, { type: 'insert', text: '5' }).formatted).toBe('+48 5')
    expect(applyEdit(PHONE, typed, { type: 'insert', text: '4' })).toMatchObject({
      formatted: '+48 ',
      selection: { start: 2, end: 2 }
    })

    const national = compileMask('+1 (000) 000')
    const before = applyEdit(national, press(national, '+1 ('), { type: 'select', start: 0, end: 0 })

    expect(applyEdit(national, before, { type: 'insert', text: '(' }).formatted).toBe('(')
  })

  it('E1a E10 types over selected typed literals', () => {
    const pick = (start: number, end: number) =>
      applyEdit(PHONE, press(PHONE, '+48'), { type: 'select', start, end })

    const over = pick(1, 3)

    expect(applyEdit(PHONE, over, { type: 'insert', text: '+' })).toBe(over)
    expect(applyEdit(PHONE, over, { type: 'insert', text: '4' })).toMatchObject({
      formatted: '+4',
      selection: { start: 2, end: 2 }
    })
    expect(applyEdit(PHONE, pick(0, 3), { type: 'insert', text: '+' }).formatted).toBe('+')

    for (const state of [pick(0, 3), pick(1, 3), pick(3, 3)]) {
      expect(applyEdit(PHONE, state, { type: 'paste', text: '' })).toBe(state)
    }
  })

  it('E1a E2 refuses a character that is neither a literal nor data, and keeps the typed ones as they are', () => {
    for (const key of ['x', ' ', '-']) {
      expect(press(PHONE, `+4${key}`)).toMatchObject({ formatted: '+4', raw: '', refused: key })
    }

    expect(press(PHONE, '+4x8 123')).toMatchObject({ formatted: '+48 123', refused: 'x' })
  })

  it('E1a joins only literals that stand after the last filled slot', () => {
    const mask = compileMask('0-7-0/0/0')
    const before = applyEdit(mask, press(mask, '1-7-2/'), { type: 'select', start: 2, end: 2 })

    expect(applyEdit(mask, before, { type: 'insert', text: '7' }).raw).toBe('172')
  })

  it('E1a reads no literal the guide only shows as data', () => {
    const account = compileMask('PL00123400000000000000000000', { maskPlaceholder: '_' })
    const end = applyEdit(account, createState(account, '56'), { type: 'select', start: 28, end: 28 })

    expect(press(account, '56').formatted).toBe('PL561234____________________')
    expect(applyEdit(account, end, { type: 'insert', text: '9' })).toMatchObject({
      raw: '569',
      selection: { start: 9, end: 9 }
    })
    expect(applyEdit(account, end, { type: 'paste', text: '98765432109876543210' }).raw).toBe('5698765432109876543210')
    expect(applyEdit(account, end, { type: 'paste', text: '' })).toBe(end)

    const filled = applyEdit(account, end, { type: 'select', start: 4, end: 4 })

    expect(applyEdit(account, filled, { type: 'paste', text: '' })).toBe(filled)
  })

  it('G4 reads a text pasted into the guide as one pasted after the filled part', () => {
    const mask = compileMask('00/00/2\\000', { maskPlaceholder: '_' })

    for (const offset of [5, 6, 7, 8, 10]) {
      const inside = applyEdit(mask, createState(mask, '1231'), { type: 'select', start: offset, end: offset })

      expect(applyEdit(mask, inside, { type: 'paste', text: '2026' }).formatted).toBe('12/31/2026')
      expect(applyEdit(mask, inside, { type: 'paste', text: '26' }).formatted).toBe('12/31/2026')
    }
  })

  it('G5 reads the empty part of the guide pasted after the filled one as empty', () => {
    const mask = compileMask('00/00/2\\000', { maskPlaceholder: '_' })

    for (const [raw, rest] of [['12', '/__/20__'], ['123', '_/20__'], ['1231', '/20__'], ['1231', '/__/20__']] as const) {
      const state = createState(mask, raw)

      expect(applyEdit(mask, state, { type: 'paste', text: rest }).formatted).toBe(state.formatted)
    }
  })

  it('G5 R2b counts a leading space as noise when the guide is a space', () => {
    const mask = compileMask('+48 000 000 000', { maskPlaceholder: ' ' })

    expect(createState(mask, ' +48 123 456 789').raw).toBe('123456789')
    expect(createState(mask, format('12', mask)).raw).toBe('12')
  })

  it('R2a ends for a token whose transform makes a character of an empty text', () => {
    const mask = compileMask('-XX', { tokens: { X: { test: /x/, transform: () => 'x' } } })

    expect(format('ab', mask)).toBe('-xx')
  })
})

const MASKS = [
  '+48 000 000 000',
  '00/00/0000',
  'aa 0000',
  '0400',
  '(000) 000-0000',
  '**-**',
  '00 kg',
  '00/00/0000|_',
  '+48 000 000 000|_',
  'aa 00 kg|__ ## kg'
]
const parse = (entry: string) => entry.split('|') as [string, string | undefined]
const compile = (entry: string) =>
  compileMask(parse(entry)[0], { maskPlaceholder: parse(entry)[1] })
const TEXT = fc.string({ unit: fc.constantFrom(...'0123456789ab+/ -()x𐐀'), maxLength: 20 })
const TOKENS = new Set(['0', 'a', '*'])

const canonical = (entry: string, raw: string, withGuide = true) => {
  const [pattern, placeholder] = parse(entry)
  const chars = [...raw]
  const guide = withGuide && chars.length > 0 ? [...(placeholder ?? '')] : []
  const slots = [...pattern].filter(char => TOKENS.has(char)).length
  let formatted = ''
  let pending = ''
  let index = 0

  for (const [position, char] of [...pattern].entries()) {
    if (!TOKENS.has(char)) {
      pending += char
    } else if (index < chars.length) {
      formatted += pending + chars[index++]
      pending = ''
    } else if (guide.length > 0) {
      formatted += pending + (guide.length > 1 ? guide[position] : guide[0])
      pending = ''
    }
  }

  return chars.length === slots || guide.length > 0 ? formatted + pending : formatted
}

const literalsBefore = (entry: string, slot: number) => {
  const chars = [...parse(entry)[0]]
  const slots = chars.flatMap((char, index) => (TOKENS.has(char) ? [index] : []))

  return slot < slots.length ? chars.slice((slots[slot - 1] ?? -1) + 1, slots[slot]).join('') : ''
}

const typedIn = (entry: string, state: MaskState) => {
  const shown = canonical(entry, state.raw)
  const typed = state.formatted.slice(shown.length)

  expect(state.formatted.startsWith(shown)).toBe(true)
  const literals = [...literalsBefore(entry, [...state.raw].length)]

  for (const char of typed) {
    expect(literals).toContain(char)
    literals.splice(0, literals.indexOf(char) + 1)
  }

  return typed
}

const edits = fc.array(
  fc.oneof(
    fc.record({ type: fc.constant('insert' as const), text: TEXT }),
    fc.record({ type: fc.constant('paste' as const), text: TEXT }),
    fc.constant({ type: 'deleteBackward' as const }),
    fc.constant({ type: 'deleteForward' as const }),
    fc.record({ type: fc.constant('select' as const), start: fc.nat(20), end: fc.nat(20) })
  ),
  { maxLength: 30 }
)

const sequences = (
  check: (mask: Mask, pattern: string, state: MaskState, edit: Edit, next: MaskState) => void
) => {
  fc.assert(
    fc.property(fc.constantFrom(...MASKS), edits, (pattern, sequence) => {
      const mask = compile(pattern)
      let state = createState(mask)

      for (const edit of sequence) {
        const next = applyEdit(mask, state, edit)

        check(mask, pattern, state, edit, next)
        state = next
      }
    }),
    { numRuns: 2000 }
  )
}

describe('properties', () => {
  it('S1 S2 S3 S6 every edit keeps raw in its slots, formatted derived from raw and typed literals, and the selection in bounds', () => {
    sequences((mask, pattern, state, edit, next) => {
      const typed = typedIn(pattern, next)

      expect(next.selection.start).toBeGreaterThanOrEqual(0)
      expect(next.selection.start).toBeLessThanOrEqual(next.selection.end)
      expect(next.selection.end).toBeLessThanOrEqual(
        next.complete ?
          next.formatted.length :
          canonical(pattern, next.raw, false).length +
            (next.formatted === canonical(pattern, next.raw) ?
              literalsBefore(pattern, [...next.raw].length) :
              typed
            ).length
      )
      expect(next.raw && parse(pattern)[1] ? typed : '').toBe('')
      expect(unformat(next.formatted, mask)).toBe(next.raw)
      expect(next.complete).toBe([...next.raw].length === mask.tokens.length)

      if (
        next.formatted === state.formatted &&
        next.selection.start === state.selection.start &&
        next.selection.end === state.selection.end
      ) {
        expect(next).toBe(state)
      }
    })
  })

  it('E1 E8 an edit changes only the characters of the selection or the one next to the caret', () => {
    sequences((mask, pattern, state, edit, next) => {
      if (edit.type === 'select') {
        expect(next.raw).toBe(state.raw)

        return
      }

      if (next.raw === state.raw) {
        return
      }

      const before = [...state.raw]
      const after = [...next.raw]
      const i = rawIndex(mask, state.raw, state.selection.start)
      const j = rawIndex(mask, state.raw, state.selection.end)
      const head = before.slice(0, i).join('')
      const tail = before.slice(j).join('')

      if (edit.type === 'insert' || edit.type === 'paste') {
        expect(next.raw.startsWith(head)).toBe(true)
        expect(next.raw.endsWith(tail)).toBe(true)

        if (typedIn(pattern, next) === '') {
          expect(after.length).toBeGreaterThan(before.length - (j - i))
        }
      } else if (i < j) {
        expect(next.raw).toBe(head + tail)
      } else if (edit.type === 'deleteBackward') {
        expect(next.raw).toBe(before.slice(0, i - 1).join('') + tail)
      } else {
        expect(next.raw).toBe(head + before.slice(i + 1).join(''))
      }
    })
  })

  it('format is idempotent on its own output', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...MASKS.filter(pattern => pattern !== '0400')),
        TEXT,
        (pattern, text) => {
          const mask = compile(pattern)
          const state = createState(mask, text)

          expect(format(state.formatted, mask)).toBe(state.formatted)
          expect(unformat(state.formatted, mask)).toBe(state.raw)
          expect(state.raw === '' ? '' : typedIn(pattern, state)).toBe('')
        }
      ),
      { numRuns: 2000 }
    )
  })

  it('E1a typing the text the mask shows for a value gives that value and refuses nothing', () => {
    const patterns = [
      ...MASKS.filter(pattern => !['0400', '**-**'].includes(pattern) && !pattern.includes('|')),
      '+38\\0 00 000 00 00',
      '00-7-00',
      '00 000 0000 (00)'
    ]

    fc.assert(
      fc.property(fc.constantFrom(...patterns), TEXT, (pattern, text) => {
        const mask = compileMask(pattern)
        const { raw, formatted } = createState(mask, text)
        const typed = press(mask, formatted)

        expect([typed.raw, typed.formatted, typed.refused]).toEqual([raw, formatted, ''])
      }),
      { numRuns: 2000 }
    )
  })
})
