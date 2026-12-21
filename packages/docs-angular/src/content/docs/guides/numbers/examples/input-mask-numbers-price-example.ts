import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { numberMask } from '@coreui/input-mask'
import { InputMaskDirective, inputMaskValidator } from '@coreui/angular-input-mask'

const price = numberMask({ currency: 'USD', min: 0 })

@Component({
  selector: 'docs-input-mask-numbers-price-example',
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<input class="form-control" inputmode="decimal" aria-label="Price in US dollars" [cInputMask]="price" [formControl]="control" (blur)="pad()" />
    <div class="form-text" id="imPriceResult">{{ control.value ? (control.valid ? 'Complete' : 'Not complete') + ', raw value ' + control.value : '' }}</div>`
})
export class InputMaskNumbersPriceExample {
  readonly price = price
  readonly control = new FormControl('', { nonNullable: true, validators: [inputMaskValidator(price)] })

  pad() {
    this.control.setValue(price.pad(this.control.value))
  }
}
