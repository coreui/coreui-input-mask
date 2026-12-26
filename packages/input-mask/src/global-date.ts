import type * as InputMaskDate from './browser-date.ts'

declare global {
  var CoreUIInputMaskDate: Readonly<typeof InputMaskDate>
}
