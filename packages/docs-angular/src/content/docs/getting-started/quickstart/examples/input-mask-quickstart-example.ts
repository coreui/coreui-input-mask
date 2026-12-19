import { Component, signal } from '@angular/core'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-quickstart-example',
  imports: [InputMaskDirective],
  template: `
    <input
      class="form-control mb-2"
      id="imQuickPhone"
      type="tel"
      aria-label="Phone number, 9 digits"
      cInputMask="+48 000 000 000"
      (cInputMaskValueChange)="raw.set($event.raw)"
    />
    <div>
      Raw: <output id="imQuickRaw">{{ raw() }}</output>
    </div>
  `
})
export class InputMaskQuickstartExample {
  readonly raw = signal('')
}
