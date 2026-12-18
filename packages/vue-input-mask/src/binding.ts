import { type InputMask, type InputMaskOptions, createMask } from '@coreui/input-mask'

export type VueInputMaskOptions = InputMaskOptions & {
  resolveElement?: (target: unknown) => HTMLInputElement | null
}

type Tree = { el?: unknown; anchor?: unknown; component?: { subTree?: Tree } | null }
type Applied = Pick<InputMaskOptions, 'mask' | 'tokens' | 'maskPlaceholder'>

const SUPPORTED = ['text', 'tel', 'search', 'url', 'password']
  .map(type => `input[type="${type}"]`)
  .join(',')

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).nodeType === 'number'

const inputOf = (node: Node): HTMLInputElement | null => {
  if (node.nodeType !== 1) {
    return null
  }

  return (node as Element).localName === 'input' ?
    (node as HTMLInputElement) :
    (node as Element).querySelector<HTMLInputElement>(`input:not([type]),${SUPPORTED}`)
}

const rootNodes = (target: unknown): Node[] => {
  if (isNode(target)) {
    return [target]
  }

  let tree = (target as { $?: { subTree?: Tree } } | null)?.$?.subTree

  while (tree?.component?.subTree) {
    tree = tree.component.subTree
  }

  const nodes: Node[] = []

  for (let node = tree?.el; isNode(node); node = node.nextSibling) {
    nodes.push(node)

    if (!isNode(tree?.anchor) || node === tree.anchor) {
      break
    }
  }

  return nodes
}

export const resolveInput = (target: unknown): HTMLInputElement | null => {
  for (const node of rootNodes(target)) {
    const input = inputOf(node)

    if (input) {
      return input
    }
  }

  return null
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

  const deliver = (from: InputMask, call: () => void) => {
    setTimeout(() => {
      if (instance === from) {
        call()
      }
    })
  }

  const rewrite = (change: () => void) => {
    const field = element

    if (field) {
      const before = field.value

      change()

      if (field.value !== before) {
        field.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
  }

  const detach = () => {
    instance?.destroy()
    instance = undefined
    element = undefined
  }

  const attach = (found: HTMLInputElement | null) => {
    detach()

    if (found) {
      element = found
      rewrite(() => {
        const created: InputMask = createMask(found, {
          ...(current = applied(read())),
          onValueChange: state => deliver(created, () => read().onValueChange?.(state)),
          onReject: (text, state) => deliver(created, () => read().onReject?.(text, state))
        })

        instance = created
      })
    }
  }

  return {
    refresh(target: unknown) {
      const found = target ? (read().resolveElement ?? resolveInput)(target) : null
      const next = applied(read())

      if (found !== (element ?? null)) {
        attach(found)
      } else if (
        instance &&
        current &&
        (current.mask !== next.mask ||
          current.tokens !== next.tokens ||
          current.maskPlaceholder !== next.maskPlaceholder)
      ) {
        current = next
        rewrite(() => instance?.update(next))
      } else {
        rewrite(() => instance?.sync())
      }
    },
    detach
  }
}
