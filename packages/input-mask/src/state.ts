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

export function readData(mask: Mask, text: string, from = 0): string[] {
  const chars: string[] = []

  for (const char of text) {
    const token = mask.tokens[from + chars.length]

    if (!token) {
      break
    }

    const accepted = accept(token, char)

    if (accepted !== undefined) {
      chars.push(accepted)
    }
  }

  return chars
}

export function readFormatted(mask: Mask, text: string, from = 0, literal = 0): string[] {
  const chars: string[] = []
  let position = from

  for (const char of text) {
    const token = mask.tokens[position]

    if (!token) {
      break
    }

    const match = token.before.indexOf(char, literal)

    if (match !== -1) {
      literal = match + 1
      continue
    }

    const accepted =
      char === token.placeholder ? undefined : accept(mask.tokens[from + chars.length]!, char)

    if (accepted !== undefined) {
      chars.push(accepted)
    }

    if (accepted !== undefined || char === token.placeholder) {
      position++
      literal = 0
    }
  }

  return chars
}

export function readText(mask: Mask, text: string, from = 0, literal = 0): string[] {
  const data = readData(mask, text, from)

  return data.length === [...text].length ? data : readFormatted(mask, text, from, literal)
}

const wholeOffset = (text: string, offset: number) =>
  offset > 0 && offset < text.length && text.codePointAt(offset - 1)! > 0xFFFF ? offset - 1 : offset

const fits = (mask: Mask, chars: readonly string[], from: number) =>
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

const offsetOf = (mask: Mask, chars: readonly string[], index: number) => {
  let offset = 0

  for (let i = 0; i < index; i++) {
    offset += mask.tokens[i]!.before.join('').length + chars[i]!.length
  }

  return index < chars.length ? offset + mask.tokens[index]!.before.join('').length : offset
}

export function rawIndex(mask: Mask, raw: string, offset: number): number {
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

const build = (
  mask: Mask,
  chars: readonly string[],
  start: number,
  end = start,
  direction: SelectionDirection = 'none'
): MaskState => {
  const formatted = formatChars(mask, chars)
  const limit = filledLength(mask, chars, formatted)
  const clamp = (offset: number) => Math.max(0, Math.min(offset || 0, limit))

  return {
    raw: chars.join(''),
    formatted,
    selection: { start: clamp(start), end: clamp(end), direction },
    complete: chars.length === mask.tokens.length
  }
}

const createFrom = (read: typeof readData, mask: Mask, text: string, caret?: number): MaskState => {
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

/**
 * Reads text into a mask the way the field reads pasted text.
 * @param mask A compiled mask.
 * @param text Formatted text, or the characters of the slots.
 * @param caret The caret offset in `text`; the end when omitted.
 * @returns The state of the text.
 */
export function createState(mask: Mask, text = '', caret?: number): MaskState {
  const value = `${text ?? ''}`
  const isData = readData(mask, value).length === [...value].length

  return createFrom(isData ? readData : readFormatted, mask, value, caret)
}

export function createStateFromFormatted(mask: Mask, text: string, caret?: number): MaskState {
  return createFrom(readFormatted, mask, `${text ?? ''}`, caret)
}

/**
 * Reads a raw value into a mask.
 * @param mask A compiled mask.
 * @param raw The characters of the slots, without literals.
 * @param selection The selection to keep; the end of the value when omitted.
 * @returns The state of the raw value.
 */
export function createStateFromRaw(mask: Mask, raw: string, selection?: MaskSelection): MaskState {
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
  const next = build(
    mask,
    [...state.raw],
    Math.min(start || 0, end || 0),
    Math.max(start || 0, end || 0),
    direction
  )
  const current = state.selection

  return next.selection.start === current.start &&
    next.selection.end === current.end &&
    direction === current.direction ?
    state :
    next
}

/**
 * Applies one edit to a state, as the field does: `insert` and `paste` with `text`, `deleteBackward`, `deleteForward`, or `select` with `start` and `end`.
 * @param mask A compiled mask.
 * @param state The state before the edit.
 * @param edit `insert`, `paste`, `deleteBackward`, `deleteForward` or `select`.
 * @returns The state after the edit; the same state when the mask refuses it.
 */
export function applyEdit(mask: Mask, state: MaskState, edit: Edit): MaskState {
  if (edit.type === 'select') {
    return select(mask, state, edit.start, edit.end, edit.direction ?? 'none')
  }

  const chars = [...state.raw]
  const start = wholeOffset(state.formatted, state.selection.start)
  const end = wholeOffset(state.formatted, state.selection.end)
  const i = rawIndex(mask, state.raw, start)
  const j = rawIndex(mask, state.raw, end)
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

/**
 * Formats text with a mask, without a DOM.
 * @param text Formatted text, or the characters of the slots.
 * @param mask A pattern or a compiled mask.
 * @returns The text the field would show.
 */
export function format(text: string, mask: Mask | string): string {
  return createState(resolveMask(mask), text).formatted
}

/**
 * Reads the raw value of formatted text, without a DOM.
 * @param text Formatted text.
 * @param mask A pattern or a compiled mask.
 * @returns The characters of the slots, without literals.
 */
export function unformat(text: string, mask: Mask | string): string {
  const compiled = resolveMask(mask)

  return readFormatted(compiled, `${text ?? ''}`).join('')
}
