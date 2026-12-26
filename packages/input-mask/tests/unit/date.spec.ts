import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
 applyEdit, compileMask, createState, createStateFromRaw, dateMask, format, unformat
} from '../../src/index.ts'
import type {
 DateMaskOptions, Edit, MaskKind, MaskState
} from '../../src/index.ts'
import { createStateFromFormatted, rawIndex } from '../../src/state.ts'

const DAY = dateMask({ format: 'dd/MM/yyyy' })
const US = dateMask({ format: 'MM/dd/yyyy' })
const ISO = dateMask({ format: 'yyyy-MM-dd' })
const CZECH = dateMask({ format: 'dd. MM. yyyy' })
const TIME = dateMask({ format: 'HH:mm' })
const SECONDS = dateMask({ format: 'HH:mm:ss' })
const BOTH = dateMask({ format: 'dd/MM/yyyy HH:mm' })
const MONTH = dateMask({ format: 'MM/yyyy' })
const SHORT = dateMask({ format: 'dd-MM' })

const shown = ({ formatted, selection: { start, end } }: MaskState) => {
  const picked = formatted.slice(start, end)

  return `${formatted.slice(0, start)}${start === end ? '|' : `[${picked}]`}${formatted.slice(end)}`
}

const select = (start: number, end = start): Edit => ({ type: 'select', start, end })
const insert = (text: string): Edit => ({ type: 'insert', text })
const paste = (text: string): Edit => ({ type: 'paste', text })
const back: Edit = { type: 'deleteBackward' }
const forward: Edit = { type: 'deleteForward' }

const run = (mask: MaskKind, steps: Array<Edit | string> | string, from = createState(mask)) => {
  let state = from

  for (const step of typeof steps === 'string' ? [steps] : steps) {
    for (const edit of typeof step === 'string' ? [...step].map(char => insert(char)) : [step]) {
      state = applyEdit(mask, state, edit)
    }
  }

  return state
}

const typed = (mask: MaskKind, text: string) => shown(run(mask, text))
const pasted = (mask: MaskKind, text: string) => {
  const before = createState(mask)
  const after = applyEdit(mask, before, paste(text))

  return after === before ? 'rejected' : after.formatted
}

const refused = (mask: MaskKind, state: MaskState, edit: Edit) => applyEdit(mask, state, edit) === state

