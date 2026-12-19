import { type InputMask, createMask, getInputMask } from './dom.ts'

const MASK = 'data-coreui-input-mask'
const PLACEHOLDER = 'data-coreui-input-mask-placeholder'
const SELECTOR = `input[${MASK}]:not([${MASK}=""])`
const DECLARED = Symbol.for('coreui.input-mask@1.declared')
const shared = globalThis as { [DECLARED]?: WeakMap<HTMLInputElement, InputMask> }

shared[DECLARED] ??= new WeakMap()

const declared = shared[DECLARED]

const attach = (element: HTMLInputElement): InputMask | undefined => {
  const existing = getInputMask(element)

  if (existing && declared.get(element) !== existing) {
    return undefined
  }

  try {
    const instance = createMask(element, {
      mask: element.getAttribute(MASK)!,
      maskPlaceholder: element.getAttribute(PLACEHOLDER) ?? undefined
    })

    declared.set(element, instance)

    return instance
  } catch (error) {
    console.error(error, element)

    return existing
  }
}

/**
 * Masks every input with `data-coreui-input-mask` under a root, and follows a changed pattern or placeholder of one masked earlier.
 * @param root A document, an element, the input itself, a fragment or a shadow root; `document` when omitted.
 * @returns The instances of the fields with the attribute, without those whose mask your code created.
 */
export function initInputMasks(root?: Document | DocumentFragment | Element): InputMask[] {
  const scope = root ?? (typeof document === 'undefined' ? undefined : document)

  if (!scope) {
    return []
  }

  const elements = [...scope.querySelectorAll<HTMLInputElement>(SELECTOR)]

  if ('matches' in scope && scope.matches(SELECTOR)) {
    elements.unshift(scope as HTMLInputElement)
  }

  return elements.map(element => attach(element)).filter(instance => instance !== undefined)
}
