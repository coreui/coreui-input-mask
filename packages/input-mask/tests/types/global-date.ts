import type * as InputMask from '@coreui/input-mask'

const sameType = <A, B>(same: (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false) =>
  same

sameType<typeof CoreUIInputMaskDate, Readonly<Pick<typeof InputMask, 'dateMask'>>>(true)

const options: InputMask.DateMaskOptions = { format: 'dd/MM/yyyy', max: '2026-12-31' }
const born: InputMask.MaskKind = window.CoreUIInputMaskDate.dateMask(options)
const { dateMask } = CoreUIInputMaskDate

globalThis.CoreUIInputMask.createMask(document.createElement('input'), { mask: born })

// @ts-expect-error the format is required
dateMask({ max: '2026-12-31' })
// @ts-expect-error the exports of the script file are getters
CoreUIInputMaskDate.dateMask = dateMask