describe('date options', () => {
  it('T1 makes a read-only kind of type date, version 1', () => {
    expect([DAY.type, DAY.version, Object.isFrozen(DAY)]).toEqual(['date', 1, true])
    expect(compileMask(DAY)).toBe(DAY)
  })

  it.each([
    'DD/MM/YYYY',
'd/M/yy',
'dd MMM yyyy',
'hh:mm a',
'yyyyy',
'ddMMyyyy',
'HHmm',
'dd/dd',
'/dd',
'dd/yyyy',
    'HH:ss',
'yyyy HH',
'dd1MM',
String.raw`dd\1MM`,
'dd\u{663}MM',
'dd\u{200F}MM',
'dd/MM\\',
'',
undefined,
null,
5
  ])('T1 refuses the format %s', value => {
    expect(() => dateMask({ format: value as string })).toThrow(TypeError)
  })

  it('T1 refuses missing options', () => {
    expect(() => dateMask(undefined as unknown as DateMaskOptions)).toThrow(TypeError)
  })

  it('T1 takes the units in any order, one alone and an escaped letter in a separator', () => {
    expect(format('2026-12-31', dateMask({ format: String.raw`dd \d\e MM \d\e yyyy` }))).toBe('31 de 12 de 2026')
    expect(format('2026-12-31T09:30', dateMask({ format: String.raw`yyyy-MM-dd\THH:mm` }))).toBe('2026-12-31T09:30')
    expect(format('2026-05-01', dateMask({ format: 'yyyy\\\u{5E74}MM\\\u{6708}dd' }))).toBe('2026\u{5E74}05\u{6708}01')
    expect(format('2026-05', dateMask({ format: 'yyyy\u{FF0F}MM' }))).toBe('2026\u{FF0F}05')
    expect(createStateFromRaw(dateMask({ format: 'ss.mm' }), '05:30').formatted).toBe('30.05')
    expect(run(dateMask({ format: 'yyyy' }), '2026')).toMatchObject({ raw: '2026', complete: true })
  })

  it('T1 T4 shows the text after the last token once the last section is full, and takes it typed and pasted', () => {
    const japanese = dateMask({ format: 'yyyy\\\u{5E74}MM\\\u{6708}dd\\\u{65E5}' })
    const croatian = dateMask({ format: 'dd.MM.yyyy.' })

    expect(typed(japanese, '20260102')).toBe('2026\u{5E74}01\u{6708}02|\u{65E5}')
    expect(typed(japanese, '2026\u{5E74}1\u{6708}2\u{65E5}')).toBe('2026\u{5E74}01\u{6708}02\u{65E5}|')
    expect(pasted(japanese, '2026\u{5E74}1\u{6708}2\u{65E5}')).toBe('2026\u{5E74}01\u{6708}02\u{65E5}')
    expect(typed(croatian, '1.2.2026.')).toBe('01.02.2026.|')
    expect(typed(croatian, '1.2.202')).toBe('01.02.202|')
    expect(createStateFromRaw(croatian, '2026-02-01')).toMatchObject({ formatted: '01.02.2026.', complete: true })
    expect(createStateFromFormatted(croatian, '01.02.2026', 10, createState(croatian, '01.02.2026.')).raw).toBe('2026-02-01')
    expect(createStateFromFormatted(croatian, '1.02.2026.', 1, createState(croatian, '01.02.2026.')).formatted).toBe('1.02.2026.')
    expect(pasted(dateMask({ format: 'yyyy. MM. dd.' }), '2026. 1. 2.')).toBe('2026. 01. 02.')
    expect(typed(dateMask({ format: String.raw`HH\h` }), '9h')).toBe('09h|')

    const full = createState(croatian, '01.02.2026.')

    expect(shown(full)).toBe('01.02.2026.|')
    expect(shown(run(croatian, [back], full))).toBe('01.02.202|')
    expect(shown(run(croatian, [select(10), back], full))).toBe('01.02.202|')
    expect(shown(run(croatian, [select(10, 11), back], full))).toBe('01.02.2026|.')
    expect(refused(croatian, applyEdit(croatian, full, select(10)), forward)).toBe(true)
  })

  it.each([
    { min: '2026-02-30' },
{ min: '2026-2-3' },
{ max: '31/12/2026' },
{ max: '2026-12-31T00:00' },
{ max: '' },
{ min: '0000-01-01' },
    { min: '2026-02-02', max: '2026-02-01' },
{ min: null },
{ min: ['2026-01-01'] },
{ max: 2026 }
  ])('T2 refuses the bounds %o', bounds => {
    expect(() => dateMask({ format: 'dd/MM/yyyy', ...bounds as object })).toThrow(TypeError)
  })

  it('T2 T6 counts both bounds in, and refuses no digit because of them', () => {
    const mask = dateMask({ format: 'dd/MM/yyyy', min: '2026-02-01', max: '2026-02-28' })
    const complete = (text: string) => createState(mask, text).complete

    expect(['31/01/2026', '01/02/2026', '28/02/2026', '01/03/2026'].map(text => complete(text))).toEqual([false, true, true, false])
    expect(run(mask, '01032026').formatted).toBe('01/03/2026')
    expect(createState(dateMask({ format: 'HH:mm', min: '09:00', max: '09:00' }), '09:00').complete).toBe(true)
    expect(() => dateMask({ format: 'yyyy', max: 2026 as unknown as string })).toThrow(TypeError)
  })
})

