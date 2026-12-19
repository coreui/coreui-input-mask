import { Component, signal } from '@angular/core'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-reject-example',
  imports: [InputMaskDirective],
  template: `
    <input
      class="form-control mb-2"
      id="imReject"
      aria-label="Code, 6 digits"
      aria-describedby="imRejectStatus"
      cInputMask="000-000"
      (cInputMaskReject)="reject()"
      (cInputMaskValueChange)="status.set('')"
    />
    <div id="imRejectStatus" role="status">{{ status() }}</div>
  `
})
export class InputMaskRejectExample {
  readonly status = signal('')

  reject() {
    this.status.set('Digits only')
  }
}
