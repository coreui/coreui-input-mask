import type { MaskKind } from './kind.ts'
import {
 type Edit, type MaskSelection, type MaskState, type SelectionDirection, offsetValue, wholeOffset
} from './state.ts'

export type RegExpMaskOptions = {
  /**
   * Matches every value a user may pass through while typing, the empty one aside.
   */
  accept: RegExp
  /**
   * Matches the values that count as complete.
   */
  complete: RegExp
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

const SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')!.get!

const isRegExp = (value: unknown) => {
  try {
    return value !== RegExp.prototype && typeof Reflect.apply(SOURCE, value, []) === 'string'
  } catch {
    return false
  }
}

const whole = (expression: unknown, name: string) => {
  if (!isRegExp(expression)) {
    throw new TypeError(`Input mask regexp needs a RegExp as ${name}.`)
  }

  const { source, flags } = expression as RegExp

  if (flags.includes('m')) {
    throw new TypeError(`Input mask regexp does not take the m flag in ${name}.`)
  }

  return new RegExp(`^(?:${source})$`, flags.replace(/[gy]/g, ''))
}

/**
 * Masks a field with a regular expression for the whole value: what may be typed, and what is complete.
 * @param options `accept` and `complete`, both matched against the whole value.
 * @returns The mask, for `mask` wherever a mask is taken.
 * @throws {TypeError} For a missing expression or the `m` flag.
 */
export function regexpMask(options: RegExpMaskOptions): MaskKind {
  const accept = whole(options?.accept, 'accept')
  const complete = whole(options?.complete, 'complete')
  const fits = (value: string) => !LONE_SURROGATE.test(value) && accept.test(value)

  const build = (
    raw: string,
    start: number,
    end = start,
    direction: SelectionDirection = 'none'
  ): MaskState => {
    const clamp = (offset: number) => Math.max(0, Math.min(offsetValue(offset), raw.length))
    const [from, to] = [clamp(start), clamp(end)]

    return {
      raw,
      formatted: raw,
      selection: { start: Math.min(from, to), end: Math.max(from, to), direction },
      complete: raw !== '' && !LONE_SURROGATE.test(raw) && complete.test(raw)
    }
  }

  const read = (head: string, text: string, tail: string) => {
    const taken = fits(head + text + tail)
    let kept = ''
    const sources: number[] = []
    let offset = 0

    for (const char of text) {
      if (taken || fits(head + kept + char + tail)) {
        kept += char
        sources.push(offset)
      }

      offset += char.length
    }

    return { kept, sources }
  }

  const fromText = (text: string, caret?: number) => {
    const { kept, sources } = read('', text, '')

    if (caret === undefined) {
      return build(kept, Infinity)
    }

    const limit = wholeOffset(text, caret)
    const before = [...kept].slice(0, sources.filter(source => source < limit).length).join('')

    return build(kept, before.length)
  }

  const select = (state: MaskState, start: number, end: number, direction: SelectionDirection) => {
    const next = build(state.raw, offsetValue(start), offsetValue(end), direction)
    const current = state.selection

    return next.selection.start === current.start &&
      next.selection.end === current.end &&
      direction === current.direction ?
      state :
      next
  }

  const edit = (state: MaskState, change: Edit): MaskState => {
    if (change.type === 'select') {
      return select(state, change.start, change.end, change.direction ?? 'none')
    }

    const { raw } = state
    const start = wholeOffset(raw, state.selection.start)
    const end = wholeOffset(raw, state.selection.end)
    const head = raw.slice(0, start)
    const tail = raw.slice(end)

    if (change.type === 'insert' || change.type === 'paste') {
      const { kept } = change.text === '' ? { kept: '' } : read(head, change.text, tail)

      return kept === '' ? state : build(head + kept + tail, start + kept.length)
    }

    const removing = (from: number, to: number, caret: number) => {
      const next = raw.slice(0, from) + raw.slice(to)

      return next === '' || fits(next) ? build(next, caret) : state
    }

    if (start !== end) {
      return removing(start, end, start)
    }

    if (change.type === 'deleteBackward') {
      const previous = [...head].at(-1)

      return previous === undefined ? state : removing(start - previous.length, start, start - previous.length)
    }

    const next = [...tail][0]

    return next === undefined ? state : removing(start, start + next.length, start)
  }

  return Object.freeze({
    type: 'regexp',
    version: 1,
    createState: fromText,
    createStateFromFormatted: (text: string, caret?: number) => fromText(text, caret),
    createStateFromRaw(raw: string, selection?: MaskSelection) {
      const { kept } = read('', raw, '')

      return selection ?
        build(kept, selection.start, selection.end, selection.direction) :
        build(kept, Infinity)
    },
    applyEdit: edit,
    rawIndex: (raw: string, offset: number) => [...raw.slice(0, wholeOffset(raw, offset))].length
  } as const)
}