describe('date value', () => {
  it('T3 T4 T5 keeps short and empty sections where they are', () => {
    const cases: Array<[MaskKind, string, string]> = [
      [DAY, '1', '--1'],
      [DAY, '16/0', '-0-16'],
      [DAY, '1/05/2019', '2019-05-1'],
      [DAY, '16//2019', '2019--16'],
      [DAY, '//2019', '2019--'],
      [TIME, '9', '9:'],
      [BOTH, '16/05/2019 0', '2019-05-16T0:'],
      [MONTH, '05', '-05']
    ]

    for (const [mask, text, raw] of cases) {
      expect(createStateFromRaw(mask, raw), raw).toMatchObject({ formatted: text, raw, complete: false })
      expect(unformat(text, mask), text).toBe(raw)
    }
  })

  it('T5 writes a complete value like the native date and time inputs', () => {
    expect(run(DAY, '16052019').raw).toBe('2019-05-16')
    expect(run(US, '05162019').raw).toBe('2019-05-16')
    expect(run(MONTH, '052019').raw).toBe('2019-05')
    expect(run(TIME, '0930').raw).toBe('09:30')
    expect(run(SECONDS, '093005').raw).toBe('09:30:05')
    expect(run(BOTH, '160520190930').raw).toBe('2019-05-16T09:30')
  })

  it.each([
    ['31/02/2026', false],
['29/02/2024', true],
['29/02/2026', false],
['29/02/1900', false],
['29/02/2000', true],
['31/04/2026', false],
    ['30/04/2026', true],
['00/04/2026', false],
['16/13/2026', false],
['16/00/2026', false],
['01/01/0000', false],
['01/01/0001', true]
  ])('T6 %s is kept as typed, complete %s', (text, complete) => {
    expect(run(DAY, text)).toMatchObject({ formatted: text, complete })
  })

  it.each([
    [TIME, '23:59', true],
[TIME, '24:00', false],
[TIME, '12:60', false],
[SECONDS, '23:59:59', true],
[SECONDS, '23:59:60', false],
    [SHORT, '29-02', true],
[SHORT, '30-02', false],
[dateMask({ format: 'dd' }), '31', true],
[dateMask({ format: 'dd' }), '32', false]
  ])('T6 %# checks the units the format has', (mask, text, complete) => {
    expect(run(mask, text)).toMatchObject({ formatted: text, complete })
  })
})

