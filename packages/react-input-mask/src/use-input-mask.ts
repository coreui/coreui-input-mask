import {
 type InputMask, type InputMaskOptions, type MaskState, createMask
} from '@coreui/input-mask'
import {
 type RefCallback, useCallback, useEffect, useLayoutEffect, useRef
} from 'react'

export type UseInputMaskOptions = Omit<InputMaskOptions, 'onValueChange'> & {
  /**
   * Called after a user edit, undo or redo that changes the raw value or the text, and also when a default value, a new mask or a value set from outside changes the formatted text, the raw value or whether it is complete.
   */
  onValueChange?: (state: MaskState) => void
  /**
   * Finds the input in what `ref` received, for a component whose input the default lookup does not find.
   */
  resolveElement?: (node: unknown) => HTMLInputElement | null
}

export type UseInputMaskResult = {
  /**
   * A callback ref for an input, an element that contains one, or a handle with an `input` property.
   */
  ref: RefCallback<unknown>
}

type Attached = { element: HTMLInputElement; instance: InputMask; initial?: string }
type Detached = { from: Attached; raw: string; formatted: string }
type Reported = Pick<MaskState, 'formatted' | 'raw' | 'complete'>

const EMPTY: Reported = { formatted: '', raw: '', complete: false }

const changed = (state: Reported, reported: Reported) =>
  state.formatted !== reported.formatted || state.raw !== reported.raw || state.complete !== reported.complete

const SUPPORTED = ['text', 'tel', 'search', 'url', 'password']
  .map(type => `input[type="${type}"]`)
  .join(',')

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect

const isElement = (node: unknown): node is Element =>
  typeof node === 'object' && node !== null && (node as Node).nodeType === 1

const isInput = (node: unknown): node is HTMLInputElement =>
  isElement(node) && node.localName === 'input'

const resolveInput = (node: unknown): HTMLInputElement | null => {
  if (isInput(node)) {
    return node
  }

  if (isElement(node)) {
    return node.querySelector<HTMLInputElement>(`input:not([type]),${SUPPORTED}`)
  }

  const inner = (node as { input?: unknown } | null)?.input

  return isInput(inner) ? inner : null
}

const report = (element: HTMLInputElement, previous: string) => {
  const { value } = element

  element.value = previous
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set?.call(
    element,
    value
  )
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Adds a mask to the input that receives `ref`. Causes no render of its own; the callbacks run right after the event that caused them.
 * @param options The options of `createMask` and `resolveElement`.
 * @returns `{ ref }`.
 */
export function useInputMask(options: UseInputMaskOptions): UseInputMaskResult {
  const committed = useRef(options)
  const attached = useRef<Attached | null>(null)
  const detached = useRef<Detached | null>(null)
  const reported = useRef<Reported>(EMPTY)

  const deliver = (instance: InputMask, call: () => void) => {
    setTimeout(() => {
      if (attached.current?.instance === instance) {
        call()
      }
    })
  }

  const carriedTo = (element: HTMLInputElement) => {
    const before = detached.current

    return before?.from.element === element && before.formatted === element.value ? before : null
  }

  const attach = (element: HTMLInputElement) => {
    const { mask, tokens, maskPlaceholder } = committed.current
    const carried = carriedTo(element)
    const instance: InputMask = createMask(element, {
      mask,
      tokens,
      maskPlaceholder,
      onValueChange(state) {
        deliver(instance, () => {
          reported.current = state
          committed.current.onValueChange?.(state)
        })
      },
      onReject: (text, state) => deliver(instance, () => committed.current.onReject?.(text, state))
    })

    if (carried && carried.raw !== instance.raw) {
      instance.setRaw(carried.raw)
    }

    return instance
  }

  const settle = (current: Attached, previous: string) => {
    const { element, instance } = current

    queueMicrotask(() => {
      current.initial = undefined

      if (attached.current?.instance !== instance) {
        return
      }

      if (element.value !== previous) {
        report(element, previous)
      }

      const { state } = instance

      deliver(instance, () => {
        if (changed(state, reported.current)) {
          reported.current = state
          committed.current.onValueChange?.(state)
        }
      })
    })
  }

  const ref = useCallback((node: unknown) => {
    const { current } = attached

    if (current) {
      const { instance } = current

      detached.current = { from: current, raw: instance.raw, formatted: instance.formatted }
      attached.current = null
      instance.destroy()
    }

    const element = node === null ? null : (committed.current.resolveElement ?? resolveInput)(node)

    if (element) {
      const initial = element.value
      const previous = carriedTo(element)?.from.initial ?? initial
      const next: Attached = { element, instance: attach(element), initial }

      attached.current = next
      settle(next, previous)
    }
  }, [])

  useIsomorphicLayoutEffect(() => {
    const { mask, tokens, maskPlaceholder } = committed.current
    const { current } = attached

    committed.current = options

    if (!current) {
      return
    }

    const { element, instance, initial } = current
    const previous = element.value

    if (
      mask === options.mask &&
      tokens === options.tokens &&
      maskPlaceholder === options.maskPlaceholder
    ) {
      instance.sync()
    } else if (initial === undefined) {
      instance.update({
        mask: options.mask,
        tokens: options.tokens,
        maskPlaceholder: options.maskPlaceholder
      })
    } else {
      instance.destroy()
      element.value = initial
      detached.current = null
      current.instance = attach(element)
      settle(current, initial)

      return
    }

    settle(current, previous)
  })

  return { ref }
}
