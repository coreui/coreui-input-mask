import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms'
import { compileMask, createStateFromRaw, unformat } from '@coreui/input-mask'
import type { InputMaskConfig, InputMaskModel } from './input-mask.directive.ts'

export function inputMaskValidator(
  config: InputMaskConfig | string | null,
  model: InputMaskModel = 'raw'
): ValidatorFn {
  const { mask: pattern, ...options } = typeof config === 'string' ? { mask: config } : { ...config }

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

    const shown = createStateFromRaw(mask, unformat(text, mask))
    const bare = createStateFromRaw(mask, text)
    const valid =
      model === 'formatted' && shown.formatted === text ?
        shown.complete :
        bare.complete && bare.raw === text

    return valid ? null : { inputMask: { mask: pattern, value: text } }
  }
}
