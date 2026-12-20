import type { MaskKind } from './kind.ts'
import {
 type Mask, type MaskOptions, accept, compileMask
} from './mask.ts'
import {
  type Edit,
  type MaskSelection,
  type MaskState,
  type ReadEvent,
  build,
  fits,
  offsetOf,
  patternEdit,
  patternRawIndex,
  readData,
  readFormatted,
  readText,
  wholeOffset
} from './state.ts'

type Reader = 'formatted' | 'text'

type Candidate = {
  index: number
  chars: string[]
  k: number
  keeps: boolean
  literals: number
  previous: boolean
  sources: number[]
}

type Reading = {
  head: readonly string[]
  tail: readonly string[]
  text: string
  reader: Reader
  shown?: Mask
  literal?: number
  previous?: Mask
}

type Stats = { literals: number; dropped: number; sources: number[] }

const anyToken = (mask: Mask, char: string) => mask.tokens.some(token => accept(token, char) !== undefined)

const counting = (mask: Mask, text: string, stats: Stats): ReadEvent => (kind, offset) => {
  switch (kind) {
    case 'data': {
      stats.sources.push(offset)
      break
    }

    case 'literal': {
      stats.literals++
      break
    }

    case 'drop': {
      stats.dropped += Number(anyToken(mask, String.fromCodePoint(text.codePointAt(offset)!)))
      break
    }

    case 'end': {
      const suffix = [...mask.suffix]
      let at = 0

      for (const char of text.slice(offset)) {
        if (suffix[at] === char) {
          at++
          stats.literals++
        } else {
          stats.dropped += Number(anyToken(mask, char))
        }
      }

      break
    }

    default: {
      break
    }
  }
}

const holds = (mask: Mask, chars: readonly string[]) =>
  chars.length <= mask.tokens.length && fits(mask, chars, 0)

const after = (mask: Mask, chars: readonly string[], index: number) =>
  index === 0 ? 0 : offsetOf(mask, chars, index - 1) + chars[index - 1]!.length

const better = (a: Candidate, b: Candidate) =>
  Number(b.keeps) - Number(a.keeps) ||
  b.literals - a.literals ||
  b.k - a.k ||
  Number(b.previous) - Number(a.previous) ||
  a.index - b.index

/**
 * Masks a field with the first of several fixed patterns that holds what was typed.
 * @param patterns The patterns, in the order they are tried.
 * @param options `tokens` and a one-character `maskPlaceholder`, applied to every pattern.
 * @returns The list, for `mask` wherever a mask is taken.
 * @throws {TypeError} For an empty list, a value that is not a pattern string, an invalid pattern or a longer placeholder.
 */
