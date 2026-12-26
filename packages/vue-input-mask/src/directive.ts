import type { MaskKind } from '@coreui/input-mask'
import { type ObjectDirective, nextTick } from 'vue'
import { type VueInputMaskOptions, createBinding } from './binding.ts'

type Value = string | MaskKind | VueInputMaskOptions
type Bound = { value: Value; binding: ReturnType<typeof createBinding> }

const bound = new WeakMap<Element, Bound>()

/**
 * Adds a mask to the element it is placed on, or to the input inside it. The value is a pattern, a kind made by `dateMask`, `listMask`, `numberMask` or `regexpMask`, or the options of `useInputMask`.
 */
export const vInputMask: ObjectDirective<HTMLElement, Value> = {
  deep: true,
  mounted(element, { value }) {
    const entry: Bound = {
      value,
      binding: createBinding(() =>
        typeof entry.value === 'string' || 'version' in entry.value ?
          { mask: entry.value as string | MaskKind } :
          entry.value
      )
    }

    bound.set(element, entry)
    entry.binding.refresh(element)
    nextTick(() => {
      if (bound.get(element) === entry) {
        entry.binding.refresh(element)
      }
    })
  },
  updated(element, { value }) {
    const entry = bound.get(element)

    if (entry) {
      entry.value = value
      entry.binding.refresh(element)
    }
  },
  unmounted(element) {
    bound.get(element)?.binding.detach()
    bound.delete(element)
  }
}
