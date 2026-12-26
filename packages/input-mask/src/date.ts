import type { MaskKind } from './kind.ts'
import {
  type Edit, type MaskSelection, type MaskState, type SelectionDirection, offsetValue
} from './state.ts'

export type DateMaskOptions = {
  /**
   * The order and the separators of the field: `yyyy`, `MM`, `dd`, `HH`, `mm` and `ss`, each at most once, with a separator between any two. `\` makes the next letter a part of the separator.
   */
  format: string
  /**
   * The latest complete value, written like a complete raw value of the format: `'2026-12-31'`, `'18:00'`.
   */
  max?: string
  /**
   * The earliest complete value, written like `max`.
   */
  min?: string
}

type Section = {
  before: string
  length: number
  max: number
  min: number
  unit: number
}

type Place = [index: number, inside: number]

type Reading = { parts: string[], place?: Place }

const UNITS: Record<string, [length: number, min: number, max: number]> = {
  yyyy: [4, 1, 9999],
  MM: [2, 1, 12],
  dd: [2, 1, 31],
  HH: [2, 0, 23],
  mm: [2, 0, 59],
  ss: [2, 0, 59]
}
const TOKENS = Object.keys(UNITS)
const PIECES = /(yyyy|MM|dd|HH|mm|ss)|\\(.)|./gsu
const JOINS = ['', '-', '-', 'T', ':', ':']
const SEPARATOR = /[\s/.,:-]/
const FULL_WIDTH = /[\u{FF01}-\u{FF5E}]/gu
const ARABIC = /[\u{660}-\u{669}\u{6F0}-\u{6F9}]/gu
const BIDI = /[\u{61C}\u{200E}\u{200F}\u{202A}-\u{202E}\u{2066}-\u{2069}]/gu

const fail = (message: string): never => {
  throw new TypeError(`Input mask date ${message}.`)
}

const ascii = (text: string) =>
  text
    .replaceAll(FULL_WIDTH, char => String.fromCodePoint(char.codePointAt(0)! - 0xFE_E0))
    .replaceAll(ARABIC, char => String(char.codePointAt(0)! % 16))
    .replaceAll(BIDI, '')
    .replaceAll(/\s/g, ' ')

const squeeze = (text: string) =>
  ascii(text)
    .replaceAll(/ +/g, ' ')
    .replaceAll(/ ?([/.,:-]) ?/g, '$1')

const clean = (text: string) => squeeze(text).trim()

const literal = (text: string) => text.replaceAll(/[$()*+\-./?[\\\]^{|}]/g, String.raw`\$&`)

const digits = ({ length }: Section) => String.raw`(\d{0,${length}})`

const parseFormat = (format: unknown) => {
  const sections: Section[] = []
  let before = ''

  for (const [piece, token, escaped] of String(format ?? '').matchAll(PIECES)) {
    if (token === undefined) {
      if (/\p{Nd}/u.test(piece) || (escaped === undefined && /[\p{L}\\]/u.test(piece))) {
        fail(`does not know "${piece}" in the format`)
      }

      before += escaped ?? piece
    } else {
      const [length, min, max] = UNITS[token]!
      const unit = TOKENS.indexOf(token)

      if (sections.length > 0 ? squeeze(before) === '' : before !== '') {
        fail('needs a format that begins with a token and has a separator between any two')
      }

      sections.push({
        before,
        length,
        max,
        min,
        unit
      })
      before = ''
    }
  }

  const order = sections.map((_, index) => index).toSorted((a, b) => sections[a]!.unit - sections[b]!.unit)

  if (order.length === 0 || order.some((index, position) => sections[index]!.unit !== sections[order[0]!]!.unit + position)) {
    fail('needs a format with each token once and no unit left out between two others')
  }

  return { order, sections, tail: before }
}

const nested = (chunks: string[]) => {
  let source = ''

  for (const chunk of chunks.toReversed()) {
    source = `${chunk}(?:${source})?`
  }

  return new RegExp(`^${source}$`, 'd')
}

/**
 * Masks a field as a date, a time or both, in numbers and in the order the format gives.
 * @param options The format and the bounds.
 * @returns The mask, for `mask` wherever a mask is taken.
 * @throws {TypeError} For a format or a bound that cannot be read.
 */