export function listMask(patterns: readonly string[], options: MaskOptions = {}): MaskKind {
  if (!Array.isArray(patterns) || patterns.length === 0) {
    throw new TypeError('Input mask list needs at least one pattern.')
  }

  const list = [...patterns]

  if (list.some(pattern => typeof pattern !== 'string')) {
    throw new TypeError('Input mask list takes pattern strings only.')
  }

  if ([...(options.maskPlaceholder ?? '')].length > 1) {
    throw new TypeError('Input mask list takes a placeholder of one character.')
  }

  const masks = list.map(pattern => compileMask(pattern, options))
  const shownFor = (chars: readonly string[]) => masks.find(mask => holds(mask, chars))
  const shownOf = (raw: string) => shownFor([...raw]) ?? masks[0]!

  const longest = (
    mask: Mask,
    read: readonly string[],
    stats: Stats,
    head: readonly string[],
    tail: readonly string[]
  ) => {
    for (let k = read.length; k > 0; k--) {
      const chars = [...head, ...read.slice(0, k), ...tail]
      const shows = shownFor(chars)

      if (shows) {
        const own = shows === mask

        return {
          chars,
          k,
          keeps: own && stats.dropped === 0 && k === read.length,
          literals: own ? stats.literals : 0,
          sources: stats.sources.slice(0, k)
        }
      }
    }
  }

  const rank = ({ head, tail, text, reader, shown, literal = 0, previous }: Reading) => {
    let best: Candidate | undefined

    for (const [index, mask] of masks.entries()) {
      if (!holds(mask, head)) {
        continue
      }

      const stats: Stats = { literals: 0, dropped: 0, sources: [] }
      const at = mask === shown ? literal : 0
      const on = counting(mask, text, stats)
      const read =
        reader === 'formatted' ?
          readFormatted(mask, text, head.length, at, on) :
          readText(mask, text, head.length, at, on)

      const candidate = longest(mask, read, stats, head, tail)

      if (candidate) {
        const next = { ...candidate, index, previous: mask === previous }

        best = best && better(best, next) <= 0 ? best : next
      }
    }

    return best
  }

  const whole = (text: string, reader: Reader, caret?: number, previous?: MaskState) => {
    const best = rank({
      head: [],
      tail: [],
      text,
      reader,
      previous: previous ? shownOf(previous.raw) : undefined
    })
    const chars = best?.chars ?? []
    const mask = shownFor(chars) ?? masks[0]!

    if (caret === undefined) {
      return build(mask, chars, Infinity)
    }

    const limit = wholeOffset(text, caret)
    const before = best ? best.sources.filter(source => source < limit).length : 0

    return build(mask, chars, after(mask, chars, before))
  }

  const insert = (state: MaskState, shown: Mask, edit: Edit & { text: string }) => {
    const chars = [...state.raw]
    const start = wholeOffset(state.formatted, state.selection.start)
    const i = patternRawIndex(shown, state.raw, start)
    const j = patternRawIndex(shown, state.raw, wholeOffset(state.formatted, state.selection.end))
    const head = chars.slice(0, i)
    const tail = chars.slice(j)

    if (edit.type === 'insert' && [...edit.text].length === 1) {
      for (const mask of [shown, ...masks.filter(mask => mask !== shown)]) {
        const read = holds(mask, head) ? readData(mask, edit.text, i) : []
        const next = [...head, ...read, ...tail]
        const shows = read.length > 0 ? shownFor(next) : undefined

        if (shows) {
          return build(shows, next, after(shows, next, i + 1))
        }
      }

      return state
    }

    const filled = after(shown, chars, i)
    const literal = i < chars.length ? Array.from(state.formatted.slice(filled, start)).length : 0
    const best = rank({
 head, tail, text: edit.text, reader: 'text', shown, literal
})

    if (!best) {
      return state
    }

    const mask = shownFor(best.chars)!

    return build(mask, best.chars, after(mask, best.chars, i + best.k))
  }

  const remove = (state: MaskState, shown: Mask, edit: Edit) => {
    const chars = [...state.raw]
    const start = wholeOffset(state.formatted, state.selection.start)
    const end = wholeOffset(state.formatted, state.selection.end)
    const i = patternRawIndex(shown, state.raw, start)
    const j = patternRawIndex(shown, state.raw, end)
    const from = (start === end) && (edit.type === 'deleteBackward') ? i - 1 : i
    const to = start === end ? from + 1 : j
    const applied = patternEdit(shown, state, edit)

    if (applied !== state) {
      const next = [...applied.raw]
      const mask = shownFor(next) ?? shown

      return mask === shown ? applied : build(mask, next, after(mask, next, from))
    }

    if (from < 0 || to > chars.length || from >= to) {
      return state
    }

    const next = [...chars.slice(0, from), ...chars.slice(to)]
    const mask = shownFor(next)

    return mask ? build(mask, next, after(mask, next, from)) : state
  }

  return Object.freeze({
    type: 'list',
    version: 1,
    createState: (text: string, caret?: number) => whole(text, 'text', caret),
    createStateFromFormatted: (text: string, caret?: number, previous?: MaskState) =>
      whole(text, 'formatted', caret, previous),
    createStateFromRaw(raw: string, selection?: MaskSelection) {
      let chars = [...raw]
      let mask = shownFor(chars)

      if (!mask) {
        chars = []

        for (const candidate of masks) {
          const read = readData(candidate, raw)

          chars = read.length > chars.length ? read : chars
        }

        mask = shownFor(chars) ?? masks[0]!
      }

      return selection ?
        build(mask, chars, selection.start, selection.end, selection.direction) :
        build(mask, chars, Infinity)
    },
    applyEdit(state: MaskState, edit: Edit) {
      const shown = shownOf(state.raw)

      if (edit.type === 'select') {
        return patternEdit(shown, state, edit)
      }

      return edit.type === 'insert' || edit.type === 'paste' ?
        insert(state, shown, edit) :
        remove(state, shown, edit)
    },
    rawIndex: (raw: string, offset: number) => patternRawIndex(shownOf(raw), raw, offset)
  } as const)
}
