import { type MaskKind, isKind } from './kind.ts'
import { type Mask, type MaskOptions, compileMask } from './mask.ts'
import {
  type MaskSelection,
  type MaskState,
  applyEdit,
  createState,
  createStateFromFormatted,
  createStateFromRaw,
  rawIndex
} from './state.ts'

export type InputMaskOptions = MaskOptions & {
  /**
   * The pattern: `0` a digit, `a` a letter, `*` a letter or a digit, `\` makes the next character a literal, anything else is a literal. Or a kind made by `listMask`, `numberMask` or `regexpMask`, which carries its own options.
   */
  mask: string | MaskKind
  /**
   * Called once for every user edit, undo or redo that changed the raw value.
   */
  onValueChange?: (state: MaskState) => void
  /**
   * Called when the mask refuses a whole insertion: a typed character, or a paste of which nothing fits. Not called for a partly accepted paste, a whole-value read or during an IME composition.
   */
  onReject?: (text: string, state: MaskState) => void
}

export type InputMask = {
  /**
   * What the field shows.
   */
  readonly formatted: string
  /**
   * The value without literals: the characters in the slots, or the decimal string of a number.
   */
  readonly raw: string
  /**
   * `true` when the value is finished: every slot filled, the `complete` expression matched, or a number within `min` and `max`.
   */
  readonly complete: boolean
  /**
   * `{ raw, formatted, selection, complete }`.
   */
  readonly state: MaskState
  /**
   * Reads formatted or unformatted text into the mask. Fires no event; a changed value clears the undo history.
   */
  setValue(text: string): void
  /**
   * Reads data only into the mask. Fires no event; a changed value clears the undo history.
   */
  setRaw(raw: string): void
  /**
   * Changes the mask or options and refits the raw value. Fires no event; a changed value or a changed mask clears the undo history.
   */
  update(options: string | MaskKind | InputMaskOptions): void
  /**
   * Writes a value your code put into `input.value` back formatted and clears the undo history.
   */
  sync(): void
  /**
   * Removes the mask; the field keeps its value.
   */
  destroy(): void
}

type Transaction = {
  type: string
  start: number
  end: number
  foreign?: string
  event?: InputEvent
  composing?: boolean
}
type Snapshot = { raw: string; selection: MaskSelection }

const TYPES = new Set(['text', 'tel', 'search', 'url', 'password'])
const PASTE = new Set([
  'insertFromPaste',
  'insertFromPasteAsQuotation',
  'insertFromDrop',
  'insertFromYank'
])
const HISTORY_LIMIT = 100
const APPLE = /mac|iphone|ipad/i
const SPACES = /\p{Zs}/gu

const REGISTRY = Symbol.for('coreui.input-mask@1')
const shared = globalThis as { [REGISTRY]?: WeakMap<HTMLInputElement, InputMask> }

shared[REGISTRY] ??= new WeakMap()

const instances = shared[REGISTRY]

/**
 * Finds the mask of a field.
 * @param element The input.
 * @returns The instance, or `undefined` for a field without a mask.
 */
export const getInputMask = (element: HTMLInputElement): InputMask | undefined =>
  instances.get(element)

const nativeSetter = (element: HTMLInputElement) => {
  let prototype: object | null = Object.getPrototypeOf(element)

  while (prototype) {
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set

    if (setter) {
      return setter
    }

    prototype = Object.getPrototypeOf(prototype)
  }

  throw new TypeError('Input mask needs an element with a native value setter.')
}

const spliced = (previous: string, value: string, start: number, end: number) => {
  const after = previous.length - end

  return value.length >= start + after &&
    value.startsWith(previous.slice(0, start)) &&
    value.endsWith(previous.slice(end)) ?
    value.slice(start, value.length - after) :
    undefined
}

const span = (text: string, index: (offset: number) => number, from: number, to: number) => {
  const boundary = index(from)
  let start = from
  let end = to

  while (start > 0 && index(start - 1) === boundary) {
    start--
  }

  while (end < text.length && index(end) === boundary) {
    end++
  }

  return [start, end] as const
}

const plain = (text: string) => text.replaceAll(SPACES, ' ')

const glyphs = (text: string) => [...plain(text)]

const common = (chars: string[], shown: string[]) => {
  let previous = shown.map(() => 0)

  for (const char of chars) {
    const row: number[] = []

    for (const [index, other] of shown.entries()) {
      row.push(char === other ? (previous[index - 1] ?? 0) + 1 : Math.max(previous[index]!, row[index - 1] ?? 0))
    }

    previous = row
  }

  return previous.at(-1) ?? 0
}

