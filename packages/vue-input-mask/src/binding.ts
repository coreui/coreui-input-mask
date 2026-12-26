import {
 type InputMask, type InputMaskOptions, type MaskState, createMask
} from '@coreui/input-mask'

export type VueInputMaskOptions = Omit<InputMaskOptions, 'onValueChange'> & {
  /**
   * Called after a user edit, undo or redo that changes the raw value or the text, and also when a default value, a new mask or a value the model writes changes the formatted text, the raw value or whether it is complete.
   */
  onValueChange?: (state: MaskState) => void
  /**
   * Finds the input in the target, for a component whose input the default lookup does not find.
   */
  resolveElement?: (target: unknown) => HTMLInputElement | null
}

type Applied = Pick<InputMaskOptions, 'mask' | 'tokens' | 'maskPlaceholder'>
type Reported = Pick<MaskState, 'formatted' | 'raw' | 'complete'>

const EMPTY: Reported = { formatted: '', raw: '', complete: false }

const changed = (state: Reported, reported: Reported) =>
  state.formatted !== reported.formatted || state.raw !== reported.raw || state.complete !== reported.complete

const SUPPORTED = [
  'input:not([type])',
  ...['text', 'tel', 'search', 'url', 'password'].map(type => `input[type="${type}"]`)
].join(',')

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).nodeType === 'number'

const inputOf = (node: Node): HTMLInputElement | null => {
  if (node.nodeType !== 1) {
    return null
  }

  const element = node as Element

  return element.matches(SUPPORTED) ?
    (element as HTMLInputElement) :
    element.querySelector<HTMLInputElement>(SUPPORTED)
}

export const resolveInput = (target: unknown): HTMLInputElement | null => {
  if (isNode(target)) {
    return (target as Element).localName === 'input' ?
      (target as HTMLInputElement) :
      inputOf(target)
  }

  const { inputRef, $el } = (target ?? {}) as { inputRef?: unknown; $el?: unknown }

  if (isNode(inputRef)) {
    return inputOf(inputRef)
  }

  return isNode($el) ? inputOf($el) : null
}

const applied = ({ mask, tokens, maskPlaceholder }: VueInputMaskOptions): Applied => ({
  mask,
  tokens,
  maskPlaceholder
})

export function createBinding(read: () => VueInputMaskOptions) {
  let instance: InputMask | undefined
  let element: HTMLInputElement | undefined
  let current: Applied | undefined
  let reported: Reported = EMPTY

  const deliver = (from: InputMask, call: () => void) => {
    setTimeout(() => {
      if (instance === from) {
        call()
      }
    })
  }

  const rewrite = (field: HTMLInputElement, change: () => void) => {
    const before = field.value

    change()

    if (field.value !== before) {
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }

    const from = instance

    if (from && changed(from.state, reported)) {
      const { state } = from

      reported = state
      deliver(from, () => read().onValueChange?.(state))
    }
  }

  const detach = () => {
    instance?.destroy()
    instance = undefined
    element = undefined
    reported = EMPTY
  }

  const attach = (found: HTMLInputElement) => {
    rewrite(found, () => {
      const next = applied(read())
      const created: InputMask = createMask(found, {
        ...next,
        onValueChange(state) {
          reported = state
          deliver(created, () => read().onValueChange?.(state))
        },
        onReject: (text, state) => deliver(created, () => read().onReject?.(text, state))
      })

      instance = created
      element = found
      current = next
    })
  }

  return {
    refresh(target: unknown) {
      const found = target ? (read().resolveElement ?? resolveInput)(target) : null
      const next = applied(read())

      if (found !== (element ?? null)) {
        detach()

        if (found) {
          attach(found)
        }
      } else if (
        instance &&
        element &&
        current &&
        (current.mask !== next.mask ||
          current.tokens !== next.tokens ||
          current.maskPlaceholder !== next.maskPlaceholder)
      ) {
        rewrite(element, () => {
          instance?.update(next)
          current = next
        })
      } else if (element) {
        rewrite(element, () => instance?.sync())
      }
    },
    detach
  }
}
