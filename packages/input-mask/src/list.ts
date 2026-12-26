import type { MaskKind } from './kind.ts'
import {
 type Mask, type MaskOptions, accept, compileMask
} from './mask.ts'
import {
  type Edit,
  type MaskSelection,
  type MaskState,
  type Read,
  after,
  build,
  fits,
  locate,
  passLiterals,
  patternEdit,
  patternRawIndex,
  readData,
  readFormatted,
  readInsertion,
  readText,
  stateOf,
  withSelection
} from './state.ts'

type Candidate = {
  chars: readonly string[]
  k: number
  keeps: boolean
  literals: number
  previous: boolean
  read: Read
  state?: MaskState
}

type Reading = {
  head: readonly string[]
  tail: readonly string[]
  typed?: string
  read: (mask: Mask) => Read
  pass: (mask: Mask, read: Read, own: boolean) => MaskState | undefined
  previous?: Mask
}

const better = (a: Candidate, b: Candidate) =>
  Number(b.keeps) - Number(a.keeps) ||
  b.literals - a.literals ||
  b.k - a.k ||
  Number(b.previous) - Number(a.previous)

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
  const shownFor = (chars: readonly string[]) => masks.find(mask => fits(mask, chars, 0))
  const shownOf = (raw: string) => shownFor([...raw]) ?? masks[0]!

  const candidateOf = (mask: Mask, reading: Reading): Candidate | undefined => {
    const { head, tail, typed } = reading
    const read = reading.read(mask)
    const { chars, dropped, literals } = read
    const clean = dropped.every(char => mask.tokens.every(token => accept(token, char) === undefined))

    for (let k = chars.length; k >= 0; k--) {
      const next = [...head, ...chars.slice(0, k), ...tail]
      const shows = shownFor(next)
      const own = shows === mask
      const state = shows && k === 0 ? reading.pass(shows, read, own) : undefined

      if (shows && (k > 0 || state)) {
        const counts = own || Boolean(typed)

        return {
          chars: next,
          k,
          keeps: counts && clean && k === chars.length,
          literals: counts && head.length < mask.tokens.length ? literals : 0,
          previous: mask === reading.previous,
          read,
          state
        }
      }
    }

    return undefined
  }

  const rank = (reading: Reading) =>
    masks
      .filter(mask => fits(mask, reading.head, 0))
      .flatMap(mask => candidateOf(mask, reading) ?? [])
      .toSorted(better)[0]

  const whole = (
    text: string,
    reader: (mask: Mask, text: string) => Read,
    caret?: number,
    previous?: MaskState
  ) => {
    const empty = build(masks[0]!, { chars: [] }, 0)
    const best = rank({
      head: [],
      tail: [],
      read: mask => reader(mask, text),
      pass: (_, { typed }) => (typed ? empty : undefined),
      previous: previous ? shownOf(previous.raw) : undefined
    })

    return best ?
      stateOf(shownFor(best.chars)!, { ...best.read, chars: best.chars }, text, caret) :
      empty
  }

  const insert = (state: MaskState, shown: Mask, text: string) => {
    const place = locate(shown, state)
    const { i, head, tail, typed } = place
    const best = rank({
      head,
      tail,
      typed,
      read: mask => readInsertion(mask, place, text),
      pass: (mask, read, own) => passLiterals(mask, place, read, own)
    })

    if (!best) {
      return state
    }

    const { chars, k } = best
    const mask = shownFor(chars)!

    return best.state ?? build(mask, { chars }, after(mask, chars, i + k))
  }

  const remove = (state: MaskState, shown: Mask, edit: Edit) => {
    const { chars, start, end, i, j } = locate(shown, state)
    const from = start === end && edit.type === 'deleteBackward' ? i - 1 : i
    const to = start === end ? from + 1 : j
    const applied = patternEdit(shown, state, edit)
    const next =
      applied === state ? [...chars.slice(0, from), ...chars.slice(to)] : [...applied.raw]
    const mask = from < 0 ? shown : shownFor(next)

    return !mask || mask === shown ? applied : build(mask, { chars: next }, after(mask, next, from))
  }

  return Object.freeze({
    type: 'list',
    version: 1,
    createState: (text: string, caret?: number) => whole(text, readText, caret),
    createStateFromFormatted: (text: string, caret?: number, previous?: MaskState) =>
      whole(text, readFormatted, caret, previous),
    createStateFromRaw(raw: string, selection?: MaskSelection) {
      const given = [...raw]
      const [longest] = masks
        .map(mask => readData(mask, raw).chars)
        .toSorted((a, b) => b.length - a.length)
      const chars = shownFor(given) ? given : longest!

      return withSelection(shownFor(chars) ?? masks[0]!, { chars }, selection)
    },
    applyEdit(state: MaskState, edit: Edit) {
      const shown = shownOf(state.raw)

      if (edit.type === 'select') {
        return patternEdit(shown, state, edit)
      }

      return edit.type === 'insert' || edit.type === 'paste' ?
        insert(state, shown, edit.text) :
        remove(state, shown, edit)
    },
    rawIndex: (raw: string, offset: number) => patternRawIndex(shownOf(raw), raw, offset)
  } as const)
}
