import { type MaskKind, checkKind } from './kind.ts'
import { type Mask, accept, resolveMask } from './mask.ts'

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

export type ReadEvent = (kind: 'data' | 'drop' | 'guide' | 'literal' | 'end', offset: number) => void

export function readData(mask: Mask, text: string, from = 0, on?: ReadEvent): string[] {
  const chars: string[] = []
  let offset = 0

  for (const char of text) {
    const token = mask.tokens[from + chars.length]

    if (!token) {
      break
    }

    const accepted = accept(token, char)

    if (accepted !== undefined) {
      chars.push(accepted)
    }

    on?.(accepted === undefined ? 'drop' : 'data', offset)
    offset += char.length
  }

  on?.('end', offset)

  return chars
}

export function readFormatted(
  mask: Mask,
  text: string,
  from = 0,
  literal = 0,
  on?: ReadEvent
): string[] {
  const chars: string[] = []
  let position = from
  let offset = 0

  for (const char of text) {
    const token = mask.tokens[position]

    if (!token) {
      break
    }

    const match = token.before.indexOf(char, literal)

    if (match === -1) {
      const guide = char === token.placeholder
      const accepted = guide ? undefined : accept(mask.tokens[from + chars.length]!, char)

      if (accepted !== undefined) {
        chars.push(accepted)
      }

      if (accepted !== undefined || guide) {
        position++
        literal = 0
      }

      on?.(accepted === undefined ? (guide ? 'guide' : 'drop') : 'data', offset)
    } else {
      literal = match + 1
      on?.('literal', offset)
    }

    offset += char.length
  }

  on?.('end', offset)

  return chars
}

