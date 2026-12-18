import { type Mask, type Token, resolveMask } from './mask.ts'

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

const LONE_SURROGATE = /^[\uD800-\uDFFF]$/

const accept = (token: Token, char: string): string | undefined => {
  const result = token.transform ? token.transform(char) : char

  return [...result].length === 1 && !LONE_SURROGATE.test(result) && token.test.test(result) ?
    result :
    undefined
}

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

  for (const char of text) {
    const token = mask.tokens[from + chars.length]

    if (!token) {
      break
    }

    const match = token.before.indexOf(char, literal)

    if (match !== -1) {
      literal = match + 1
      continue
    }

    const accepted = accept(token, char)

    if (accepted !== undefined) {
      chars.push(accepted)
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

  return chars.length === mask.tokens.length ? formatted + mask.suffix : formatted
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

const build = (
  mask: Mask,
  chars: readonly string[],
  start: number,
  end = start,
  direction: SelectionDirection = 'none'
): MaskState => {
  const formatted = formatChars(mask, chars)
  const clamp = (offset: number) => Math.max(0, Math.min(offset, formatted.length))

  return {
    raw: chars.join(''),
    formatted,
    selection: { start: clamp(start), end: clamp(end), direction },
    complete: chars.length === mask.tokens.length
  }
}

export function createState(mask: Mask, text = ''): MaskState {
  return build(mask, readText(mask, text), Infinity)
}

export function createStateFromFormatted(mask: Mask, text: string, caret = text.length): MaskState {
  const chars = readFormatted(mask, text)
  const before = Math.min(
    readFormatted(mask, text.slice(0, wholeOffset(text, caret))).length,
    chars.length
  )

  return build(
    mask,
    chars,
    before === 0 ? 0 : offsetOf(mask, chars, before - 1) + chars[before - 1]!.length
  )
}

export function createStateFromRaw(mask: Mask, raw: string, selection?: MaskSelection): MaskState {
  const chars = readData(mask, raw)

  return selection ?
    build(mask, chars, selection.start, selection.end, selection.direction) :
    build(mask, chars, Infinity)
}

const select = (state: MaskState, start: number, end: number, direction: SelectionDirection) => {
  const clamp = (offset: number) => Math.max(0, Math.min(offset || 0, state.formatted.length))
  const selection = {
    start: Math.min(clamp(start), clamp(end)),
    end: Math.max(clamp(start), clamp(end)),
    direction
  }
  const current = state.selection

  return selection.start === current.start &&
    selection.end === current.end &&
    selection.direction === current.direction ?
    state :
    { ...state, selection }
}

export function applyEdit(mask: Mask, state: MaskState, edit: Edit): MaskState {
  if (edit.type === 'select') {
    return select(state, edit.start, edit.end, edit.direction ?? 'none')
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
    return i === j ? select(state, start, start, 'none') : remove(i, j, start)
  }

  if (edit.type === 'deleteBackward') {
    return i === 0 ? state : remove(i - 1, i, offsetOf(mask, chars, i - 1))
  }

  return i === chars.length ? state : remove(i, i + 1, start)
}

export function format(text: string, mask: Mask | string): string {
  return createState(resolveMask(mask), text).formatted
}

export function unformat(text: string, mask: Mask | string): string {
  const compiled = resolveMask(mask)

  return readFormatted(compiled, text).join('')
}
