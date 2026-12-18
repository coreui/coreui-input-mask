import {
  type InputMask,
  type MaskState,
  applyEdit,
  compileMask,
  createMask,
  createState,
  format,
  getInputMask,
  initInputMasks,
  unformat
} from '@coreui/input-mask'
import '@coreui/input-mask/auto'

declare const input: HTMLInputElement

const mask: InputMask = createMask(input, {
  mask: 'AA 0000',
  tokens: { A: { test: /[A-Z]/, transform: char => char.toUpperCase() } },
  onValueChange: state => [state.raw satisfies string, state.complete satisfies boolean],
  onReject: (text, state) => [text satisfies string, state.raw satisfies string]
})
const compiled = compileMask('00-00')
const state: MaskState = applyEdit(compiled, createState(compiled, '12'), {
  type: 'insert',
  text: '3'
})
const formatted: string = format('1234', compiled)
const raw: string = unformat(formatted, '00-00')

// @ts-expect-error the state is read-only
state.raw = raw
// @ts-expect-error an edit needs a known type
applyEdit(compiled, state, { type: 'unknown' })
// @ts-expect-error options need a mask
createMask(input, {})
mask.setRaw(mask.raw)
getInputMask(input)?.setRaw(mask.raw)

for (const declared of [...initInputMasks(), ...initInputMasks(input), ...initInputMasks(document.body)]) {
  declared.destroy()
}
