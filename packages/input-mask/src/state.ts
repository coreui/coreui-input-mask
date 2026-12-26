import { type MaskKind, checkKind } from './kind.ts'
import {
 type Mask, type Token, accept, resolveMask, tokenAt
} from './mask.ts'

export type SelectionDirection = 'forward' | 'backward' | 'none'

export type MaskSelection = {
  readonly start: number
  readonly end: number
  readonly direction: SelectionDirection
}

export type MaskState = {
  readonly raw: string
  readonly formatted: string
  readonly selection: MaskSelection
  readonly complete: boolean
}

export type Edit =
  | { type: 'insert'; text: string }
  | { type: 'paste'; text: string }
  | { type: 'deleteBackward' }
  | { type: 'deleteForward' }
  | { type: 'select'; start: number; end: number; direction?: SelectionDirection }

type Content = {
  readonly chars: readonly string[]
  readonly typed?: string
}

export type Read = Content & {
  readonly dropped: readonly string[]
  readonly literals: number
  readonly position: number
  readonly sources: readonly number[]
  readonly typed: string
}

const DATA_ONLY = -1

const literalAt = (run: readonly string[], slot: Token, text: string, from: number) => {
  const isData = run.map(literal => accept(slot, literal) !== undefined)
  const char = String.fromCodePoint(text.codePointAt(0)!)

  if (accept(slot, char) === undefined) {
    const next = run.indexOf(char, from)

    return /\s/.test(char) && isData.slice(from, next).includes(true) ? -1 : next
  }

  return run.findIndex((_, start) => {
    const end = isData.indexOf(false, start)
    const group = run.slice(start, end === -1 ? undefined : end).join('')

    return (
      start >= from &&
      isData[start] &&
      (start === from || !isData[start - 1]) &&
      (text.startsWith(group) || group.startsWith(text))
    )
  })
}

export function readFormatted(mask: Mask, text: string, from = 0, literal = 0): Read {
  const chars: string[] = []
  const dropped: string[] = []
  const sources: number[] = []
  const first = Math.min(literal, 0)
  let literals = 0
  let position = from
  let offset = 0

  for (const char of text) {
    const token = tokenAt(mask, position)
    const slot = tokenAt(mask, from + chars.length)
    const match =
      literal === DATA_ONLY ? -1 : literalAt(token.before, slot, text.slice(offset), literal)
    const accepted = match === -1 && position < mask.tokens.length ? accept(slot, char) : undefined

    if (match >= 0) {
      literals++
      literal = match + 1
    } else if (accepted === undefined) {
      dropped.push(char)
    } else {
      chars.push(accepted)
      sources.push(offset)
    }

    if (match === -1 && (accepted !== undefined || (position > 0 && char === token.placeholder))) {
      position++
      literal = first
    }

    offset += char.length
  }

  const onlyLiterals = literal > 0 && dropped.length === 0 && chars.length === 0

  return {
    chars,
    dropped,
    literals,
    position: onlyLiterals ? literal : 0,
    sources,
    typed: onlyLiterals ? text : ''
  }
}

export const readData = (mask: Mask, text: string, from = 0) =>
  readFormatted(mask, text, from, DATA_ONLY)

export function readText(mask: Mask, text: string, from = 0, literal = 0): Read {
  const data = readData(mask, text, from)

  return data.dropped.length === 0 ? data : readFormatted(mask, text, from, literal)
}

export const wholeOffset = (text: string, offset: number) =>
  offset > 0 && offset < text.length && text.codePointAt(offset - 1)! > 0xFFFF ? offset - 1 : offset

export const fits = (mask: Mask, chars: readonly string[], from: number) =>
  chars.every((char, index) => {
    const token = mask.tokens[from + index]

    return token !== undefined && accept(token, char) === char
  })

const formatChars = (mask: Mask, chars: readonly string[]) => {
  let formatted = ''

  for (const [index, char] of chars.entries()) {
    formatted += mask.tokens[index]!.before.join('') + char
  }

  if (chars.length > 0) {
    for (const token of mask.tokens.slice(chars.length)) {
      if (token.placeholder === undefined) {
        return formatted
      }

      formatted += token.before.join('') + token.placeholder
    }

    formatted += mask.suffix
  }

  return formatted
}

export const offsetOf = (mask: Mask, chars: readonly string[], index: number) => {
  let offset = 0

  for (let i = 0; i < index; i++) {
    offset += mask.tokens[i]!.before.join('').length + chars[i]!.length
  }

  return index < chars.length ? offset + mask.tokens[index]!.before.join('').length : offset
}

export function patternRawIndex(mask: Mask, raw: string, offset: number): number {
  let end = 0
  let index = 0

  for (const char of raw) {
    end += mask.tokens[index]!.before.join('').length + char.length

    if (end > offset) {
      break
    }

    index++
  }

  return index
}

