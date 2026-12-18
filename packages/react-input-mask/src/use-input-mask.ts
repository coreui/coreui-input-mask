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

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect

const isElement = (node: unknown): node is Element =>
  typeof node === 'object' && node !== null && (node as Node).nodeType === 1

const resolveInput = (node: unknown): HTMLInputElement | null => {
  if (isElement(node)) {
    return node.localName === 'input' ? (node as HTMLInputElement) : node.querySelector('input')
  }

  const inner = (node as { input?: unknown } | null)?.input

  return isElement(inner) && inner.localName === 'input' ? (inner as HTMLInputElement) : null
}

export function useInputMask(options: UseInputMaskOptions): UseInputMaskResult {
  const committed = useRef(options)
  const instance = useRef<InputMask | null>(null)

  const ref = useCallback((node: unknown) => {
    const { mask, tokens, maskPlaceholder, resolveElement = resolveInput } = committed.current
    const element = node === null ? null : resolveElement(node)

    instance.current?.destroy()
    instance.current =
      element &&
      createMask(element, {
        mask,
        tokens,
        maskPlaceholder,
        onValueChange: state => committed.current.onValueChange?.(state),
        onReject: (text, state) => committed.current.onReject?.(text, state)
      })
  }, [])

  useIsomorphicLayoutEffect(() => {
    const { mask, tokens, maskPlaceholder } = committed.current

    committed.current = options

    if (
      mask !== options.mask ||
      tokens !== options.tokens ||
      maskPlaceholder !== options.maskPlaceholder
    ) {
      instance.current?.update({
        mask: options.mask,
        tokens: options.tokens,
        maskPlaceholder: options.maskPlaceholder
      })
    }
  })

  return { ref }
}
