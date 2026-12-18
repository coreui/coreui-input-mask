import { initInputMasks } from './declarative.ts'

if (globalThis.document?.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initInputMasks(), { once: true })
} else {
  initInputMasks()
}
