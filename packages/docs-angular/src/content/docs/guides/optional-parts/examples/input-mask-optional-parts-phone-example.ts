import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { listMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

const tokens = {
  P: /4/,
  L: /8/,
  F: /3/,
  U: /1/
}
const phones = listMask([
  '+PL 000 000 000',
  '+FF 0 00 00 00 00',
  '+U (000) 000-0000',
  `+${'0'.repeat(30)}`
], { tokens })

@Component({
  selector: 'docs-input-mask-optional-parts-phone-example',
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<label class="form-label" for="imCountryPhone">Phone number with the country code</label>
    <input class="form-control" id="imCountryPhone" type="tel" autocomplete="tel" aria-describedby="imCountryPhoneResult" #mask="cInputMask" [cInputMask]="phones" [formControl]="control" />
    <output class="form-text d-block" id="imCountryPhoneResult">{{ mask.complete() ? 'Complete: +' + control.value : '' }}</output>`
})
export class InputMaskOptionalPartsPhoneExample {
  readonly phones = phones
  readonly control = new FormControl('', { nonNullable: true })
}
