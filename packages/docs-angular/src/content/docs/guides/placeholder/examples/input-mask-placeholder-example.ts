import { Component } from '@angular/core'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-placeholder-example',
  imports: [InputMaskDirective],
  template: `
    <input
      class="form-control mb-2"
      id="imPlaceholderUnderscore"
      aria-label="Date of birth, DD/MM/YYYY"
      [cInputMask]="{ mask: '00/00/0000', maskPlaceholder: '_' }"
    />
    <input
      class="form-control"
      id="imPlaceholderLetters"
      aria-label="Start date, DD/MM/YYYY"
      [cInputMask]="{ mask: '00/00/0000', maskPlaceholder: 'dd/mm/yyyy' }"
    />
  `
})
export class InputMaskPlaceholderExample {}
