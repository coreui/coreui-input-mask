import type * as InputMaskNumber from './browser-number.ts'

declare global {
  var CoreUIInputMaskNumber: Readonly<typeof InputMaskNumber>
}