describe('date edits', () => {
  it.each([
    [DAY, '16052019', '16/05/2019|'],
    [DAY, '4', '4|'],
    [DAY, '13', '13|'],
    [DAY, '160520199', '16/05/2019|'],
    [TIME, '930', '93:0|'],
    [DAY, '\u{FF11}\u{FF16}\u{660}\u{665}\u{6F2}', '16/05/2|']
  ])('T7 %# goes from a full section into the next one', (mask, text, result) => {
    expect(typed(mask, text)).toBe(result)
  })

  it('T7 takes a digit in the section of the caret and none in a full one', () => {
    const full = createState(DAY, '16/05/2019')

    expect(shown(run(DAY, [select(1, 2), '7'], full))).toBe('17|/05/2019')
    expect(shown(run(DAY, [select(8), forward, '7'], full))).toBe('16/05/207|9')
    expect(shown(run(DAY, [select(6, 7), '1'], createState(DAY, '16/05/299')))).toBe('16/05/1|99')
    expect(shown(run(DAY, [select(7), '0'], createState(DAY, '16/05/219')))).toBe('16/05/20|19')
    expect(shown(run(DAY, [select(3, 5), '12'], full))).toBe('16/12|/2019')
    expect(shown(run(DAY, [select(3, 5), back, '1'], full))).toBe('16/1|/2019')

    for (const offset of [0, 1, 2, 3, 4, 7, 10]) {
      const state = applyEdit(DAY, full, select(offset))

      expect(refused(DAY, state, insert('1')), String(offset)).toBe(true)
    }
  })

  it('T7 T9 a digit typed over several sections leaves the rest of each where it was', () => {
    expect(shown(run(DAY, [select(1, 8), '9'], createState(DAY, '16/05/2019')))).toBe('19|//19')
    expect(shown(run(DAY, [select(0, 10), '9'], createState(DAY, '16/05/2019')))).toBe('9|')
  })

  it.each([
    [DAY, '1/', '01/|'],
    [DAY, '1/2/2026', '01/02/2026|'],
    [DAY, '16/', '16/|'],
    [DAY, '1.2-2026', '01/02/2026|'],
    [DAY, '1 2 2026', '01/02/2026|'],
    [DAY, '12/31/2026', '12/31/2026|'],
    [TIME, '9:30', '09:30|'],
    [TIME, '0:59', '00:59|'],
    [TIME, '12:60', '12:60|'],
    [TIME, '9:5:', '09:05|'],
    [TIME, '9-30', '09:30|'],
    [TIME, '9.30', '09:30|'],
    [ISO, '2026/1/2', '2026-01-2|'],
    [ISO, '202/', '202|'],
    [CZECH, '1. 2. 2026', '01. 02. 2026|'],
    [CZECH, '1.2.2026', '01. 02. 2026|'],
    [CZECH, '1. ', '01. |'],
    [BOTH, '1/2/2026 9:30', '01/02/2026 09:30|'],
    [DAY, '16\u{FF0F}', '16/|']
  ])('T8 %# reads a typed separator', (mask, text, result) => {
    expect(typed(mask, text)).toBe(result)
  })

  it('T8 rejects a separator with nothing before it, a second one, one inside a section and one after the last section', () => {
    const cases: Array<[MaskKind, string, number?]> = [
      [DAY, ''],
      [DAY, '16/'],
      [DAY, '16/05', 1],
      [DAY, '16/05', 3],
      [DAY, '16/05/20'],
      [DAY, '16/05/2019'],
      [ISO, '202']
    ]

    for (const [mask, text, offset] of cases) {
      const state = run(mask, text)

      expect(refused(mask, offset === undefined ? state : applyEdit(mask, state, select(offset)), insert('/')), text).toBe(true)
    }
  })

  it('T8 takes the rest of a longer separator as a new state without a change, and only right after a full section', () => {
    const state = run(CZECH, '16.')
    const next = applyEdit(CZECH, state, insert(' '))

    expect(next).not.toBe(state)
    expect(next).toEqual(state)

    const short = run(CZECH, [select(4, 7), '7', select(1, 2), back], createState(CZECH, '16. 05. 2019'))

    expect(short.formatted).toBe('1. 7. 2019')
    expect(refused(CZECH, applyEdit(CZECH, short, select(3)), insert('.'))).toBe(true)
  })

  it('T8 moves past a separator that is there and fills the section before it', () => {
    const full = createState(DAY, '16/05/2019')

    expect(shown(run(DAY, [select(2), '/'], full))).toBe('16/|05/2019')
    expect(shown(run(DAY, [select(2), '/'], createState(DAY, '16/05')))).toBe('16/|05')
    expect(shown(run(DAY, [select(1, 2), '/'], full))).toBe('01/|05/2019')
    expect(shown(run(DAY, [select(1, 5), '/'], full))).toBe('01/|/2019')
    expect(refused(DAY, run(DAY, [select(0, 10)], full), insert('/'))).toBe(true)
  })

  it('T8 takes the letters of the separator of the format, and no other letter', () => {
    const mask = dateMask({ format: String.raw`dd \d\e MM` })

    expect(typed(mask, '1 de 2')).toBe('01 de 2|')
    expect(typed(mask, '1d2')).toBe('01 de 2|')
    expect(typed(DAY, '1a6')).toBe('16|')
  })

  it('T9 reads a text put into a part of the value like typing, all of it or nothing', () => {
    const full = createState(DAY, '16/05/2019')

    expect(shown(run(DAY, [paste('05/2019')], run(DAY, '16')))).toBe('16/05/2019|')
    expect(shown(run(DAY, [paste(' / 5 / 2019')], run(DAY, '16')))).toBe('16/05/2019|')
    expect(shown(run(DAY, [select(3, 5), paste('12')], full))).toBe('16/12|/2019')

    for (const text of ['123', '1x', '', '  ', '1/2/3/4']) {
      expect(refused(DAY, applyEdit(DAY, full, select(3, 5)), paste(text)), text).toBe(true)
    }
  })

  it('T9 leaves a section after an empty one alone when another one is replaced', () => {
    expect(shown(run(DAY, [select(4, 8), paste('2026')], createState(DAY, '16//2019')))).toBe('16//2026|')
    expect(shown(run(SECONDS, [select(4, 6), paste('50')], createState(SECONDS, '12::45')))).toBe('12::50|')
    expect(shown(run(SECONDS, [select(4, 6), '5'], createState(SECONDS, '12::45')))).toBe('12::5|')
  })

  it('T9 puts a text over the only section with digits into that section, and reads it whole over the whole value', () => {
    const year = createState(DAY, '//2026')

    expect(shown(run(DAY, [select(2, 6), paste('2027')], year))).toBe('//2027|')
    expect(shown(run(DAY, [select(2, 6), '5'], year))).toBe('//5|')
    expect(shown(run(TIME, [select(1, 3), paste('45')], createState(TIME, ':30')))).toBe(':45|')
    expect(shown(run(DAY, [select(0, 6), paste('2027-01-02')], year))).toBe('02/01/2027|')
  })

  it('T9 a space over selected digits removes nothing', () => {
    const month = applyEdit(CZECH, createState(CZECH, '16. 05. 2026'), select(4, 6))

    expect(refused(CZECH, month, paste('  '))).toBe(true)
    expect(refused(CZECH, month, insert(' '))).toBe(true)
  })

  it('T8 takes a separator of the format in another width of the same character', () => {
    const wide = dateMask({ format: 'yyyy/MM/dd\u{FF08}HH:mm\u{FF09}' })
    const hard = dateMask({ format: 'dd.\u{A0}MM.\u{A0}yyyy' })

    expect(typed(wide, '2026/1/2\u{FF08}12:34\u{FF09}')).toBe('2026/01/02\u{FF08}12:34\u{FF09}|')
    expect(typed(wide, '2026/1/2(12:34)')).toBe('2026/01/02\u{FF08}12:34\u{FF09}|')
    expect(typed(hard, '1. 2. 2026')).toBe('01.\u{A0}02.\u{A0}2026|')
    expect(refused(hard, run(hard, '16.'), insert(' '))).toBe(false)
    expect(createState(hard, '01. . 2026').formatted).toBe('01.\u{A0}.\u{A0}2026')
  })

  it('T9 reads a space at the edge of a text as the separator it can be, and passes it otherwise', () => {
    expect(shown(run(TIME, [paste(' 23')], run(TIME, '1')))).toBe('01:23|')
    expect(refused(TIME, run(TIME, '1'), paste(' 230'))).toBe(true)
    expect(shown(run(DAY, [paste(' 05/2019 ')], run(DAY, '16/')))).toBe('16/05/2019|')
    expect(refused(DAY, run(DAY, '16/05/'), paste('20 19'))).toBe(true)
    expect(shown(run(DAY, [select(3, 5), paste(' 12 ')], createState(DAY, '16/05/2019')))).toBe('16/12/|2019')
  })

  it('T9 rejects an unreadable text over the whole value and keeps the selection', () => {
    const all = applyEdit(DAY, createState(DAY, '16/05/2019'), select(0, 10))

    for (const text of ['16 May 2019', '-01022026', '//', '']) {
      expect(refused(DAY, all, paste(text)), text).toBe(true)
    }

    expect(shown(run(DAY, [paste('2026-12-31')], all))).toBe('31/12/2026|')
  })

  it('T10 follows the table for 16/05/2019', () => {
    const full = createState(DAY, '16/05/2019')
    const rows: Array<[number, string, string]> = [
      [0, 'nothing', '|6/05/2019'],
      [1, '|6/05/2019', '1|/05/2019'],
      [2, '1|/05/2019', '16|/5/2019'],
      [3, '1|/05/2019', '16/|5/2019'],
      [4, '16/|5/2019', '16/0|/2019'],
      [6, '16/0|/2019', '16/05/|019'],
      [10, '16/05/201|', 'nothing']
    ]

    for (const [offset, backward, onward] of rows) {
      const state = applyEdit(DAY, full, select(offset))
      const after = (edit: Edit) => {
        const next = applyEdit(DAY, state, edit)

        return next === state ? 'nothing' : shown(next)
      }

      expect([after(back), after(forward)], String(offset)).toEqual([backward, onward])
    }
  })

  it('T10 passes empty sections, and takes the separators after the last digit away with it', () => {
    const gap = createStateFromRaw(DAY, '2019--16')

    expect(shown(run(DAY, [select(4), back], gap))).toBe('1|//2019')
    expect(shown(run(DAY, [select(3), back], gap))).toBe('1|//2019')
    expect(shown(run(DAY, [select(2), forward], gap))).toBe('16|//019')
    expect(shown(run(DAY, [select(4, 8), back], gap))).toBe('16|')
    expect(shown(run(DAY, ['16/05', back, back]))).toBe('16|')
  })

  it('T10 E1 takes a range given from its end', () => {
    expect(shown(run(DAY, [select(4, 1)], createState(DAY, '16/05/2019')))).toBe('1[6/0]5/2019')
    expect(shown(run(DAY, [select(4, 1), back], createState(DAY, '16/05/2019')))).toBe('1|/5/2019')
  })

  it('T10 E5 a range without a digit removes nothing and collapses to its start', () => {
    expect(shown(run(DAY, [select(2, 3), back], createState(DAY, '16/05/2019')))).toBe('16|/05/2019')
  })

  it('T10 removes a typed separator first, from either side, by a range, and with any digit', () => {
    const open = run(DAY, '16/')

    expect(shown(run(DAY, [back], open))).toBe('16|')
    expect(shown(run(DAY, [select(2), forward], open))).toBe('16|')
    expect(shown(run(DAY, [select(2, 3), back], open))).toBe('16|')
    expect(shown(run(DAY, [select(1), back], open))).toBe('|6')
    expect(shown(run(CZECH, [back], run(CZECH, '16.')))).toBe('16|')
    expect(refused(DAY, open, forward)).toBe(true)
    expect(refused(DAY, run(DAY, '16'), forward)).toBe(true)
    expect(refused(DAY, createState(DAY), back)).toBe(true)
  })

  it('T4 a typed separator stays while the caret moves', () => {
    expect(shown(run(DAY, [select(1)], run(DAY, '16/')))).toBe('1|6/')
    expect(refused(DAY, run(DAY, '16/'), select(3))).toBe(true)
  })
})

