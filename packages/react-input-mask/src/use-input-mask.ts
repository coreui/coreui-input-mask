import { type InputMask, type InputMaskOptions, createMask } from '@coreui/input-mask'
import {
 type RefCallback, useCallback, useEffect, useLayoutEffect, useRef
} from 'react'

export type UseInputMaskOptions = InputMaskOptions & {
  resolveElement?: (node: unknown) => HTMLInputElement | null
}

export type UseInputMaskResult = {
  ref: RefCallback<unknown>
}

type Attached = { element: HTMLInputElement; instance: InputMask; initial?: string }
type Detached = { element: HTMLInputElement; raw: string; formatted: string }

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

export function useInputMask(options: UseInputMaskOptions): UseInputMaskResult {
  const committed = useRef(options)
  const attached = useRef<Attached | null>(null)
  const detached = useRef<Detached | null>(null)

  const deliver = (instance: InputMask, call: () => void) => {
    setTimeout(() => {
      if (attached.current?.instance === instance) {
        call()
      }
    })
  }

  const attach = (element: HTMLInputElement) => {
    const { mask, tokens, maskPlaceholder } = committed.current
    const before = detached.current
    const carried = before?.element === element && before.formatted === element.value
    const instance: InputMask = createMask(element, {
      mask,
      tokens,
      maskPlaceholder,
      onValueChange: state => deliver(instance, () => committed.current.onValueChange?.(state)),
      onReject: (text, state) => deliver(instance, () => committed.current.onReject?.(text, state))
    })

    if (carried) {
      instance.setRaw(before.raw)
    }

    return instance
  }

  const ref = useCallback((node: unknown) => {
    const { current } = attached

    if (current) {
      const { element, instance } = current

      detached.current = { element, raw: instance.raw, formatted: instance.formatted }
      attached.current = null
      instance.destroy()
    }

    const element = node === null ? null : (committed.current.resolveElement ?? resolveInput)(node)

    if (element) {
      const initial = element.value
      const next: Attached = { element, instance: attach(element), initial }

      attached.current = next
      queueMicrotask(() => {
        next.initial = undefined
      })
    }
  }, [])

  useIsomorphicLayoutEffect(() => {
    const { mask, tokens, maskPlaceholder } = committed.current
    const { current } = attached

    committed.current = options

    if (
      !current ||
      (mask === options.mask &&
        tokens === options.tokens &&
        maskPlaceholder === options.maskPlaceholder)
    ) {
      return
    }

    const { element, instance, initial } = current

    if (initial === undefined) {
      const previous = element.value

      instance.update({
        mask: options.mask,
        tokens: options.tokens,
        maskPlaceholder: options.maskPlaceholder
      })

      if (element.value !== previous) {
        report(element, previous)
      }
    } else {
      instance.destroy()
      element.value = initial
      detached.current = null
      current.instance = attach(element)
    }
  })

  return { ref }
}
