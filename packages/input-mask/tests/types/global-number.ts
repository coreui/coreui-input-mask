import type * as InputMask from '@coreui/input-mask'

const sameType = <A, B>(same: (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false) =>
  same

sameType<typeof CoreUIInputMask, Readonly<Omit<typeof InputMask, 'dateMask' | 'numberMask'>>>(true)
sameType<typeof CoreUIInputMaskNumber, Readonly<Pick<typeof InputMask, 'numberMask'>>>(true)

const price: InputMask.NumberMask = window.CoreUIInputMaskNumber.numberMask({ currency: 'USD', min: 0 })
const mask = globalThis.CoreUIInputMask.createMask(document.createElement('input'), { mask: price })
const { numberMask } = CoreUIInputMaskNumber

mask.setRaw(price.pad(mask.raw))

// @ts-expect-error the exports of the script file are getters
CoreUIInputMaskNumber.numberMask = numberMask
