# @coreui/angular-input-mask

Angular directive for [CoreUI Input Mask](https://github.com/coreui/coreui-input-mask#readme). It adds a mask to
an `<input>` you already render, with or without a forms directive on it:
Reactive Forms, `ngModel` and Signal Forms.

```sh
npm install @coreui/angular-input-mask
```

```ts
import { Component } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<input type="tel" cInputMask="+48 000 000 000" [formControl]="phone" />`
})
export class PhoneField {
  readonly phone = new FormControl('')
}
```

The directive goes on the `<input>` itself, next to `cFormControl` or
any other directive that styles it. The input has to be of type `text`,
`tel`, `search`, `url` or `password`.

## Inputs

| Input | Type | Default | |
| --- | --- | --- | --- |
| `cInputMask` | `string \| MaskKind \| { mask, tokens?, maskPlaceholder? } \| null` | | The pattern, a mask made by `dateMask`, `listMask`, `numberMask` or `regexpMask`, or either with options (`tokens` and `maskPlaceholder` for a pattern only). An empty value removes the mask. |
| `cInputMaskModel` | `'raw' \| 'formatted'` | `'raw'` | What the form control holds. |

```html
<input [cInputMask]="{ mask: '00/00/0000', maskPlaceholder: '_' }" [formControl]="date" />
<input [cInputMask]="plateMask" [formControl]="plate" />
```

```ts
readonly plateMask = { mask: 'AA-000', tokens: { A: /[A-Z]/ } }
```

## What the control holds

With `cInputMaskModel="raw"` the control holds the characters the user typed
into the slots of the mask: for `+48 000 000 000` nine digits, without the
prefix and the spaces. A value written to the control is read the same way,
so a stored `+48 123 456 789` would be read as the digits `481234567`: for
stored formatted values use `"formatted"`. With `"formatted"` the control holds
the text of the field, `+48 123 456 789`, and a written value may be formatted
text or bare characters. When the fixed characters of a mask are characters its
slots accept (`0400`), a partial formatted value such as `142` is read as bare
characters.

```html
<input cInputMask="+48 000 000 000" cInputMaskModel="formatted" [(ngModel)]="phone" />
```

A value the control writes is shown formatted and the form stays pristine. The
control keeps what was written, also when it does not fit the mask, until the
user edits the field or the mask changes: changing the mask of a field that
holds a value sends the control the new value, the way an edit does.

## State and events

```html
<input cInputMask="000-000" #code="cInputMask" (cInputMaskValueChange)="save($event.raw)" />

@if (code.complete()) {
  <button type="submit">Send</button>
}
```

- `formatted()`, `raw()` and `complete()` are signals of the directive; they
  are empty while the field has no mask.
- `cInputMaskValueChange` fires after an edit of the user with
  `{ formatted, raw, complete, selection }`.
- `cInputMaskReject` fires with `{ text, state }` when the mask refuses what
  was typed or pasted.

## Validation

The directive sets no validity of its own. `complete()` and `raw()` of the
directive describe what the field shows: check `complete()` and send `raw()`.
The control can hold a value your code wrote that the field does not show,
until the first edit, and with `updateOn: 'blur'` it follows the field only on
blur.

```ts
import { Component, signal, viewChild } from '@angular/core'
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms'
import { InputMaskDirective } from '@coreui/angular-input-mask'

@Component({
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `
    <form (submit)="$event.preventDefault(); send()">
      <input type="tel" cInputMask="+48 000 000 000" [formControl]="phone" />
      <button type="submit">Send</button>
      <output>{{ sent() }}</output>
    </form>
  `
})
export class PhoneField {
  readonly mask = viewChild.required(InputMaskDirective)
  readonly phone = new FormControl('', { validators: Validators.required })
  readonly sent = signal('')

  send() {
    const mask = this.mask()

    this.sent.set(mask.complete() ? mask.raw() : 'Fill in the whole number')
  }
}
```

## Signal Forms

`[formField]` works with the directive. Angular puts the `maxLength` and
`minLength` rules of a schema on the field as native properties, where they
count the displayed text. With the raw model, write the length rule with
`validate`, or the browser stops the typing at that many characters of the
formatted text.

## Server rendering

On the server the directive attaches nothing and renders the written value
formatted.

## Requirements

Angular 22. `@angular/forms` is a peer dependency also when the input has no
forms directive.

## Documentation

<https://coreui.io/input-mask/angular/docs/getting-started/introduction/>

## More from CoreUI

- [Angular Data Grid](https://coreui.io/data-grid/angular/?src=readme-angular-input-mask-npm): 100,000+ rows with sorting, filtering, virtualization, column pinning, inline editing and CSV export. Commercial license.
- [Angular Scheduler](https://coreui.io/scheduler/angular/?src=readme-angular-input-mask-npm): six views (day, week, month, agenda, resources and timeline) with drag & drop, RFC 5545 recurrence and DST-safe time handling. Commercial license.
- [CoreUI for Angular](https://coreui.io/angular/docs/getting-started/introduction/): the component library. MIT, with a commercial PRO edition.
- [Scroll Area](https://github.com/coreui/coreui-scroll-area#readme): native scrolling with overlay scrollbars you can style. MIT.

## License

[MIT](LICENSE)
