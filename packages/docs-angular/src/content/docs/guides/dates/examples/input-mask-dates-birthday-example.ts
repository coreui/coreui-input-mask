import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { dateMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-dates-birthday-example',
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<label class="form-label" for="imBirthday">Date of birth, DD/MM/YYYY</label>
    <input class="form-control" id="imBirthday" inputmode="decimal" autocomplete="bday" aria-describedby="imBirthdayResult" #mask="cInputMask" [cInputMask]="birthday" [formControl]="control" />
    <output class="form-text d-block" id="imBirthdayResult">
      @if (mask.complete()) {
        Control value {{ control.value }}
      } @else if (control.value.length === 10) {
        This date does not exist or is before 1900
      }
    </output>`
})
export class InputMaskDatesBirthdayExample {
  readonly birthday = dateMask({ format: 'dd/MM/yyyy', min: '1900-01-01' })
  readonly control = new FormControl('', { nonNullable: true })
}
