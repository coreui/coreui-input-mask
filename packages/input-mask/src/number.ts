import type { MaskKind } from './kind.ts'
import {
 type Edit, type MaskSelection, type MaskState, type SelectionDirection, offsetValue, wholeOffset
} from './state.ts'

export type NumberMaskOptions = {
  /**
   * An ISO 4217 code: the symbol, its spacing and the sign go where the locale puts them. Not with `prefix` or `suffix`.
   */
  currency?: string
  /**
   * Replaces the locale's decimal separator in the text.
   */
  decimalSeparator?: string
  /**
   * Replaces the locale's group separator in the text; `''` turns grouping off.
   */
  groupSeparator?: string
  /**
   * The locale of `Intl.NumberFormat`; `en-US` when omitted or not supported.
   */
  locale?: string
  /**
   * The largest complete value, a decimal string or a safe integer.
   */
  max?: number | string
  /**
   * The most fraction digits; unlimited without `currency`, the currency's with it.
   */
  maximumFractionDigits?: number
  /**
   * The most integer digits; unlimited by default.
   */
  maximumIntegerDigits?: number
  /**
   * The smallest complete value, a decimal string or a safe integer; from zero up a minus sign is refused.
   */
  min?: number | string
  /**
   * The fraction digits `pad` fills up to; 0 without `currency`, the currency's with it, at most `maximumFractionDigits`.
   */
  minimumFractionDigits?: number
  /**
   * Text put right before the first digit.
   */
  prefix?: string
  /**
   * Text put right after the last number character.
   */
  suffix?: string
}

export type NumberMask = MaskKind & {
  /**
   * Fills the fraction of a raw value with zeros up to `minimumFractionDigits`; touches no field.
   */
  readonly pad: (raw: string) => string
}

type Layout = {
  text: string
  starts: number[]
  ends: number[]
  first: number
}

type Item = { char: string, offset: number }

type Mark = { char: string, item: Item, at: number }

type Found = { digits: Item[], marks: Mark[] }

type Reading = {
  negative: boolean
  sign?: number
  integer: Item[]
  dot: Item | undefined
  fraction: Item[]
}

type Config = ReturnType<typeof configure>

const BIDI = /[\u{61C}\u{200E}\u{200F}\u{202A}-\u{202E}\u{2066}-\u{2069}]/u
const SPACE = /^\s$/u
const GROUP_SPACE = /^[ \u{A0}\u{202F}\u{2009}]$/u
const DIGIT = /\p{Nd}/u
const DRAFT = /^-?(?:\d+(?:\.\d*)?)?$/
const WHOLE = /^-?\d+(?:\.\d+)?$/
const MINUS = ['-', '\u{2212}', '\u{FF0D}']
const DECIMALS = ['.', ',', '\u{66B}', '\u{FF0E}', '\u{FF0C}']
const GROUPS = new Set(['.', ',', '\'', '\u{2019}', '\u{66C}', ' '])
const WIDE = new Map([['\u{FF0C}', ','], ['\u{FF0E}', '.']])
const ZEROS = [0x30, 0x6_60, 0x6_F0, 0xFF_10]
const THREES = [3, 3]
const FRACTION = [0, 100]

const fail = (message: string): never => {
  throw new TypeError(`Input mask number ${message}.`)
}

const split = (value: string) => {
  const [integer = '', fraction = ''] = value.replace('-', '').split('.', 2)
  const digits = integer.replace(/^0+/, '')
  const rest = fraction.replace(/0+$/, '')

  return { negative: value.startsWith('-') && digits + rest !== '', digits, rest }
}

const compare = (a: string, b: string) => {
  const x = split(a)
  const y = split(b)

  if (x.negative !== y.negative) {
    return x.negative ? -1 : 1
  }

  const width = Math.max(x.rest.length, y.rest.length)
  const left = x.digits.padStart(y.digits.length, '0') + x.rest.padEnd(width, '0')
  const right = y.digits.padStart(x.digits.length, '0') + y.rest.padEnd(width, '0')
  const order = left < right ? -1 : Number(left > right)

  return x.negative ? -order : order
}

