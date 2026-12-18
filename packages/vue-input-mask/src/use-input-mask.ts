import {
  type MaybeRefOrGetter,
  getCurrentInstance,
  onMounted,
  onScopeDispose,
  onUpdated,
  toValue,
  watch
} from 'vue'
import { type VueInputMaskOptions, createBinding } from './binding.ts'

export function useInputMask(
  target: MaybeRefOrGetter<unknown>,
  options: MaybeRefOrGetter<VueInputMaskOptions>
): void {
  const binding = createBinding(() => toValue(options))
  let disposed = false

  const refresh = () => {
    if (!disposed) {
      binding.refresh(toValue(target))
    }
  }

  watch(
    () => {
      const { mask, tokens, maskPlaceholder } = toValue(options)

      return [toValue(target), mask, tokens, maskPlaceholder]
    },
    refresh,
    { flush: 'post', immediate: true }
  )

  if (getCurrentInstance()) {
    onMounted(refresh)
    onUpdated(refresh)
  }

  onScopeDispose(() => {
    disposed = true
    binding.detach()
  })
}