export const after = (mask: Mask, chars: readonly string[], index: number) =>
  index === 0 ? 0 : offsetOf(mask, chars, index - 1) + chars[index - 1]!.length

export const offsetValue = (offset: unknown) =>
  typeof offset === 'number' && !Number.isNaN(offset) ? offset : 0

export const build = (
  mask: Mask,
  { chars, typed = '' }: Content,
  start: number,
  end = start,
  direction: SelectionDirection = 'none'
): MaskState => {
  const text = formatChars(mask, chars)
  const filled = after(mask, chars, chars.length)
  const formatted = text + typed
  const next = filled + tokenAt(mask, chars.length).before.join('').length
  const limit = text.length > filled ? next : formatted.length
  const clamp = (offset: number) => Math.max(0, Math.min(offsetValue(offset), limit))
  const [from, to] = [clamp(start), clamp(end)]

  return {
    raw: chars.join(''),
    formatted,
    selection: { start: Math.min(from, to), end: Math.max(from, to), direction },
    complete: chars.length === mask.tokens.length && !typed
  }
}

export const stateOf = (mask: Mask, read: Read, text: string, caret = Infinity): MaskState => {
  const { chars, sources, typed } = read
  const limit = wholeOffset(text, caret)
  const before = Math.min(sources.filter(source => source < limit).length, chars.length)

  return build(mask, read, typed || caret === Infinity ? limit : after(mask, chars, before))
}

export const withSelection = (mask: Mask, content: Content, selection?: MaskSelection) =>
  selection ?
    build(mask, content, selection.start, selection.end, selection.direction) :
    build(mask, content, Infinity)

export const typedOf = (mask: Mask, { raw, formatted }: MaskState) =>
  formatted.slice(formatChars(mask, [...raw]).length)

const select = (
  mask: Mask,
  state: MaskState,
  start: number,
  end: number,
  direction: SelectionDirection
) => {
  const shown = { chars: [...state.raw], typed: typedOf(mask, state) }
  const next = build(mask, shown, start, end, direction)
  const current = state.selection

  return next.selection.start === current.start &&
    next.selection.end === current.end &&
    direction === current.direction ?
    state :
    next
}

export const locate = (mask: Mask, state: MaskState) => {
  const { raw, formatted, selection } = state
  const chars = [...raw]
  const start = wholeOffset(formatted, selection.start)
  const end = wholeOffset(formatted, selection.end)
  const i = patternRawIndex(mask, raw, start)
  const j = patternRawIndex(mask, raw, end)
  const left = formatted.slice(after(mask, chars, i), start)
  const shown = typedOf(mask, state)

  return {
    chars,
    start,
    end,
    i,
    j,
    head: chars.slice(0, i),
    tail: chars.slice(j),
    left,
    shown,
    typed: shown && i === chars.length ? left : ''
  }
}

export type Place = ReturnType<typeof locate>

export const readInsertion = (
  mask: Mask,
  { i, chars, left, typed }: Place,
  text: string
) => {
  const last = i === chars.length
  const slot = tokenAt(mask, i)
  const [first] = slot.before
  const { position } = readFormatted(mask, left, i)
  const single = text.length === 1
  const again =
    !single &&
    first !== undefined &&
    text.startsWith(first) &&
    accept(slot, first) === undefined
  const inside = last && position > 0 && position < slot.before.length
  const joins = typed ? text && !again : single && inside

  if (!joins) {
    return readText(mask, text, i, last || again ? 0 : position)
  }

  const read = readText(mask, left + text, i)

  return read.sources.at(-1)! < left.length ? readData(mask, '') : read
}

export const passLiterals = (
  mask: Mask,
  { start, end, i, j, head, tail, left, shown }: Place,
  read: Read,
  own = true
): MaskState | undefined => {
  if (tail.length > 0 && i !== j) {
    return undefined
  }

  const chars = [...head, ...tail]
  const filled = after(mask, chars, i)

  if (formatChars(mask, chars).length === filled) {
    const typed = start === end && shown.startsWith(read.typed) ? shown : read.typed

    return read.typed && (start !== end || read.typed !== left) ?
      build(mask, { chars, typed }, filled + read.typed.length) :
      undefined
  }

  const passed = tokenAt(mask, i).before.slice(0, read.position).join('')

  return own && passed.length > left.length ?
    build(mask, { chars, typed: shown }, filled + passed.length) :
    undefined
}

const insert = (mask: Mask, state: MaskState, text: string) => {
  const place = locate(mask, state)
  const { i, head, tail } = place
  const read = readInsertion(mask, place, text)

  for (let k = read.chars.length; k > 0; k--) {
    if (fits(mask, tail, i + k)) {
      const chars = [...head, ...read.chars.slice(0, k), ...tail]

      return build(mask, { chars }, after(mask, chars, i + k))
    }
  }

  return passLiterals(mask, place, read) ?? state
}

