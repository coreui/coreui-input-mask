import { JsonPipe } from '@angular/common'
import { Component, signal, viewChild } from '@angular/core'
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators
} from '@angular/forms'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  selector: 'docs-input-mask-forms-example',
  imports: [InputMaskDirective, JsonPipe, ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="send()">
      <label class="form-label" for="imFormPhone">Phone</label>
      <input
        class="form-control mb-2"
        id="imFormPhone"
        type="tel"
        required
        aria-describedby="imFormResult"
        cInputMask="+48 000 000 000"
        formControlName="phone"
      />
      <button class="btn btn-primary me-2" type="submit">Send</button>
      <button class="btn btn-secondary" type="button" (click)="reset()">Reset</button>
      <dl class="row mt-3 mb-0">
        <dt class="col-sm-3">value</dt>
        <dd class="col-sm-9">
          <span class="font-monospace" id="imFormValue">{{
            form.controls.phone.value | json
          }}</span>
        </dd>
        <dt class="col-sm-3">complete</dt>
        <dd class="col-sm-9">
          <span class="font-monospace" id="imFormComplete">{{ mask().complete() }}</span>
        </dd>
        <dt class="col-sm-3">valid</dt>
        <dd class="col-sm-9">
          <span class="font-monospace" id="imFormValid">{{ form.controls.phone.valid }}</span>
        </dd>
        <dt class="col-sm-3">errors</dt>
        <dd class="col-sm-9">
          <span class="font-monospace" id="imFormErrors">{{
            form.controls.phone.errors | json
          }}</span>
        </dd>
      </dl>
      <output class="d-block mt-2" id="imFormResult">{{ result() }}</output>
    </form>
  `
})
export class InputMaskFormsExample {
  readonly form = new FormGroup({
    phone: new FormControl('', {
      nonNullable: true,
      validators: Validators.required
    })
  })
  readonly mask = viewChild.required(InputMaskDirective)
  readonly result = signal('')

  send() {
    const mask = this.mask()

    this.result.set(mask.complete() ? `Sent ${mask.raw()}` : 'Fill in the whole number')
  }

  reset() {
    this.form.reset()
    this.result.set('')
  }
}
