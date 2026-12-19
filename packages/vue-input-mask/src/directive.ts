import { type ObjectDirective, nextTick } from 'vue'
import { type VueInputMaskOptions, createBinding } from './binding.ts'

type Value = string | VueInputMaskOptions
type Bound = { value: Value; binding: ReturnType<typeof createBinding> }

const bound = new WeakMap<Element, Bound>()

/**
 * Adds a mask to the element it is placed on, or to the input inside it. The value is a pattern or the options of `useInputMask`.
 */
export const vInputMask: ObjectDirective<HTMLElement, Value> = {
  deep: true,
  mounted(element, { value }) {
    const entry: Bound = {
      value,
      binding: createBinding(() =>
        typeof entry.value === 'string' ? { mask: entry.value } : entry.value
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
