import { Component } from '@angular/core'
import { type InputMaskConfig, InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-patterns-tokens-example',
  imports: [InputMaskDirective],
  template: `<input class="form-control" id="imColor" aria-label="Color, 6 hex digits" [cInputMask]="color" />`
})
export class InputMaskPatternsTokensExample {
  readonly color: InputMaskConfig = {
    mask: '#XXXXXX',
    tokens: {
      X: { test: /[0-9A-F]/, transform: char => char.toUpperCase() }
    }
  }
}