export function readText(mask: Mask, text: string, from = 0, literal = 0, on?: ReadEvent): string[] {
  const data = readData(mask, text, from)

  if (data.length !== [...text].length) {
    return readFormatted(mask, text, from, literal, on)
  }

  return on ? readData(mask, text, from, on) : data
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

const filledLength = (mask: Mask, chars: readonly string[], formatted: string) => {
  const last = chars.length - 1

  return last < 0 || last === mask.tokens.length - 1 ?
    formatted.length :
    offsetOf(mask, chars, last) + chars[last]!.length
}

export const offsetValue = (offset: unknown) =>
  typeof offset === 'number' && !Number.isNaN(offset) ? offset : 0

export const build = (
  mask: Mask,
  chars: readonly string[],
  start: number,
  end = start,
  direction: SelectionDirection = 'none'
): MaskState => {
  const formatted = formatChars(mask, chars)
  const limit = filledLength(mask, chars, formatted)
  const clamp = (offset: number) => Math.max(0, Math.min(offsetValue(offset), limit))
  const [from, to] = [clamp(start), clamp(end)]

  return {
    raw: chars.join(''),
    formatted,
    selection: { start: Math.min(from, to), end: Math.max(from, to), direction },
    complete: chars.length === mask.tokens.length
  }
}

const createFrom = (
  read: (mask: Mask, text: string) => string[],
  mask: Mask,
  text: string,
  caret?: number
): MaskState => {
  const chars = read(mask, text)

  if (caret === undefined) {
    return build(mask, chars, Infinity)
  }

  const before = Math.min(read(mask, text.slice(0, wholeOffset(text, caret))).length, chars.length)

  return build(
    mask,
    chars,
    before === 0 ? 0 : offsetOf(mask, chars, before - 1) + chars[before - 1]!.length
  )
}

const patternState = (mask: Mask, text = '', caret?: number): MaskState => {
  const value = `${text ?? ''}`
  const isData = readData(mask, value).length === [...value].length

  return createFrom(isData ? readData : readFormatted, mask, value, caret)
}

const patternFormatted = (mask: Mask, text: string, caret?: number): MaskState =>
  createFrom(readFormatted, mask, `${text ?? ''}`, caret)

const patternRaw = (mask: Mask, raw: string, selection?: MaskSelection): MaskState => {
  const chars = readData(mask, `${raw ?? ''}`)

  return selection ?
    build(mask, chars, selection.start, selection.end, selection.direction) :
    build(mask, chars, Infinity)
}

const select = (
  mask: Mask,
  state: MaskState,
  start: number,
  end: number,
  direction: SelectionDirection
) => {
  const next = build(mask, [...state.raw], offsetValue(start), offsetValue(end), direction)
  const current = state.selection

  return next.selection.start === current.start &&
    next.selection.end === current.end &&
    direction === current.direction ?
    state :
    next
}

export const patternEdit = (mask: Mask, state: MaskState, edit: Edit): MaskState => {
  if (edit.type === 'select') {
    return select(mask, state, edit.start, edit.end, edit.direction ?? 'none')
  }

  const chars = [...state.raw]
  const start = wholeOffset(state.formatted, state.selection.start)
  const end = wholeOffset(state.formatted, state.selection.end)
  const i = patternRawIndex(mask, state.raw, start)
  const j = patternRawIndex(mask, state.raw, end)
  const head = chars.slice(0, i)

  if (edit.type === 'insert' || edit.type === 'paste') {
    const shown = i > 0 ? offsetOf(mask, chars, i - 1) + chars[i - 1]!.length : 0
    const literal = i < chars.length ? Array.from(state.formatted.slice(shown, start)).length : 0
    const typed = edit.type === 'insert' && [...edit.text].length === 1
    const read = typed ? readData(mask, edit.text, i) : readText(mask, edit.text, i, literal)
    const tail = chars.slice(j)

    for (let k = read.length; k > 0; k--) {
      if (fits(mask, tail, i + k)) {
        const next = [...head, ...read.slice(0, k), ...tail]

        return build(mask, next, offsetOf(mask, next, i + k - 1) + next[i + k - 1]!.length)
      }
    }

    return state
  }

  const remove = (from: number, to: number, caret: number) => {
    const tail = chars.slice(to)

    return fits(mask, tail, from) ? build(mask, [...chars.slice(0, from), ...tail], caret) : state
  }

  if (start !== end) {
    return i === j ? select(mask, state, start, start, 'none') : remove(i, j, start)
  }

  if (edit.type === 'deleteBackward') {
    return i === 0 ? state : remove(i - 1, i, offsetOf(mask, chars, i - 1))
  }

  return i === chars.length ? state : remove(i, i + 1, start)
}

const kindOf = (mask: Mask | MaskKind): MaskKind | undefined =>
  mask.type === 'pattern' ? undefined : checkKind(mask)

/**
 * Reads text into a mask the way the field reads pasted text.
 * @param mask A compiled mask, or a kind made by `listMask`, `numberMask` or `regexpMask`.
 * @param text Formatted or unformatted text, read as pasted text is; give a raw number to `createStateFromRaw`.
 * @param caret The caret offset in `text`; the end when omitted.
 * @returns The state of the text.
 */
export function createState(mask: Mask | MaskKind, text = '', caret?: number): MaskState {
  const kind = kindOf(mask)

  return kind ? kind.createState(`${text ?? ''}`, caret) : patternState(mask as Mask, text, caret)
}

export function createStateFromFormatted(
  mask: Mask | MaskKind,
  text: string,
  caret?: number,
  previous?: MaskState
): MaskState {
  const kind = kindOf(mask)

  return kind ?
    kind.createStateFromFormatted(`${text ?? ''}`, caret, previous) :
    patternFormatted(mask as Mask, text, caret)
}

/**
 * Reads a raw value into a mask.
 * @param mask A compiled mask, or a kind made by `listMask`, `numberMask` or `regexpMask`.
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

  return kind ? kind.createStateFromRaw(`${raw ?? ''}`, selection) : patternRaw(mask as Mask, raw, selection)
}

/**
 * Applies one edit to a state, as the field does: `insert` and `paste` with `text`, `deleteBackward`, `deleteForward`, or `select` with `start` and `end`.
 * @param mask A compiled mask, or a kind made by `listMask`, `numberMask` or `regexpMask`.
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
  const compiled = resolveMask(mask)
  const kind = kindOf(compiled)

  return kind ?
    kind.createStateFromFormatted(`${text ?? ''}`).raw :
    readFormatted(compiled as Mask, `${text ?? ''}`).join('')
}