const bound = (value: unknown, name: string) => {
  if (value === undefined) {
    return
  }

  return (typeof value === 'number' ? Number.isSafeInteger(value) : typeof value === 'string' && WHOLE.test(value)) ?
    String(value) :
    fail(`needs ${name} as a decimal string or a safe integer`)
}

const count = (value: unknown, name: string, [least, most]: number[], fallback: number) => {
  if (value === undefined) {
    return fallback
  }

  return Number.isSafeInteger(value) && (value as number) >= least! && (value as number) <= most! ?
    value as number :
    fail(`needs ${name} as an integer from ${least} to ${most}`)
}

const scan = (text: string) => {
  const items: Item[] = []
  let offset = 0

  for (const char of text) {
    if (!BIDI.test(char)) {
      items.push({ char, offset })
    }

    offset += char.length
  }

  return items
}

const validGroups = (lengths: number[], [primary, secondary]: number[]) =>
  lengths.length === 1 ||
  (lengths.at(-1) === primary &&
    lengths.slice(1, -1).every(length => length === secondary) &&
    lengths[0]! >= 1 &&
    lengths[0]! <= secondary!)

const readAs = ({ digits, marks }: Found, point: string | undefined, separator: string, sizes: number[][]) => {
  const dots = marks.filter(mark => mark.char === point)
  const groups = marks.filter(mark => mark.char !== point)
  const dot = dots[0]

  if (dots.length > 1 || groups.some(mark => mark.char !== separator || (dot && mark.at > dot.at))) {
    return
  }

  const cut = dot?.at ?? digits.length
  const positions = [...groups.map(mark => mark.at), cut]
  const lengths = positions.map((position, index) => position - (index === 0 ? 0 : positions[index - 1]!))

  if (sizes.every(option => !validGroups(lengths, option))) {
    return
  }

  return {
    negative: false,
    integer: digits.slice(0, cut),
    dot: dot?.item,
    fraction: digits.slice(cut)
  }
}

const indexAt = (layout: Layout, offset: number) => layout.ends.filter(end => end <= offset).length

const collapsed = ({ selection }: MaskState) => selection.start === selection.end

const caretAt = (layout: Layout, raw: string, index: number) => {
  if (index === 0) {
    return layout.starts[0] ?? layout.first
  }

  return index === 1 && raw.startsWith('-') ? layout.first : layout.ends[index - 1]!
}

const join = (reading: Reading, fillZero: boolean) => {
  const zero = fillZero && reading.dot && reading.integer.length === 0 ? [{ char: '0', offset: reading.dot.offset }] : []
  const point = reading.dot ? [{ char: '.', offset: reading.dot.offset }] : []
  const items = [...zero, ...reading.integer, ...point, ...reading.fraction]
  const sources = items.map(item => item.offset)
  const raw = (reading.negative ? '-' : '') + items.map(item => item.char).join('')

  return { raw, sources: reading.negative ? [reading.sign ?? 0, ...sources] : sources }
}

const limits = (options: NumberMaskOptions, resolved: Intl.ResolvedNumberFormatOptions) => {
  const priced = options.currency !== undefined
  const maximum = count(
    options.maximumFractionDigits,
    'maximumFractionDigits',
    FRACTION,
    priced ? resolved.maximumFractionDigits! : Infinity
  )
  const minimum = options.minimumFractionDigits === undefined ?
    Math.min(priced ? resolved.minimumFractionDigits! : 0, maximum) :
    count(options.minimumFractionDigits, 'minimumFractionDigits', FRACTION, 0)
  const min = bound(options.min, 'min')
  const max = bound(options.max, 'max')

  if (minimum > maximum) {
    fail('needs minimumFractionDigits no larger than maximumFractionDigits')
  }

  if (min !== undefined && max !== undefined && compare(min, max) > 0) {
    fail('needs min no larger than max')
  }

  return {
    max,
    maximum,
    min,
    minimum
  }
}

