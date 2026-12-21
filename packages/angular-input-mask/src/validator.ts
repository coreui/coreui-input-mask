import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms'
import {
 compileMask, createState, createStateFromRaw, unformat
} from '@coreui/input-mask'
import type { MaskKind } from '@coreui/input-mask'
import { type InputMaskConfig, type InputMaskModel, isBareMask } from './input-mask.directive.ts'

/**
 * Creates a validator that fails while the control holds a value that does not fill the mask. An empty value passes.
 * @param config The pattern, a kind, or either with options, as given to the directive.
 * @param model What the control holds, as `cInputMaskModel` of the directive.
 * @returns A validator that reports `{ inputMask: { mask, value } }`.
 */
export function inputMaskValidator(
  config: InputMaskConfig | MaskKind | string | null,
  model: InputMaskModel = 'raw'
): ValidatorFn {
  const { mask: pattern, ...options } = isBareMask(config) ? { mask: config } : { ...config }

  if (!pattern) {
    return () => null
  }

  const mask = compileMask(pattern, options)

  return (control: AbstractControl): ValidationErrors | null => {
    const { value } = control
    const text = value === null || value === undefined ? '' : String(value)

    if (text === '') {
      return null
    }

    if (mask.type === 'number') {
      return (model === 'formatted' ? createState(mask, text) : createStateFromRaw(mask, text)).complete ?
        null :
        { inputMask: { mask: pattern, value: text } }
    }

    const shown = createStateFromRaw(mask, unformat(text, mask))
    const bare = createStateFromRaw(mask, text)
    const valid =
      model === 'formatted' && shown.formatted === text ?
        shown.complete :
        bare.complete && bare.raw === text

    return valid ? null : { inputMask: { mask: pattern, value: text } }
  }
}
