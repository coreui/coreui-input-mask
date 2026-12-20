import { Component } from '@angular/core'
import { numberMask } from '@coreui/input-mask'
import { InputMaskDirective } from '@coreui/angular-input-mask'

const share = numberMask({
  suffix: '%',
  maximumFractionDigits: 1,
  min: 0,
  max: 100
})

@Component({
  selector: 'docs-input-mask-numbers-share-example',
  imports: [InputMaskDirective],
  template: `<input class="form-control" inputmode="decimal" aria-label="Share, 0 to 100 percent" [cInputMask]="share" />`
})
export class InputMaskNumbersShareExample {
  readonly share = share
}
