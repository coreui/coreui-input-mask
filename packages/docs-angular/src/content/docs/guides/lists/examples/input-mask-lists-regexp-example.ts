import { Component } from '@angular/core'
import { regexpMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-lists-regexp-example',
  imports: [InputMaskDirective],
  template: `<input class="form-control" inputmode="numeric" aria-label="PIN, 4 to 6 digits" [cInputMask]="pin" />`
})
export class InputMaskListsRegexpExample {
  readonly pin = regexpMask({ accept: /\d{0,6}/, complete: /\d{4,6}/ })
}
