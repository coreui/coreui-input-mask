import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { listMask } from '@coreui/input-mask'
import { InputMaskDirective, inputMaskValidator } from '@coreui/angular-input-mask'

const taxId = listMask(['000.000.000-00', '00.000.000/0000-00'])

@Component({
  selector: 'docs-input-mask-lists-list-example',
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<input class="form-control" inputmode="numeric" aria-label="CPF, 11 digits, or CNPJ, 14 digits" aria-describedby="imTaxIdResult" [cInputMask]="taxId" [formControl]="control" />
    <output class="form-text d-block" id="imTaxIdResult">{{ control.value ? (control.valid ? 'Complete' : 'Not complete') + ', raw value ' + control.value : '' }}</output>`
})
export class InputMaskListsListExample {
  readonly taxId = taxId
  readonly control = new FormControl('', { nonNullable: true, validators: [inputMaskValidator(taxId)] })
}
