import { Component } from '@angular/core'
import { listMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-optional-parts-zip-example',
  imports: [InputMaskDirective],
  template: `<input class="form-control" inputmode="numeric" autocomplete="postal-code" aria-label="ZIP code, 5 or 9 digits" [cInputMask]="zip" />`
})
export class InputMaskOptionalPartsZipExample {
  readonly zip = listMask(['00000', '00000-0000'])
}
