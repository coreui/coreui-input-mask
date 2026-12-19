import { Component } from '@angular/core'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-introduction-example',
  imports: [InputMaskDirective],
  template: `
    <input
      class="form-control"
      id="imIntroPhone"
      type="tel"
      aria-label="Phone number, 9 digits"
      cInputMask="+48 000 000 000"
    />
  `
})
export class InputMaskIntroductionExample {}