export function dateMask(options: DateMaskOptions): MaskKind {
  const { format, max, min } = options ?? {}
  const { order, sections, tail } = parseFormat(format)
  const last = sections.length - 1
  const inOrder = sections.map((_, index) => index)
  const empty = () => sections.map(() => '')
  const join = (index: number, position: number) => (position === 0 ? '' : JOINS[sections[index]!.unit]!)

  const raws = new RegExp(`^${order.map((index, position) => join(index, position) + digits(sections[index]!)).join('')}$`, 'd')
  const after = (index: number) => ascii(sections[index + 1]?.before ?? tail)
  const shown = nested(sections.map((section, index) =>
    literal(ascii(section.before)) + digits(section) + (index === last ? `(${literal(ascii(tail))})?` : '')))
  const closers = sections.map((_, index) => {
    const own = literal(squeeze(after(index)).trim())

    return `(?:[\\s/.,:${(sections[index + 1]?.unit ?? 0) > 3 ? '' : '-'}]${own && `| ?${own} ?`})`
  })
  const written = nested(sections.map(({ length }, index) => {
    const short = length === 2 ? String.raw`\d(?=${closers[index]}|$)` : String.raw`\d{1,3}(?=$)`

    return String.raw`(\d{${length}}|${short})${closers[index]}?`
  }))

  const read = (pattern: RegExp, text: string, target: number[], caret?: number): Reading | undefined => {
    const match = pattern.exec(text)

    if (!match) {
      return
    }

    const parts = empty()
    let place: Place = [0, 0]

    for (const [position, index] of target.entries()) {
      const [start, end] = match.indices![position + 1] ?? [Infinity, 0]
      const part = match[position + 1] ?? ''
      const closed = end < text.length || (index === last && /\D$/.test(text.slice(0, start)))

      parts[index] = pattern === written && closed && part.length === 1 && sections[index]!.length === 2 ? `0${part}` : part

      if (caret !== undefined && start <= caret) {
        place = [index, start === caret ? 0 : parts[index].length - Math.max(0, end - caret)]
      }
    }

    return { parts, place: caret === undefined ? undefined : place }
  }

  const isFull = (parts: string[], index: number) => parts[index]!.length === sections[index]!.length
  const full = (parts: string[]) => parts.every((_, index) => isFull(parts, index))

  const exists = (parts: string[]) => {
    const [year = 0, month, day = 1] = TOKENS.map((_, unit) => {
      const index = sections.findIndex(section => section.unit === unit)

      return index === -1 ? undefined : Number(parts[index])
    })

    return full(parts) &&
      sections.every((section, index) => Number(parts[index]) >= section.min && Number(parts[index]) <= section.max) &&
      (month === undefined || day <= new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate())
  }

  const fromRaw = (raw: string) => (raw === '' ? empty() : read(raws, raw, order)?.parts)

  const toRaw = (parts: string[]) =>
    (parts.some(Boolean) ? order.map((index, position) => join(index, position) + parts[index]!).join('') : '')

  const bound = (value: unknown, name: string) => {
    if (value !== undefined && !(typeof value === 'string' && exists(fromRaw(value) ?? []))) {
      fail(`needs ${name} as a complete raw value of the format`)
    }
  }

  bound(min, 'min')
  bound(max, 'max')

  if (min !== undefined && max !== undefined && min > max) {
    fail('needs min no later than max')
  }

  const layout = (parts: string[], open = false) => {
    const count = parts.findLastIndex(Boolean) + 1 + Number(open)
    const starts: number[] = []
    let text = ''

    for (const [index, part] of parts.slice(0, count).entries()) {
      text += sections[index]!.before
      starts.push(text.length)
      text += part
    }

    return { starts, text: isFull(parts, last) ? text + tail : text }
  }

  const offsets = (parts: string[]) =>
    layout(parts).starts.flatMap((start, index) => [...parts[index]!].map((_, inside) => start + inside))

  const make = (
    parts: string[],
    start: number,
    end = start,
    direction: SelectionDirection = 'none',
    open = false
  ): MaskState => {
    const raw = toRaw(parts)
    const { text } = layout(parts, open)
    const clamp = (offset: number) => Math.max(0, Math.min(offsetValue(offset), text.length))
    const [from, to] = [clamp(start), clamp(end)]

    return {
      raw,
      formatted: text,
      selection: { start: Math.min(from, to), end: Math.max(from, to), direction },
      complete: exists(parts) && (min === undefined || raw >= min) && (max === undefined || raw <= max)
    }
  }

  const at = (parts: string[], place: Place | undefined, open = false) =>
    make(parts, place ? (layout(parts, open).starts[place[0]] ?? Infinity) + place[1] : Infinity, undefined, 'none', open)

  const placeOf = (parts: string[], offset: number): Place => {
    const { starts } = layout(parts, true)
    const index = Math.max(0, starts.findLastIndex(start => start <= offset))

    return [index, Math.min(offset - starts[index]!, parts[index]!.length)]
  }

  const fromOwn = (text: string, caret?: number) => {
    const plain = ascii(text)
    const left = ascii(text.slice(0, caret))

    return read(shown, plain, inOrder, caret && left.length) ??
      read(shown, plain.trim(), inOrder, caret && left.trimStart().length)
  }

  const separators = (text: string) => shown.exec(ascii(text))?.filter(part => part !== undefined).length ?? Infinity

  const whole = (text: string, caret?: number) => {
    const own = fromOwn(text, caret)

    if (own?.parts.slice(0, own.parts.findLastIndex(Boolean)).includes('')) {
      return own
    }

    const value = clean(text)
    const limit = caret && squeeze(text.slice(0, caret)).trimStart().length
    const iso = read(raws, value.replace(' ', 'T'), order, limit)

    return read(written, value, inOrder, limit) ?? (iso && full(iso.parts) ? iso : own)
  }

  const fromText = (text: string, caret?: number) => {
    const reading = whole(text, caret)

    return reading ? at(reading.parts, reading.place) : make(empty(), 0)
  }

  const type = (parts: string[], [index, inside]: Place, char: string) => {
    const { before, length } = sections[index]!
    const part = parts[index]!

    if (/\d/.test(char)) {
      const [target, offset] = inside === length && index < last ? [index + 1, 0] : [index, inside]
      const old = parts[target]!

      return old.length < sections[target]!.length ?
        { parts: parts.with(target, old.slice(0, offset) + char + old.slice(offset)), place: [target, offset + 1] as Place } :
        undefined
    }

    if (inside === 0 && before.length > 1 && ascii(before).includes(char) && isFull(parts, index - 1)) {
      return { parts, place: [index, 0] as Place, open: true }
    }

    const closes = SEPARATOR.test(char) || after(index).includes(char)
    const short = length === 2 && part.length === 1

    if (!closes || inside !== part.length || !(short || (isFull(parts, index) && after(index) !== ''))) {
      return
    }

    return {
      parts: parts.with(index, part.padStart(length, '0')),
      place: (index < last ? [index + 1, 0] : [index, length + tail.length]) as Place,
      open: index < last
    }
  }

  const cut = (parts: string[], start: number, end: number) => {
    const { starts } = layout(parts)

    return parts.map((part, index) =>
      part.slice(0, Math.max(0, start - (starts[index] ?? 0))) + part.slice(Math.max(0, end - (starts[index] ?? 0))))
  }

  const insert = (state: MaskState, parts: string[], text: string) => {
    const { start, end } = state.selection
    const kept = cut(parts, start, end)

    if (start === 0 && !kept.some(Boolean)) {
      const reading = whole(text)

      return reading && reading.parts.some(Boolean) ? at(reading.parts, undefined) : state
    }

    const chars = [...squeeze(text)]
    let next: ReturnType<typeof type>
    let from = { parts: kept, place: placeOf(parts, start) }

    for (const [index, char] of chars.entries()) {
      const step = type(from.parts, from.place, char)
      const edge = char === ' ' && (index === 0 || index === chars.length - 1)

      if (!step && !edge) {
        return state
      }

      next = step ?? next
      from = next ?? from
    }

    return next && (start === end || next.parts !== kept) ? at(next.parts, next.place, next.open && next.place[0] === layout(next.parts).starts.length) : state
  }

  const remove = (state: MaskState, parts: string[], start: number, end: number, caret: number) => {
    const next = cut(parts, start, end)
    const closes = start >= layout(parts).text.length && start < Math.min(end, state.formatted.length)

    return toRaw(next) !== state.raw || closes ? make(next, caret) : undefined
  }

  const edit = (state: MaskState, change: Edit): MaskState => {
    const parts = fromRaw(state.raw)!
    const { start, end, direction } = state.selection
    const closed = layout(parts)
    const select = (from: number, to: number, way: SelectionDirection) => {
      const next = make(parts, from, to, way, state.formatted.length > closed.text.length)
      const { selection } = next

      return selection.start === start && selection.end === end && selection.direction === direction ? state : next
    }

    if (change.type === 'select') {
      return select(change.start, change.end, change.direction ?? 'none')
    }

    if (change.type === 'insert' || change.type === 'paste') {
      return insert(state, parts, change.text)
    }

    if (start !== end) {
      return remove(state, parts, start, end, start) ?? select(start, start, 'none')
    }

    const back = change.type === 'deleteBackward'
    const outside = start - Number(back)
    const target = outside >= closed.text.length ?
      outside :
      (back ? offsets(parts).findLast(offset => offset < start) : offsets(parts).find(offset => offset >= start))

    return target === undefined ? state : remove(state, parts, target, target + 1, back ? target : start) ?? state
  }

  const replaced = (text: string, caret?: number) => {
    const reading = whole(text, caret)

    return reading && full(reading.parts) && ascii(text).replaceAll(/\D/g, '').length === reading.parts.join('').length ?
      reading :
      undefined
  }

  const fromFormatted = (text: string, caret?: number, previous?: MaskState) => {
    if (previous && (caret ?? text.length) === text.length && text.startsWith(previous.formatted)) {
      const { length } = previous.formatted
      const before = edit(previous, { type: 'select', start: length, end: length })
      const next = edit(before, { type: 'insert', text: text.slice(length) })

      if (next !== before || text.length === length) {
        return next
      }
    }

    const reading = fromOwn(text, caret) ?? replaced(text, caret)

    return reading && (!previous || separators(text) >= separators(previous.formatted) || previous.formatted.startsWith(text)) ?
      at(reading.parts, reading.place) :
      previous ?? make(empty(), 0)
  }

  return Object.freeze({
    type: 'date',
    version: 1,
    createState: fromText,
    createStateFromFormatted: fromFormatted,
    createStateFromRaw(raw: string, selection?: MaskSelection) {
      const parts = fromRaw(raw) ?? empty()

      return selection ?
        make(parts, selection.start, selection.end, selection.direction) :
        make(parts, Infinity)
    },
    applyEdit: edit,
    rawIndex: (raw: string, offset: number) => offsets(fromRaw(raw)!).filter(start => start < offset).length
  } as const)
}
