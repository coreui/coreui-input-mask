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
  })

  it('G5 applies edits at the end of the filled part and never reads the guide as data', () => {
    expect(run(DATE, '123', 10, 10, { type: 'insert', text: '4' })).toEqual(['12/34/____', 5, 5])
    expect(run(DATE, '123', 10, 10, { type: 'deleteBackward' })).toEqual(['12/__/____', 2, 2])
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
  it('S1 S2 S3 every edit keeps raw in its slots, formatted derived from raw and the selection in bounds', () => {
    sequences((mask, pattern, state, _edit, next) => {
      expect(next.selection.start).toBeGreaterThanOrEqual(0)
      expect(next.selection.start).toBeLessThanOrEqual(next.selection.end)
      expect(next.selection.end).toBeLessThanOrEqual(
        next.complete ? next.formatted.length : canonical(pattern, next.raw, false).length
      )
      expect(next.formatted).toBe(canonical(pattern, next.raw))
      expect(unformat(next.formatted, mask)).toBe(next.raw)
      expect(next.complete).toBe([...next.raw].length === mask.tokens.length)

      if (
        next.raw === state.raw &&
        next.selection.start === state.selection.start &&
        next.selection.end === state.selection.end
      ) {
        expect(next).toBe(state)
      }
    })
  })

  it('E1 E8 an edit changes only the characters of the selection or the one next to the caret', () => {
    sequences((mask, _pattern, state, edit, next) => {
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
        expect(after.length).toBeGreaterThan(before.length - (j - i))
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
          const formatted = format(text, mask)

          expect(format(formatted, mask)).toBe(formatted)
          expect(formatted).toBe(canonical(pattern, unformat(formatted, mask)))
        }
      ),
      { numRuns: 2000 }
    )
  })
})
