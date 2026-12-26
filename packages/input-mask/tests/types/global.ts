/// <reference types="@coreui/input-mask/global" />

const field = document.createElement('input')
const pin = CoreUIInputMask.createMask(field, {
  mask: CoreUIInputMask.regexpMask({ accept: /\d{0,6}/, complete: /\d{4,6}/ })
})
const { format } = CoreUIInputMask
const seen = (value: unknown) => value

pin.setRaw(pin.raw)
window.CoreUIInputMask.getInputMask(field)?.destroy()
globalThis.CoreUIInputMask.initInputMasks(document.body)

// @ts-expect-error the exports of the script file are getters
CoreUIInputMask.format = format
// @ts-expect-error the date global is declared by its own entry
seen(CoreUIInputMaskDate)
// @ts-expect-error the number global is declared by its own entry
seen(CoreUIInputMaskNumber)
// @ts-expect-error the number global is declared by its own entry
seen(window.CoreUIInputMaskNumber)
