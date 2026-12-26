import type { Edit, MaskSelection, MaskState } from './state.ts'

/**
 * A mask made by `dateMask`, `listMask`, `numberMask` or `regexpMask`. It carries its own operations; writing one by hand is not supported.
 */
export type MaskKind = {
  readonly type: 'date' | 'list' | 'number' | 'regexp'
  readonly version: 1
  readonly createState: (text: string, caret?: number) => MaskState
  readonly createStateFromFormatted: (text: string, caret?: number, previous?: MaskState) => MaskState
  readonly createStateFromRaw: (raw: string, selection?: MaskSelection) => MaskState
  readonly applyEdit: (state: MaskState, edit: Edit) => MaskState
  readonly rawIndex: (raw: string, offset: number) => number
}

const OPERATIONS = ['createState', 'createStateFromFormatted', 'createStateFromRaw', 'applyEdit', 'rawIndex'] as const

export const isKind = (mask: unknown): boolean =>
  typeof mask === 'object' && mask !== null && (mask as { type?: unknown }).type !== 'pattern'

export function checkKind(mask: unknown): MaskKind {
  const kind = (mask ?? {}) as Partial<Record<string, unknown>>

  if (
    kind.version !== 1 ||
    !/^(?:date|list|number|regexp)$/.test(kind.type as string) ||
    OPERATIONS.some(name => typeof kind[name] !== 'function')
  ) {
    throw new TypeError('Input mask kind is not one this version of the library supports.')
  }

  return mask as MaskKind
}
