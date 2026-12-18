import { type ObjectDirective, nextTick } from 'vue'
import { type VueInputMaskOptions, createBinding } from './binding.ts'

type Value = string | VueInputMaskOptions
type Bound = { value: Value; binding: ReturnType<typeof createBinding> }

const bound = new WeakMap<Element, Bound>()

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
