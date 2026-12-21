import type * as InputMask from './browser.ts'

declare global {
  var CoreUIInputMask: Readonly<typeof InputMask>
}
