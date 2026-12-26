import { Component } from '@angular/core'
import { dateMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-dates-time-example',
  imports: [InputMaskDirective],
  template: `<label class="form-label" for="imTime">Arrival, 08:00 to 17:30</label>
    <input class="form-control" id="imTime" inputmode="decimal" [cInputMask]="arrival" />`
})
export class InputMaskDatesTimeExample {
  readonly arrival = dateMask({ format: 'HH:mm', min: '08:00', max: '17:30' })
}