const symbols = (locales: string[], style: Intl.NumberFormatOptions, options: NumberMaskOptions) => {
  const probe = new Intl.NumberFormat(locales, { ...style, minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const part = (type: string, value: bigint) => probe.formatToParts(value).find(item => item.type === type)?.value
  const lengths = probe.formatToParts(10n ** 12n)
    .filter(item => item.type === 'integer')
    .map(item => [...item.value].length)
  const localeGroup = part('group', 10n ** 12n) ?? ''
  const localeDecimal = part('decimal', 1n)!
  const decimal = options.decimalSeparator ?? localeDecimal
  const primary = lengths.at(-1)!
  const types = probe.formatToParts(-1n).map(item => item.type)

  return {
    decimal,
    glyphs: [...new Intl.NumberFormat(locales, { useGrouping: false }).format(9_876_543_210n)].toReversed(),
    group: options.groupSeparator ?? localeGroup,
    localeDecimal,
    minuses: new Set([...MINUS, part('minusSign', -1n) ?? '-']),
    reading: options.groupSeparator || (localeGroup === decimal ? '' : localeGroup),
    sizes: [primary, lengths.length > 2 ? lengths.at(-2)! : primary],
    trailing: types.indexOf('minusSign') > types.indexOf('integer')
  }
}

const configure = (options: NumberMaskOptions) => {
  const { currency, decimalSeparator, groupSeparator } = options
  const prefix = options.prefix ?? ''
  const suffix = options.suffix ?? ''

  if (currency !== undefined && `${prefix}${suffix}` !== '') {
    fail('takes currency or prefix and suffix, not both')
  }

  if (decimalSeparator !== undefined && ([...decimalSeparator].length !== 1 || SPACE.test(decimalSeparator))) {
    fail('needs decimalSeparator as one character other than white space')
  }

  if (groupSeparator && [...groupSeparator].length !== 1) {
    fail('needs groupSeparator as one character or empty')
  }

  const locales = options.locale === undefined ? ['en-US'] : [options.locale, 'en-US']
  const style: Intl.NumberFormatOptions = currency === undefined ? {} : { style: 'currency', currency }
  const { max, maximum, min, minimum } = limits(options, new Intl.NumberFormat(locales, style).resolvedOptions())
  const { decimal, glyphs, group, localeDecimal, minuses, reading, sizes, trailing } = symbols(locales, style, options)

  if (decimal === group) {
    fail('needs different decimal and group separators')
  }

  const unsafe = (text: string) =>
    DIGIT.test(text) ||
    BIDI.test(text) ||
    [...minuses, ...glyphs].some(char => text.includes(char))

  if ([decimalSeparator ?? '', groupSeparator ?? '', prefix, suffix].some(text => unsafe(text))) {
    fail('takes no digit, minus sign or bidi mark in a separator, prefix or suffix')
  }

  const spaced = GROUP_SPACE.test(reading)

  return {
    decimal,
    decimals: new Set([...DECIMALS, decimal, localeDecimal]),
    glyphs,
    group,
    groupChar: spaced ? ' ' : reading,
    integers: count(options.maximumIntegerDigits, 'maximumIntegerDigits', [1, Number.MAX_SAFE_INTEGER], Infinity),
    max,
    maximum,
    min,
    minimum,
    minuses,
    negatives: !trailing && (min === undefined || compare(min, '0') < 0),
    prefix,
    reading,
    shaper: new Intl.NumberFormat(locales, {
      ...style,
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      useGrouping: group === '' ? false : 'auto'
    }),
    sizes,
    spaced,
    suffix
  }
}

const renderer = ({ decimal, glyphs, group, prefix, shaper, suffix }: Config) => (raw: string): Layout => {
  const layout: Layout = {
    text: '',
    starts: [],
    ends: [],
    first: 0
  }

  if (raw === '') {
    return layout
  }

  const negative = raw.startsWith('-')
  const [integer = '', fraction] = raw.replace('-', '').split('.', 2)
  const digits = [...integer]
  let next = 0

  const character = (text: string) => {
    layout.starts.push(layout.text.length)
    layout.text += text
    layout.ends.push(layout.text.length)
  }

  const place = ({ type, value }: Intl.NumberFormatPart) => {
    switch (type) {
      case 'integer': {
        if (next === 0) {
          layout.text += prefix
          layout.first = layout.text.length
        }

        const end = next + [...value].length

        for (const digit of digits.slice(next, end)) {
          character(glyphs[Number(digit)]!)
        }

        next = end

        return
      }

      case 'group': {
        layout.text += group
        return
      }

      case 'decimal': {
        if (fraction !== undefined) {
          character(decimal)
        }

        return
      }

      case 'fraction': {
        for (const char of fraction ?? '') {
          character(glyphs[Number(char)]!)
        }

        return
      }

      case 'minusSign': {
        character(value)
        return
      }

      default: {
        layout.text += value
      }
    }
  }

  for (const part of shaper.formatToParts((negative ? -1n : 1n) * (10n ** BigInt(Math.max(integer.length, 1) - 1)))) {
    place(part)
  }

  layout.text += suffix

  return layout
}

const reader = (config: Config, render: (raw: string) => Layout) => {
  const { decimal, decimals, glyphs, groupChar, minuses, reading, sizes, spaced } = config

  const clean = (value: string) =>
    [...value].filter(char => !BIDI.test(char) && !SPACE.test(char) && !minuses.has(char)).join('')

  const runs = (raw: string) => {
    const { text, ends, first } = render(raw)

    return [clean(text.slice(0, first)), clean(text.slice(ends.at(-1)))]
  }

  const [leadPositive = '', trail = ''] = runs('1')
  const [leadNegative = ''] = runs('-1')
  const leads = [...new Set([leadPositive, leadNegative])].filter(Boolean)

  const folded = (char: string) => (char === decimal || char === reading ? char : WIDE.get(char) ?? char)

  const digitOf = (char: string) => {
    const index = glyphs.indexOf(char)

    if (index !== -1) {
      return String(index)
    }

    const code = char.codePointAt(0)!
    const zero = ZEROS.find(start => code >= start && code <= start + 9)

    return zero === undefined ? undefined : String(code - zero)
  }

  const strip = (items: Item[]) => {
    let start = 0
    let end = items.length
    let negative = false
    let sign: number | undefined

    const blank = () => {
      while (start < end && SPACE.test(items[start]!.char)) {
        start++
      }

      while (end > start && SPACE.test(items[end - 1]!.char)) {
        end--
      }
    }

    const signed = () => {
      if (!negative && start < end && minuses.has(items[start]!.char)) {
        negative = true
        sign = items[start]!.offset
        start++
        blank()
      }
    }

    const match = (affix: string, forward: boolean) => {
      const step = forward ? 1 : -1
      let index = forward ? start : end - 1

      for (const char of forward ? [...affix] : [...affix].toReversed()) {
        while (index >= start && index < end && SPACE.test(items[index]!.char)) {
          index += step
        }

        if (index < start || index >= end || items[index]!.char !== char) {
          return false
        }

        index += step
      }

      if (forward) {
        start = index
      } else {
        end = index + 1
      }

      return true
    }

    blank()
    signed()

    for (const lead of leads) {
      if (match(lead, true)) {
        break
      }
    }

    blank()
    signed()

    if (trail) {
      match(trail, false)
    }

    blank()

    return { negative, sign, body: items.slice(start, end) }
  }

  const marksOf = (body: Item[]): Found | undefined => {
    const digits: Item[] = []
    const marks: Mark[] = []

    for (const item of body) {
      const digit = digitOf(item.char)
      const mark = decimals.has(item.char) || GROUPS.has(item.char) || GROUP_SPACE.test(item.char) || item.char === reading

      if (digit !== undefined) {
        digits.push({ char: digit, offset: item.offset })
      } else if (!mark || marks.at(-1)?.at === digits.length) {
        return
      } else {
        marks.push({ char: GROUP_SPACE.test(item.char) ? ' ' : folded(item.char), item, at: digits.length })
      }
    }

    return { digits, marks }
  }

  const foreign = (found: Found) => {
    const { marks } = found
    const first = marks[0]!.char
    const last = marks.at(-1)!.char

    if (GROUPS.has(first) && marks.every(mark => mark.char === first) && (marks.length > 1 || !decimals.has(first))) {
      return readAs(found, undefined, first, [THREES, sizes])
    }

    const separator = marks.length === 1 ? '' : first

    return decimals.has(last) && (separator === '' || GROUPS.has(separator)) ?
      readAs(found, last, separator, [THREES, sizes]) :
      undefined
  }

  const parse = (text: string): Reading | undefined => {
    const { negative, sign, body } = strip(scan(text))
    const found = marksOf(body)
    const local = found && readAs(found, decimal, groupChar, [sizes])
    const reading = local ?? (found && found.marks.length > 0 ? foreign(found) : undefined)

    return reading && { ...reading, negative, sign }
  }

  const formatted = (text: string) => {
    const { negative, sign, body } = strip(scan(text))
    let raw = negative ? '-' : ''
    const sources = negative ? [sign!] : []

    for (const item of body) {
      const digit = digitOf(item.char)
      const skipped = item.char === reading || (spaced && GROUP_SPACE.test(item.char))
      const signed = raw === '' && minuses.has(item.char)

      if (digit !== undefined || signed || (!skipped && decimals.has(item.char))) {
        raw += digit ?? (signed ? '-' : '.')
        sources.push(item.offset)
      } else if (!skipped) {
        return
      }
    }

    return { raw, sources }
  }

  return { digitOf, formatted, parse }
}

/**
 * Masks a field as a number or a currency amount, shown the way `Intl.NumberFormat` shows it in the locale.
 * @param options The locale, the currency or affixes, separators, digit limits and bounds.
 * @returns The mask, for `mask` wherever a mask is taken, with `pad`.
 * @throws {TypeError} For options that contradict each other or are out of range.
 */
export function numberMask(options: NumberMaskOptions = {}): NumberMask {
  const config = configure(options ?? {})
  const { decimals, integers, max, maximum, min, minimum, minuses, negatives } = config
  const render = renderer(config)
  const { digitOf, formatted, parse } = reader(config, render)

  const holds = (raw: string) => {
    const [integer = '', fraction] = raw.replace('-', '').split('.', 2)

    return DRAFT.test(raw) &&
      (negatives || !raw.startsWith('-')) &&
      integer.length <= integers &&
      (fraction === undefined || (maximum > 0 && fraction.length <= maximum))
  }

  const keep = (raw: string) => {
    const trimmed = DRAFT.test(raw) && raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw

    return [raw, trimmed].find(value => holds(value)) ?? ''
  }

  const complete = (raw: string) =>
    WHOLE.test(raw) &&
    (min === undefined || compare(raw, min) >= 0) &&
    (max === undefined || compare(raw, max) <= 0)

  const make = (raw: string, start: number, end = start, direction: SelectionDirection = 'none'): MaskState => {
    const { text } = render(raw)
    const clamp = (offset: number) => Math.max(0, Math.min(offsetValue(offset), text.length))
    const [from, to] = [clamp(start), clamp(end)]

    return {
      raw,
      formatted: text,
      selection: { start: Math.min(from, to), end: Math.max(from, to), direction },
      complete: complete(raw)
    }
  }

  const at = (raw: string, index: number) => make(raw, caretAt(render(raw), raw, index))

  const located = ({ raw, sources }: { raw: string, sources: number[] }, text: string, caret?: number) => {
    if (caret === undefined) {
      return make(raw, Infinity)
    }

    const limit = wholeOffset(text, caret)

    return at(raw, sources.filter(source => source < limit).length)
  }

  const whole = (text: string) => {
    const reading = parse(text)
    const joined = reading && join(reading, true)

    return joined && holds(joined.raw) ? joined : undefined
  }

  const fromText = (text: string, caret?: number) => {
    const joined = whole(text)

    return joined ? located(joined, text, caret) : make('', 0)
  }

  const fromFormatted = (text: string, caret?: number, previous?: MaskState) => {
    const read = formatted(text)

    if (read && holds(read.raw)) {
      return located(read, text, caret)
    }

    return previous ?? make('', 0)
  }

  const select = (state: MaskState, start: number, end: number, direction: SelectionDirection) => {
    const next = make(state.raw, offsetValue(start), offsetValue(end), direction)
    const current = state.selection

    return next.selection.start === current.start &&
      next.selection.end === current.end &&
      direction === current.direction ?
      state :
      next
  }

  const paste = (state: MaskState, piece: string, i: number, j: number) => {
    const head = state.raw.slice(0, i)
    const reading = parse(piece)
    const inserted = reading ? join(reading, !/\d/.test(head)).raw : ''
    const front = head + inserted
    const next = front + state.raw.slice(j)

    return inserted !== '' && holds(next) ? at(next, front.length) : state
  }

  const point = (state: MaskState, i: number, j: number) => {
    if (maximum === 0) {
      return state
    }

    const { raw } = state
    const head = raw.slice(0, i)
    const tail = raw.slice(j)

    if (`${head}${tail}`.includes('.')) {
      const end = render(raw).ends[i]!

      return collapsed(state) && raw[i] === '.' ? select(state, end, end, 'none') : state
    }

    const before = /\d/.test(head) ? head : `${head}0`
    const next = `${before}.${tail}`

    return holds(next) ? at(next, before.length + 1) : state
  }

  const zeroed = (state: MaskState, next: string) => {
    const signed = next.startsWith('-') ? 1 : 0
    const filled = `${next.slice(0, signed)}0${next.slice(signed)}`

    if (!holds(filled)) {
      return state
    }

    const layout = render(filled)

    return make(filled, layout.starts[signed]!, layout.ends[signed]!)
  }

  const sign = (state: MaskState, i: number, j: number) => {
    const { raw } = state

    if (!negatives) {
      return state
    }

    if (!collapsed(state)) {
      const next = `${raw.slice(0, i)}-${raw.slice(j)}`

      if (next[1] === '.') {
        return zeroed(state, next)
      }

      return holds(next) ? at(next, i + 1) : state
    }

    return raw.startsWith('-') ? at(raw.slice(1), Math.max(i - 1, 0)) : at(`-${raw}`, i + 1)
  }

  const typed = (state: MaskState, char: string, i: number, j: number) => {
    const digit = digitOf(char)

    if (digit !== undefined) {
      const next = state.raw.slice(0, i) + digit + state.raw.slice(j)

      return holds(next) ? at(next, i + 1) : state
    }

    if (decimals.has(char)) {
      return point(state, i, j)
    }

    return minuses.has(char) ? sign(state, i, j) : state
  }

  const remove = (state: MaskState, from: number, to: number) => {
    const { raw } = state
    const next = raw.slice(0, from) + raw.slice(to)
    const signed = next.startsWith('-') ? 1 : 0

    if (next[signed] !== '.') {
      return holds(next) ? at(next, from) : state
    }

    const restored = zeroed(state, next)

    return restored.raw === raw ? state : restored
  }

  const insert = (state: MaskState, change: Extract<Edit, { text: string }>, i: number, j: number) => {
    const { text } = change

    if (text === '') {
      return state
    }

    const char = change.type === 'insert' && [...text].length === 1
    const skip = i === 0 && j === 0 && state.raw.startsWith('-') && !(char && minuses.has(text)) ? 1 : 0

    return char ? typed(state, text, i + skip, j + skip) : paste(state, text, i + skip, j + skip)
  }

  const edit = (state: MaskState, change: Edit): MaskState => {
    if (change.type === 'select') {
      return select(state, change.start, change.end, change.direction ?? 'none')
    }

    const { raw, selection } = state
    const layout = render(raw)
    const i = indexAt(layout, selection.start)
    const j = indexAt(layout, selection.end)

    if (change.type === 'insert' || change.type === 'paste') {
      return insert(state, change, i, j)
    }

    if (i !== j) {
      return remove(state, i, j)
    }

    if (!collapsed(state)) {
      const start = wholeOffset(state.formatted, selection.start)

      return select(state, start, start, 'none')
    }

    if (change.type === 'deleteBackward') {
      return i === 0 ? state : remove(state, i - 1, i)
    }

    return i === raw.length ? state : remove(state, i, i + 1)
  }

  const pad = (raw: string) => {
    if (!holds(raw) || !/\d/.test(raw) || minimum === 0) {
      return raw
    }

    const [integer, fraction = ''] = raw.split('.', 2)

    return `${integer}.${fraction.padEnd(minimum, '0')}`
  }

  return Object.freeze({
    type: 'number',
    version: 1,
    createState: fromText,
    createStateFromFormatted: fromFormatted,
    createStateFromRaw(raw: string, selection?: MaskSelection) {
      const kept = keep(raw)

      return selection ?
        make(kept, selection.start, selection.end, selection.direction) :
        make(kept, Infinity)
    },
    applyEdit: edit,
    rawIndex: (raw: string, offset: number) => indexAt(render(raw), offset),
    pad
  } as const)
}