describe('date readers', () => {
  it.each([
    [DAY, '16/05/2019', '16/05/2019'],
    [DAY, '1/2/2026', '01/02/2026'],
    [DAY, '16.05.2019', '16/05/2019'],
    [DAY, ' 16 / 05 / 2019 ', '16/05/2019'],
    [DAY, '16 \t /  05\u{A0}\u{A0}2019', '16/05/2019'],
    [DAY, '16.05.2', '16/05/2'],
    [BOTH, '16/52019 09:30', 'rejected'],
    [BOTH, '16.05.201 09:30', 'rejected'],
    [DAY, '16. 5. 2019', '16/05/2019'],
    [DAY, '16.05.2019.', '16/05/2019'],
    [DAY, '\u{200E}16\u{200E}/\u{200E}05\u{200E}/\u{200E}2019', '16/05/2019'],
    [DAY, '\u{661}\u{666}/\u{660}\u{665}/\u{662}\u{660}\u{661}\u{669}', '16/05/2019'],
    [DAY, '16052019', '16/05/2019'],
    [DAY, '1605', '16/05'],
    [DAY, '16/', '16'],
    [DAY, '1/', '01'],
    [DAY, '16/5', '16/5'],
    [DAY, '31.12.26', '31/12/26'],
    [DAY, '12/31/2026', '12/31/2026'],
    [DAY, '16//2019', '16//2019'],
    [DAY, '2026-12-31', '31/12/2026'],
    [DAY, '2026-1-5', 'rejected'],
    [DAY, '2026-12-31T09:30', 'rejected'],
    [DAY, '+16052019', 'rejected'],
    [DAY, '1605201999', 'rejected'],
    [ISO, '2026/1/2', '2026-01-02'],
    [ISO, '2026-1', '2026-1'],
    [ISO, '202-05-16', '202-05-16'],
    [TIME, '9:5', '09:05'],
    [TIME, '930', '93:0'],
    [TIME, '9:30 PM', 'rejected'],
    [TIME, '09:30:00', 'rejected'],
    [SECONDS, '9:30', '09:30'],
    [BOTH, '2026-12-31T09:30', '31/12/2026 09:30'],
    [BOTH, '2026-12-31 09:30', '31/12/2026 09:30'],
    [BOTH, '31/12/2026, 9:30', '31/12/2026 09:30'],
    [BOTH, '2026-12-31T09:30Z', 'rejected'],
    [BOTH, '31/12/ 09', '31/12/ 09'],
    [MONTH, '2026-12', '12/2026'],
    [MONTH, '5/2026', '05/2026'],
    [SHORT, '05-12', '05-12'],
    [SHORT, '1-2', '01-02'],
    [CZECH, '1.2.2026', '01. 02. 2026'],
    [dateMask({ format: 'HH' }), '9', '9'],
    [dateMask({ format: String.raw`dd \d\e MM` }), '1 de 2', '01 de 02'],
    [dateMask({ format: String.raw`HH \h mm` }), '9h30', '09 h 30'],
    [dateMask({ format: String.raw`HH\hmm` }), '9 h 30', '09h30'],
    [dateMask({ format: String.raw`HH\hmm` }), '9:30', '09h30'],
    [dateMask({ format: String.raw`yyyy-MM-dd\THH:mm:ss` }), '2026-12-31T09:30-05', 'rejected'],
    [SECONDS, '09-30-05', 'rejected'],
    [dateMask({ format: 'HH-mm' }), '9-30', '09-30'],
    [dateMask({ format: 'HH mm ss' }), '12  30 ', '12  30'],
    [DAY, ' 16//2019 ', '16//2019'],
    [dateMask({ format: 'HH mm' }), ' 30', ' 30'],
    [dateMask({ format: String.raw`dd \d\e MM` }), ' de 7', ' de 7'],
    [BOTH, '16/05/2026 :\u{200F}12', '16/05/2026 :12'],
    [dateMask({ format: 'yyyy\\\u{5E74}MM\\\u{6708}dd\\\u{65E5}' }), '2026\u{5E74}12\u{65E5}', 'rejected'],
    [dateMask({ format: 'HH\\\u{6642}mm\\\u{5206}' }), '12\u{5206}', 'rejected']
  ])('T11 %# reads a whole text', (mask, text, result) => {
    expect(pasted(mask, text)).toBe(result)
    expect(format(text, mask)).toBe(result === 'rejected' ? '' : result)
  })

  it('T11 K7 puts the caret after the digits read from the text left of it', () => {
    expect(shown(createState(DAY, '1/2/2026', 1))).toBe('01|/02/2026')
    expect(shown(createState(DAY, '1/2/2026', 3))).toBe('01/02|/2026')
    expect(shown(createState(DAY, '1/2/2026', 0))).toBe('|01/02/2026')
    expect(shown(createState(DAY, '12052026', 3))).toBe('12/0|5/2026')
    expect(shown(createState(DAY, '2026-12-31', 7))).toBe('31/12|/2026')
    expect(shown(createState(DAY, '2026-12-31', 2))).toBe('31/12/20|26')
    expect(shown(createState(DAY, '2026-12-31', 8))).toBe('|31/12/2026')
    expect(shown(createState(DAY, '2026-12-31', 10))).toBe('31|/12/2026')
    expect(shown(createState(DAY, '2026-12-31'))).toBe('31/12/2026|')
    expect(shown(createState(DAY, '1 2 2026', 2))).toBe('01/|02/2026')
    expect(shown(createState(DAY, '  1.2.2026', 3))).toBe('01|/02/2026')
    expect(shown(createState(DAY, ' 16//2019 ', 4))).toBe('16/|/2019')
    expect(shown(createState(BOTH, '16/05/2026 :\u{200F}12', 13))).toBe('16/05/2026 :|12')
    expect(shown(createState(DAY, '16//2019', 5))).toBe('16//2|019')
    expect(shown(createState(DAY, 'x', 1))).toBe('|')
  })

  it('T11 reads a long text without delay', () => {
    const spaces = ' '.repeat(50_000)
    const start = performance.now()

    expect(pasted(DAY, `16${spaces}/${spaces}05${spaces}x`)).toBe('rejected')
    expect(pasted(DAY, '1'.repeat(100_000))).toBe('rejected')
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('T12 reads the text of the field by its separators, and pads nothing', () => {
    const full = createState(SECONDS, '12:30:45')
    const read = (text: string, previous?: MaskState, mask: MaskKind = SECONDS) =>
      createStateFromFormatted(mask, text, text.length, previous).formatted

    expect(read('1:30:45', full)).toBe('1:30:45')
    expect(read('12::45', full)).toBe('12::45')
    expect(read('12:30', full)).toBe('12:30')
    expect(read('12:', full)).toBe('12')
    expect(read('12:45', full)).toBe('12:30:45')
    expect(read('12:30:4x', full)).toBe('12:30:45')
    expect(read('12:30:456', full)).toBe('12:30:45')
    expect(read('12:45')).toBe('12:45')
    expect(read('1/2/2026', undefined, DAY)).toBe('1/2/2026')
    expect(read('16 May', undefined, DAY)).toBe('')
  })

  it('T12 reads a complete text in another form, and nothing that would need a zero', () => {
    const full = createState(DAY, '16/05/2019')
    const read = (text: string, caret = text.length) => createStateFromFormatted(DAY, text, caret, full)

    expect(shown(read('1990-12-31'))).toBe('31|/12/1990')
    expect(shown(read('1990-12-31', 7))).toBe('31/12|/1990')
    expect(shown(read('31.12.1990'))).toBe('31/12/1990|')
    expect(read('1605/2019').formatted).toBe('16/05/2019')

    for (const text of ['1/052019', '1.2.1990', '1990-12', '16/052/2019']) {
      expect(read(text), text).toBe(full)
    }
  })

  it('T12 takes a text that goes on after the previous one as typed', () => {
    const next = (text: string, previous: string, mask = DAY) =>
      shown(createStateFromFormatted(mask, text, text.length, run(mask, previous)))

    expect(next('1/', '1')).toBe('01/|')
    expect(next('160', '16')).toBe('16/0|')
    expect(next('16/0', '16/')).toBe('16/0|')
    expect(next('16x', '16')).toBe('16|')
    expect(next('16/05/20199', '16/05/2019')).toBe('16/05/2019|')
    expect(next('16/', '16/')).toBe('16/|')
    expect(next('1990-12-31', '16')).toBe('31|/12/1990')
    expect(next('2026-12-05', '2')).toBe('05|/12/2026')
  })

  it('T12 reads a text with the caret before its end by the caret', () => {
    expect(shown(createStateFromFormatted(TIME, '12:31', 4, run(TIME, '1')))).toBe('12:3|1')

    const cleared = createStateFromFormatted(SECONDS, '1::45', 2, createStateFromRaw(SECONDS, '1:2:45'))

    expect(shown(cleared)).toBe('1:|:45')
    expect(shown(run(SECONDS, '3', cleared))).toBe('1:3|:45')

    const short = createStateFromFormatted(TIME, '12:', 3, run(TIME, '123'))

    expect(shown(short)).toBe('12|')
    expect(shown(run(TIME, '4', short))).toBe('12:4|')
  })

  it('T12 does not move a section when a removed one took its separator, also before a separator at the end', () => {
    const mask = dateMask({ format: 'yyyy.MM.dd.' })
    const full = createState(mask, '2026.12.05.')

    expect(createStateFromFormatted(mask, '2026.05.', 5, full)).toBe(full)
    expect(createStateFromFormatted(mask, '2026.12.0.', 9, full).raw).toBe('2026-12-0')
  })

  it('T13 takes a raw value the format can give, and nothing else', () => {
    expect(['2026-12-31T09:30', '31/12/2026', '2026-12', '2026-123-1', 'x'].map(raw => createStateFromRaw(DAY, raw).raw))
      .toEqual(['', '', '', '', ''])
    expect(createStateFromRaw(DAY, '--').raw).toBe('')
    expect(createStateFromRaw(US, run(DAY, '31122026').raw).formatted).toBe('12/31/2026')
    expect(shown(createStateFromRaw(DAY, '2026-12-31', { start: 1, end: 4, direction: 'none' }))).toBe('3[1/1]2/2026')
  })

  it('S4 counts the digits before an offset', () => {
    expect([0, 1, 2, 3, 4, 10].map(offset => rawIndex(DAY, '2019-05-16', offset))).toEqual([0, 1, 2, 2, 3, 8])
    expect(rawIndex(DAY, '', 0)).toBe(0)
  })
})

describe('date properties', () => {
  const FORMATS = ['dd/MM/yyyy', 'yyyy-MM-dd', 'dd. MM. yyyy', 'HH:mm:ss', 'dd/MM/yyyy HH:mm', 'MM/yyyy']
  const edits = fc.array(fc.oneof(
    fc.constantFrom(...'01234567890123456789/.-: x').map(text => insert(text)),
    fc.constantFrom('12/3', '2026', '1.', ' 05', '2026-12-31', '9:30').map(text => paste(text)),
    fc.constant(back),
    fc.constant(forward),
    fc.tuple(fc.nat(17), fc.nat(17)).map(([start, end]) => select(start, end))
  ), { maxLength: 40 })

  it('T3 T4 T5 K2 every state reads back to itself, and no edit throws', () => {
    fc.assert(fc.property(fc.constantFrom(...FORMATS), edits, (pattern, steps) => {
      const mask = dateMask({ format: pattern })
      let state = createState(mask)

      for (const step of steps) {
        state = applyEdit(mask, state, step)
        expect(state.formatted.startsWith(createStateFromRaw(mask, state.raw).formatted)).toBe(true)
        expect(unformat(state.formatted, mask)).toBe(state.raw)
        expect(state.selection.end).toBeLessThanOrEqual(state.formatted.length)
      }
    }), { numRuns: 300 })
  })

  it('T6 T7 T8 T11 a date typed or pasted with or without zeros is the same date, complete', () => {
    fc.assert(fc.property(fc.date({ min: new Date('0001-01-01'), max: new Date('9999-12-31'), noInvalidDate: true }), date => {
      const raw = date.toISOString().slice(-24, -14)
      const [year, month, day] = raw.split('-') as [string, string, string]

      for (const text of [`${day}/${month}/${year}`, `${Number(day)}.${Number(month)}.${year}`, `${day}${month}${year}`]) {
        expect(run(DAY, text)).toMatchObject({ raw, complete: true })
        expect(createState(DAY, text)).toMatchObject({ raw, complete: true })
      }

      expect(createState(DAY, raw)).toMatchObject({ raw, complete: true })
    }), { numRuns: 300 })
  })
})