const remove = (mask: Mask, state: MaskState, type: Edit['type']) => {
  const { chars, start, end, i, j, shown } = locate(mask, state)
  const backward = start === end && type === 'deleteBackward'
  const last = state.formatted.length - shown.length
  const to = backward ? wholeOffset(state.formatted, start - 1) : start

  if (to >= last && to < state.formatted.length) {
    return build(mask, { chars, typed: shown.slice(0, to - last) }, to)
  }

  if (start !== end && i === j) {
    return select(mask, state, start, start, 'none')
  }

  const from = backward ? i - 1 : i
  const tail = chars.slice(start === end ? from + 1 : j)

  return from < 0 || from === chars.length || !fits(mask, tail, from) ?
    state :
    build(mask, { chars: [...chars.slice(0, from), ...tail] }, backward ? offsetOf(mask, chars, from) : start)
}

export const patternEdit = (mask: Mask, state: MaskState, edit: Edit): MaskState => {
  switch (edit.type) {
    case 'select': {
      return select(mask, state, edit.start, edit.end, edit.direction ?? 'none')
    }

    case 'insert':
    case 'paste': {
      return insert(mask, state, edit.text)
    }

    default: {
      return remove(mask, state, edit.type)
    }
  }
}

const kindOf = (mask: Mask | MaskKind): MaskKind | undefined =>
  mask.type === 'pattern' ? undefined : checkKind(mask)

/**
 * Reads text into a mask the way the field reads pasted text.
 * @param mask A compiled mask, or a kind made by `dateMask`, `listMask`, `numberMask` or `regexpMask`.
 * @param text Formatted or unformatted text, read as pasted text is; give a raw number to `createStateFromRaw`.
 * @param caret The caret offset in `text`; the end when omitted.
 * @returns The state of the text.
 */
export function createState(mask: Mask | MaskKind, text = '', caret?: number): MaskState {
  const kind = kindOf(mask)
  const value = `${text ?? ''}`

  return kind ?
    kind.createState(value, caret) :
    stateOf(mask as Mask, readText(mask as Mask, value), value, caret)
}

export function createStateFromFormatted(
  mask: Mask | MaskKind,
  text: string,
  caret?: number,
  previous?: MaskState
): MaskState {
  const kind = kindOf(mask)
  const value = `${text ?? ''}`

  return kind ?
    kind.createStateFromFormatted(value, caret, previous) :
    stateOf(mask as Mask, readFormatted(mask as Mask, value), value, caret)
}

/**
 * Reads a raw value into a mask.
 * @param mask A compiled mask, or a kind made by `dateMask`, `listMask`, `numberMask` or `regexpMask`.
 * @param raw The raw value: the characters of the slots, or the decimal string of a number.
 * @param selection The selection to keep; the end of the value when omitted.
 * @returns The state of the raw value.
 */
export function createStateFromRaw(
  mask: Mask | MaskKind,
  raw: string,
  selection?: MaskSelection
): MaskState {
  const kind = kindOf(mask)

  const value = `${raw ?? ''}`

  return kind ?
    kind.createStateFromRaw(value, selection) :
    withSelection(mask as Mask, readData(mask as Mask, value), selection)
}

/**
 * Applies one edit to a state, as the field does: `insert` and `paste` with `text`, `deleteBackward`, `deleteForward`, or `select` with `start` and `end`.
 * @param mask A compiled mask, or a kind made by `dateMask`, `listMask`, `numberMask` or `regexpMask`.
 * @param state The state before the edit.
 * @param edit `insert`, `paste`, `deleteBackward`, `deleteForward` or `select`.
 * @returns The state after the edit; the same state when the mask refuses it.
 */
export function applyEdit(mask: Mask | MaskKind, state: MaskState, edit: Edit): MaskState {
  const kind = kindOf(mask)

  return kind ? kind.applyEdit(state, edit) : patternEdit(mask as Mask, state, edit)
}

export function rawIndex(mask: Mask | MaskKind, raw: string, offset: number): number {
  const kind = kindOf(mask)

  return kind ? kind.rawIndex(raw, offset) : patternRawIndex(mask as Mask, raw, offset)
}

/**
 * Formats text with a mask, without a DOM.
 * @param text Formatted or unformatted text, read as pasted text is.
 * @param mask A pattern, a compiled mask or a kind.
 * @returns The text the field would show.
 */
export function format(text: string, mask: Mask | MaskKind | string): string {
  return createState(resolveMask(mask), text).formatted
}

/**
 * Reads the raw value of formatted text, without a DOM.
 * @param text Formatted text.
 * @param mask A pattern, a compiled mask or a kind.
 * @returns The raw value, without literals.
 */
export function unformat(text: string, mask: Mask | MaskKind | string): string {
  return createStateFromFormatted(resolveMask(mask), text).raw
}