const removedRange = (previous: string, value: string, caret: number) => {
  const removed = previous.length - value.length
  const start = Math.min(caret, value.length)

  return removed > 0 && spliced(previous, value, start, start + removed) === '' ?
    { start, end: start + removed } :
    undefined
}

/**
 * Adds a mask to an input of type `text`, `tel`, `search`, `url` or `password`. Called again on the same input, it updates that instance.
 * @param element The input.
 * @param options A pattern, a kind made by `listMask`, `numberMask` or `regexpMask`, or either with options.
 * @returns The instance of the field.
 * @throws {TypeError} For an input of another type, or an invalid pattern or placeholder.
 */
export function createMask(
  element: HTMLInputElement,
  options: string | MaskKind | InputMaskOptions
): InputMask {
  const existing = instances.get(element)

  if (existing) {
    existing.update(options)

    return existing
  }

  if (element.localName !== 'input' || !TYPES.has(element.type)) {
    throw new TypeError('Input mask needs an <input> of type text, tel, search, url or password.')
  }

  const setValue = nativeSetter(element)
  let mask: Mask | MaskKind
  let onValueChange: InputMaskOptions['onValueChange']
  let onReject: InputMaskOptions['onReject']
  let rejected = ''
  let state: MaskState
  const past: Snapshot[] = []
  const future: Snapshot[] = []
  let open: Transaction | undefined
  let dispatching = false
  let dirty = false
  let committed = ''
  let destroyed = false
  let config: InputMaskOptions | undefined
  let form: HTMLFormElement | null = null
  let writes = 0
  const queue: Array<{ write: boolean; run: () => void }> = []

  const merge = (next: string | MaskKind | InputMaskOptions): InputMaskOptions => {
    const bare = typeof next === 'string' || (typeof next === 'object' && next !== null && 'version' in next)
    const given = (bare ? { mask: next } : next) as InputMaskOptions
    const merged = { ...config, ...given }

    return isKind(merged.mask) ?
      { ...merged, tokens: given.tokens, maskPlaceholder: given.maskPlaceholder } :
      merged
  }

  const changes = (merged: InputMaskOptions) =>
    merged.mask !== config?.mask ||
    merged.tokens !== config?.tokens ||
    merged.maskPlaceholder !== config?.maskPlaceholder

  const configure = (next: string | MaskKind | InputMaskOptions) => {
    const merged = merge(next)

    mask = compileMask(merged.mask, merged)
    config = merged
    onValueChange = merged.onValueChange
    onReject = merged.onReject
  }

  const focused = () => (element.getRootNode() as Document | ShadowRoot).activeElement === element

  const transaction = () => {
    if (open?.event?.defaultPrevented) {
      open = undefined
    }

    return open
  }

  const clearHistory = () => {
    past.length = 0
    future.length = 0
  }

  const write = (next: MaskState, user: boolean) => {
    state = next

    if (element.value !== next.formatted) {
      if (user) {
        setValue.call(element, next.formatted)
      } else {
        element.value = next.formatted
      }
    }

    if (focused()) {
      const { start, end, direction } = next.selection

      if (element.selectionStart !== start || element.selectionEnd !== end) {
        element.setSelectionRange(start, end, direction)
      }
    }
  }

  const adopt = () => {
    if (transaction() || element.value === state.formatted) {
      return false
    }

    state = createState(mask, element.value)
    clearHistory()

    return true
  }

  const readSelection = () => {
    const start = element.selectionStart ?? state.formatted.length

    state = applyEdit(mask, state, {
      type: 'select',
      start,
      end: element.selectionEnd ?? start,
      direction: element.selectionDirection ?? 'none'
    })
  }

  const current = () => {
    if (!adopt() && !transaction() && focused()) {
      readSelection()
    }

    return state
  }

  const place = (text: string, offset: number, read: MaskState) =>
    plain(text) === plain(read.formatted) ? offset : createState(mask, text, offset).selection.start

  const begin = (type: string, event?: InputEvent) => {
    open = undefined

    const { value } = element
    const start = element.selectionStart ?? value.length
    const end = element.selectionEnd ?? start
    const foreign = value === state.formatted ? undefined : value

    if (foreign === undefined) {
      readSelection()
    } else {
      const read = createState(mask, value)

      clearHistory()
      state = applyEdit(mask, read, {
        type: 'select',
        start: place(value, start, read),
        end: place(value, end, read)
      })
    }

    const record: Transaction = {
      type,
      start,
      end,
      foreign,
      event
    }

    open = record
    setTimeout(() => {
      if (open === record && !record.composing) {
        open = undefined
      }
    })
  }

  const silent = (next: MaskState) => {
    open = undefined

    if (next.raw !== state.raw || next.formatted !== element.value) {
      clearHistory()
      write(next, false)
    }
  }

  const unshown = (
    base: MaskState,
    foreign: string | undefined,
    at: (offset: number) => number,
    range: { start: number; end: number },
    caret: number
  ) => {
    if (foreign === undefined) {
      return
    }

    const [start, end] = span(foreign, offset => rawIndex(mask, base.raw, at(offset)), range.start, range.end)
    const [from, to] = span(base.formatted, offset => rawIndex(mask, base.raw, offset), at(range.start), at(range.start))
    const shown = glyphs(base.formatted.slice(from, to))
    const left = glyphs(foreign.slice(start, range.start) + foreign.slice(range.end, end))

    if (common(left, shown) < common(glyphs(foreign.slice(start, end)), shown)) {
      return
    }

    const whole = createState(mask, element.value, caret)

    return whole.raw === base.raw ? whole : undefined
  }

  const resolve = (base: MaskState, { type, start, end, foreign }: Transaction): MaskState => {
    const { value } = element
    const previous = foreign ?? base.formatted
    const caret = element.selectionEnd ?? value.length
    const at = (offset: number) => (foreign === undefined ? offset : place(foreign, offset, base))
    const select = (from: number, to: number) =>
      applyEdit(mask, base, { type: 'select', start: at(from), end: at(to) })

    if (type.startsWith('delete')) {
      const range = start === end ? removedRange(previous, value, caret) : { start, end }

      if (range && spliced(previous, value, range.start, range.end) === '') {
        if (rawIndex(mask, base.raw, at(range.start)) === rawIndex(mask, base.raw, at(range.end))) {
          const kept = unshown(base, foreign, at, range, caret)

          if (kept) {
            return kept
          }

          return start === end ?
            applyEdit(mask, base, {
                type: type.includes('Forward') ? 'deleteForward' : 'deleteBackward'
              }) :
            select(start, start)
        }

        const next = applyEdit(mask, select(range.start, range.end), { type: 'deleteBackward' })

        return next.raw === base.raw ? base : next
      }
    } else if (type.startsWith('insert') && type !== 'insertReplacementText') {
      const text = spliced(previous, value, start, end)

      if (text !== undefined) {
        const next = applyEdit(mask, base, { type: PASTE.has(type) ? 'paste' : 'insert', text })

        rejected = next === base ? text : ''

        return next
      }
    }

    return foreign !== undefined || base.raw === '' ?
      createState(mask, value, caret) :
      createStateFromFormatted(mask, value, caret, base)
  }

  const outcome = (base: MaskState, record: Transaction): MaskState | undefined => {
    if (record.type === 'insertCompositionText' && record.foreign === undefined && element.value === base.formatted) {
      return
    }

    return resolve(base, record)
  }

  const announce = (inputType: string) => {
    dispatching = true
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }))
    dispatching = false
  }

  const reconcile = (record?: Transaction, shown?: string) => {
    const before = state

    rejected = ''

    const next = outcome(before, record ?? { type: '', start: 0, end: 0 })
    const text = rejected

    open = undefined

    if (!next) {
      return
    }

    if (next.raw !== before.raw) {
      past.push({ raw: before.raw, selection: before.selection })
      past.splice(0, past.length - HISTORY_LIMIT)
      future.length = 0
      dirty = true
    }

    write(next, true)

    if (shown !== undefined && element.value !== shown) {
      announce('insertCompositionText')
    }

    if (next.raw !== before.raw) {
      onValueChange?.(state)
    } else if (text) {
      onReject?.(text, state)
    }
  }

  const restore = (from: Snapshot[], to: Snapshot[], inputType: string) => {
    const before = current()
    const snapshot = from.pop()

    if (!snapshot) {
      return
    }

    to.push({ raw: before.raw, selection: before.selection })
    dirty = true
    write(createStateFromRaw(mask, snapshot.raw, snapshot.selection), true)
    announce(inputType)
    onValueChange?.(state)
  }

  const undo = () => restore(past, future, 'historyUndo')
  const redo = () => restore(future, past, 'historyRedo')

  const onBeforeInput = (event: InputEvent) => {
    if (open?.composing || event.isComposing) {
      return
    }

    open = undefined

    if (element.readOnly || element.disabled) {
      return
    }

    if (event.inputType === 'historyUndo') {
      event.preventDefault()
      undo()
    } else if (event.inputType === 'historyRedo') {
      event.preventDefault()
      redo()
    } else {
      begin(event.inputType, event)
    }
  }

  const onInput = (event: Event) => {
    const record = transaction()

    if (
      !dispatching &&
      !open?.composing &&
      !(event as InputEvent).isComposing &&
      (record || element.value !== state.formatted)
    ) {
      reconcile(record)
    }
  }

  const onCompositionStart = () => {
    begin('insertCompositionText')
    open!.composing = true
  }

  const settled = (write: boolean, run: () => void) => {
    if (open?.composing) {
      queue.push({ write, run })
    } else {
      writes += Number(write)
      run()
    }
  }

  const onCompositionEnd = () => {
    const pending = queue.splice(0)
    const before = writes
    const shown = element.value

    reconcile(open, shown)

    if (pending.length > 0) {
      setTimeout(() => {
        if (destroyed) {
          return
        }

        for (const { write, run } of pending) {
          if (!write) {
            run()
          }
        }

        if (writes === before) {
          pending.findLast(({ write }) => write)?.run()
        }
      })
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      open?.composing ||
      event.isComposing ||
      event.altKey ||
      event.defaultPrevented ||
      element.readOnly ||
      !(event.ctrlKey || event.metaKey)
    ) {
      return
    }

    const key = (/^[a-z]$/i.test(event.key) ? event.key : event.code.slice(3)).toLowerCase()
    const isRedo =
      key === 'y' ?
        event.ctrlKey && !event.metaKey && !APPLE.test(navigator.platform) :
        key === 'z' && event.shiftKey

    if (!isRedo && (key !== 'z' || event.shiftKey)) {
      return
    }

    event.preventDefault()

    if (isRedo) {
      redo()
    } else {
      undo()
    }
  }

  const onReset = (event: Event) => {
    setTimeout(() => {
      if (!destroyed && !event.defaultPrevented) {
        settled(true, () => silent(createState(mask, element.value)))
      }
    })
  }

  const watchForm = () => {
    if (form !== element.form) {
      form?.removeEventListener('reset', onReset)
      form = element.form
      form?.addEventListener('reset', onReset)
    }
  }

  const onFocus = () => {
    watchForm()
    committed = element.value
    dirty = false
  }

  const onChangeEvent = (event: Event) => {
    if (event.isTrusted) {
      committed = element.value
      dirty = false
    }
  }

  const onBlur = () => {
    if (dirty && element.value !== committed) {
      committed = element.value
      dirty = false
      element.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  const listeners: Array<[EventTarget, string, EventListener]> = [
    [element, 'beforeinput', onBeforeInput as EventListener],
    [element, 'input', onInput],
    [element, 'compositionstart', onCompositionStart],
    [element, 'compositionend', onCompositionEnd],
    [element, 'keydown', onKeyDown as EventListener],
    [element, 'focus', onFocus],
    [element, 'change', onChangeEvent],
    [element, 'blur', onBlur]
  ]

  const instance: InputMask = {
    get formatted() {
      return current().formatted
    },
    get raw() {
      return current().raw
    },
    get complete() {
      return current().complete
    },
    get state() {
      return current()
    },
    setValue(text) {
      settled(true, () => silent(createState(mask, text)))
    },
    setRaw(raw) {
      settled(true, () => silent(createStateFromRaw(mask, raw)))
    },
    update(next) {
      const merged = merge(next)

      compileMask(merged.mask, merged)
      settled(false, () => {
        const { raw } = current()
        const changed = changes(merge(next))

        configure(next)

        const fitted = createStateFromRaw(mask, raw)

        silent(fitted)
        state = { ...state, complete: fitted.complete }

        if (changed) {
          clearHistory()
        }
      })
    },
    sync() {
      settled(true, () => {
        if (element.value !== state.formatted) {
          open = undefined
          adopt()
          write(state, false)
        }
      })
    },
    destroy() {
      if (destroyed) {
        return
      }

      destroyed = true
      queue.length = 0
      instances.delete(element)
      form?.removeEventListener('reset', onReset)

      for (const [target, type, listener] of listeners) {
        target.removeEventListener(type, listener, true)
      }
    }
  }

  configure(options)
  state = createState(mask!, element.value)
  write(state, false)
  committed = element.value
  watchForm()

  for (const [target, type, listener] of listeners) {
    target.addEventListener(type, listener, { capture: true })
  }

  instances.set(element, instance)

  return instance
}
