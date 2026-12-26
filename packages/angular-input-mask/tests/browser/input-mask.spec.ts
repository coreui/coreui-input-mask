import {
  ChangeDetectionStrategy,
  Component,
  type EnvironmentProviders,
  NgZone,
  type Provider,
  type Type,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
  signal,
  viewChild,
  viewChildren
} from '@angular/core'
import { type ComponentFixture, TestBed } from '@angular/core/testing'
import {
  COMPOSITION_BUFFER_MODE,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators
} from '@angular/forms'
import { FormField, form, maxLength } from '@angular/forms/signals'
import { FormControlDirective } from '@coreui/angular'
import {
 type MaskKind, type MaskState, dateMask, listMask, numberMask
} from '@coreui/input-mask'
import {
 afterEach, describe, expect, it
} from 'vitest'
import { cdp, server, userEvent } from 'vitest/browser'
import {
  type InputMaskConfig,
  InputMaskDirective,
  type InputMaskReject
} from '../../src/index.ts'

const PHONE = '+48 000 000 000'
const TAX = listMask(['000.000.000-00', '00.000.000/0000-00'])
let fixture: ComponentFixture<unknown> | undefined

const mount = async <T>(component: Type<T>, providers: Array<EnvironmentProviders | Provider> = []) => {
  TestBed.configureTestingModule({ providers })

  const created = TestBed.createComponent(component)

  fixture = created
  document.body.append(created.nativeElement)
  created.autoDetectChanges()
  await created.whenStable()

  return {
    component: created.componentInstance,
    field: created.nativeElement.querySelector('input') as HTMLInputElement,
    fixture: created
  }
}

const type = async (field: HTMLInputElement, text: string) => {
  field.focus()
  await userEvent.keyboard(text)
}

const tick = () =>
  new Promise(resolve => {
    setTimeout(resolve, 20)
  })

afterEach(() => {
  fixture?.destroy()
  fixture = undefined
  TestBed.resetTestingModule()
  document.body.replaceChildren()
})

@Component({
  imports: [InputMaskDirective],
  template: `<input
    #ref="cInputMask"
    [cInputMask]="mask()"
    [cInputMaskModel]="model()"
    [value]="initial"
    (cInputMaskReject)="rejected.push($event)"
    (cInputMaskValueChange)="changes.push($event)"
  />`
})
class Plain {
  readonly changes: MaskState[] = []
  readonly directive = viewChild.required(InputMaskDirective)
  readonly initial = '123'
  readonly mask = signal<InputMaskConfig | string | null>(PHONE)
  readonly model = signal<'formatted' | 'raw'>('formatted')
  readonly rejected: InputMaskReject[] = []
}

@Component({
  imports: [InputMaskDirective, ReactiveFormsModule],
  template: `<input [cInputMask]="mask()" [cInputMaskModel]="model()" [formControl]="control" />`
})
class Reactive {
  readonly control = new FormControl('', { nonNullable: true })
  readonly mask = signal<InputMaskConfig | MaskKind | string | null>(PHONE)
  readonly model = signal<'formatted' | 'raw'>('formatted')
}

@Component({
  imports: [InputMaskDirective, FormsModule],
  template: `<input cInputMask="00-00" cInputMaskModel="formatted" [(ngModel)]="text" />`
})
class TemplateDriven {
  readonly text = signal('1234')
}

describe.each([
  ['zoneless', provideZonelessChangeDetection()],
  ['zone', provideZoneChangeDetection()]
])('InputMaskDirective (%s)', (_, detection) => {
  it('N1 masks a plain input, formats its value and exposes the state', async () => {
    const { component, field } = await mount(Plain, [detection])
    const directive = component.directive()

    expect(field.value).toBe('+48 123')
    expect([directive.formatted(), directive.raw(), directive.complete()]).toEqual([
      '+48 123',
      '123',
      false
    ])

    await type(field, '456789x')

    expect(field.value).toBe('+48 123 456 789')
    expect([directive.formatted(), directive.raw(), directive.complete()]).toEqual([
      '+48 123 456 789',
      '123456789',
      true
    ])
    expect(component.changes.at(-1)?.raw).toBe('123456789')
    expect(component.changes).toHaveLength(6)
    expect(component.rejected.map(({ text }) => text)).toEqual(['x'])
  })

  it('N3 formats a value the control writes and leaves the control pristine', async () => {
    const { component, field } = await mount(Reactive, [detection])

    expect([field.value, component.control.value]).toEqual(['', ''])

    component.control.setValue('123456789')

    expect([field.value, component.control.value, component.control.dirty]).toEqual([
      '+48 123 456 789',
      '123456789',
      false
    ])
  })

  it('K7 takes a kind in cInputMask and gives the control the text of the shown pattern', async () => {
    const { component, field, fixture: created } = await mount(Reactive, [detection])

    component.mask.set(TAX)
    created.detectChanges()
    await type(field, '123456789012')

    expect([field.value, component.control.value]).toEqual(['12.345.678/9012', '12.345.678/9012'])
  })

  it('K7 M23 takes a number kind in cInputMask and gives the control the regrouped text', async () => {
    const { component, field, fixture: created } = await mount(Reactive, [detection])

    component.mask.set(numberMask({ maximumFractionDigits: 2 }))
    created.detectChanges()
    await type(field, '12345,6')

    expect([field.value, component.control.value]).toEqual(['12,345.6', '12,345.6'])
  })

  it('K7 T5 T8 takes a date kind in cInputMask, reads an ISO control value and gives one back', async () => {
    const { component, field, fixture: created } = await mount(Reactive, [detection])

    component.model.set('raw')
    component.control.setValue('')
    component.mask.set(dateMask({ format: 'dd/MM/yyyy' }))
    created.detectChanges()
    await tick()
    component.control.setValue('2026-12-31')

    expect(field.value).toBe('31/12/2026')

    component.control.setValue('')
    await type(field, '1/2/2026')

    expect([field.value, component.control.value]).toEqual(['01/02/2026', '2026-02-01'])
  })

  it('N4 gives the control the formatted text on each edit and nothing for a rejected one', async () => {
    const { component, field } = await mount(Reactive, [detection])
    const seen: string[] = []

    component.control.valueChanges.subscribe(value => seen.push(value))
    await type(field, '12x3')

    expect(seen).toEqual(['+48 1', '+48 12', '+48 123'])
    expect([component.control.value, component.control.dirty]).toEqual(['+48 123', true])
  })

  it('N4 gives the control the raw value when cInputMaskModel is raw, and takes raw from it', async () => {
    const { component, field } = await mount(Reactive, [detection])

    component.model.set('raw')
    await tick()
    component.control.setValue('48123456789')

    expect(field.value).toBe('+48 481 234 567')

    component.control.setValue('123')

    expect(field.value).toBe('+48 123')

    await type(field, '4')

    expect([field.value, component.control.value]).toEqual(['+48 123 4', '1234'])
  })

  it('N3 N4 keeps a prefix typed by hand out of a raw model and clears it with an empty value', async () => {
    const { component, field } = await mount(Reactive, [detection])
    const { control } = component

    component.model.set('raw')
    await tick()
    await type(field, '+48 ')

    expect([field.value, control.value, control.dirty]).toEqual(['+48 ', '', true])

    control.reset()

    expect([field.value, control.value]).toEqual(['', ''])

    await type(field, '+48 1')

    expect([field.value, control.value]).toEqual(['+48 1', '1'])
  })

  it('N4 gives a formatted model the prefix typed by hand', async () => {
    const { component, field } = await mount(Reactive, [detection])

    await type(field, '+48')
    await tick()

    expect([field.value, component.control.value]).toEqual(['+48', '+48'])

    component.control.setValue('')

    expect(field.value).toBe('')
  })

  it('N4 keeps ngModel and the field in step', async () => {
    const { component, field, fixture } = await mount(TemplateDriven, [detection])

    await fixture.whenStable()

    expect(field.value).toBe('12-34')

    await type(field, '{Backspace}')

    expect([field.value, component.text()]).toEqual(['12-3', '12-3'])

    component.text.set('99')
    await fixture.whenStable()
    await tick()

    expect(field.value).toBe('99')
  })

  it('N5 sends the control the text a new mask produces', async () => {
    const { component, field } = await mount(Reactive, [detection])

    await type(field, '123456')
    component.mask.set('000-000')
    await tick()

    expect([field.value, component.control.value]).toEqual(['123-456', '123-456'])

    component.mask.set(null)
    await tick()
    await type(field, 'x')

    expect([field.value, component.control.value]).toEqual(['123-456x', '123-456x'])
  })

  it('N6 marks the control touched on blur and follows disable', async () => {
    const { component, field } = await mount(Reactive, [detection])

    field.focus()
    field.blur()

    expect(component.control.touched).toBe(true)

    component.control.disable()

    expect(field.disabled).toBe(true)

    component.control.enable()

    expect(field.disabled).toBe(false)
  })

  it('N7 empties the field and the history on reset', async () => {
    const { component, field } = await mount(Reactive, [detection])

    await type(field, '123')
    component.control.reset()

    expect([field.value, component.control.value, component.control.pristine]).toEqual([
      '',
      '',
      true
    ])

    await userEvent.keyboard('{Control>}z{/Control}')

    expect(field.value).toBe('')
  })
})

describe('InputMaskDirective', () => {
  it('N2 follows a new mask, new tokens and a removed placeholder on a plain input', async () => {
    const { component, field } = await mount(Plain)

    component.mask.set({ mask: '00/00', maskPlaceholder: '_' })
    await tick()

    expect(field.value).toBe('12/3_')

    component.mask.set({ mask: '00/00' })
    await tick()

    expect(field.value).toBe('12/3')

    component.mask.set({ mask: 'XX/00', tokens: { X: /[2-3]/ } })
    await tick()

    expect(field.value).toBe('23')
    expect(component.directive().raw()).toBe('23')
  })

  it('N8 holds the value until blur with updateOn blur', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="00-00" cInputMaskModel="formatted" [formControl]="control" />`
    })
    class OnBlur {
      readonly control = new FormControl('', { nonNullable: true, updateOn: 'blur' })
    }

    const { component, field } = await mount(OnBlur)

    await type(field, '123')

    expect(component.control.value).toBe('')

    field.blur()

    expect(component.control.value).toBe('12-3')
  })

  it('N7 follows form.reset() with a value and a native reset button', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<form [formGroup]="form">
        <input cInputMask="00-00" cInputMaskModel="formatted" formControlName="code" />
        <button type="reset">Reset</button>
      </form>`
    })
    class InForm {
      readonly form = new FormGroup({
        code: new FormControl('', { nonNullable: true, validators: Validators.required })
      })
    }

    const { component, field, fixture } = await mount(InForm)

    await type(field, '1234')
    component.form.reset({ code: '56' })

    expect([field.value, component.form.controls.code.value]).toEqual(['56', '56'])

    await type(field, '7')

    expect(component.form.controls.code.value).toBe('56-7');
(fixture.nativeElement as HTMLElement).querySelector('button')!.click()
    await tick()

    expect([field.value, component.form.controls.code.value]).toEqual(['', ''])
  })

  it('N2 refuses an input of a type that cannot be masked', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input type="number" cInputMask="000" [formControl]="control" />`
    })
    class Unsupported {
      readonly control = new FormControl(1)
    }

    await expect(mount(Unsupported)).rejects.toThrow('cInputMask needs an <input> of type')
  })

  it('N13 removes the mask when the directive is destroyed', async () => {
    const { field, fixture } = await mount(Plain)

    fixture.destroy()
    document.body.append(field)
    await type(field, 'x')

    expect(field.value).toBe('+48 123x')
  })

  it.runIf(server.browser === 'chromium')(
    'N4 gives the control one value after a composition',
    async () => {
      @Component({
        imports: [InputMaskDirective, ReactiveFormsModule],
        template: `<input cInputMask="00-00" cInputMaskModel="formatted" [formControl]="control" />`
      })
      class Composing {
        readonly control = new FormControl('', { nonNullable: true })
      }

      const { component, field } = await mount(Composing)
      const session = cdp() as unknown as {
        send(method: string, parameters: object): Promise<void>
      }
      const seen: string[] = []

      await type(field, '12')
      component.control.valueChanges.subscribe(value => seen.push(value))
      await session.send('Input.imeSetComposition', {
        text: '3',
        selectionStart: 1,
        selectionEnd: 1
      })

      expect([field.value, component.control.value]).toEqual(['123', '12'])

      await session.send('Input.insertText', { text: '3' })
      await tick()

      expect([field.value, component.control.value]).toEqual(['12-3', '12-3'])
      expect(seen).toEqual(['12-3'])
    }
  )
})

describe('after review', () => {
  it('N1 works next to cFormControl of @coreui/angular', async () => {
    @Component({
      imports: [FormControlDirective, InputMaskDirective, ReactiveFormsModule],
      template: `<input cFormControl cInputMask="+48 000 000 000" [formControl]="control" />`
    })
    class CoreUI {
      readonly control = new FormControl('123', { nonNullable: true })
    }

    const { component, field } = await mount(CoreUI)

    expect([field.value, field.classList.contains('form-control')]).toEqual(['+48 123', true])

    await type(field, '4')

    expect([field.value, component.control.value]).toEqual(['+48 123 4', '1234'])
  })

  it('N7 leaves a native reset as Angular leaves it on a plain input', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<form [formGroup]="form">
        <input cInputMask="00-00" formControlName="masked" />
        <input id="plain" formControlName="plain" />
        <button type="reset">Reset</button>
      </form>`
    })
    class Native {
      readonly form = new FormGroup({
        masked: new FormControl('1234', { nonNullable: true }),
        plain: new FormControl('1234', { nonNullable: true })
      })
    }

    const { component, field, fixture } = await mount(Native)
    const host = fixture.nativeElement as HTMLElement

    await type(field, '{Backspace}')
    host.querySelector('button')!.click()
    await tick()

    expect([
      host.querySelector<HTMLInputElement>('#plain')!.value,
      component.form.controls.plain.value
    ]).toEqual(['', '1234'])
    expect([field.value, component.form.controls.masked.value]).toEqual(['', '1234'])
  })

  it('N3 keeps a value the control writes back as it is', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="0400" cInputMaskModel="formatted" [formControl]="control" />`
    })
    class Echo {
      readonly control = new FormControl('', { nonNullable: true })
    }

    const { component, field } = await mount(Echo)

    await type(field, '12')

    expect(field.value).toBe('142')

    component.control.setValue(component.control.value)

    expect([field.value, component.control.value]).toEqual(['142', '142'])

    await userEvent.keyboard('{Control>}z{/Control}')

    expect(field.value).toBe('1')
  })

  it('N4 keeps a value the page writes from valueChanges', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input
        #ref="cInputMask"
        cInputMask="000"
        [formControl]="control"
        (cInputMaskValueChange)="changes.push($event.raw)"
      />`
    })
    class Reentrant {
      readonly changes: string[] = []
      readonly control = new FormControl('', { nonNullable: true })
      readonly directive = viewChild.required(InputMaskDirective)
    }

    const { component, field } = await mount(Reentrant)

    component.control.valueChanges.subscribe(value => {
      if (value === '1') {
        component.control.setValue('99', { emitEvent: false })
      }
    })
    await type(field, '1')

    expect([field.value, component.control.value, component.directive().raw()]).toEqual([
      '99',
      '99',
      '99'
    ])
    expect(component.changes).toEqual(['1'])
  })

  it('N2 follows the control to another one', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="00-00" [formControl]="control()" />`
    })
    class Swapped {
      readonly first = new FormControl('12', { nonNullable: true })
      readonly second = new FormControl('3456', { nonNullable: true })
      readonly control = signal(this.first)
    }

    const { component, field, fixture } = await mount(Swapped)

    expect(field.value).toBe('12')

    component.control.set(component.second)
    await fixture.whenStable()

    expect(field.value).toBe('34-56')

    await type(field, '{Backspace}')

    expect([component.first.value, component.second.value]).toEqual(['12', '345'])
  })

  it('N5 sends one value for a mask and a model changed together', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input [cInputMask]="mask()" [cInputMaskModel]="model()" [formControl]="control" />`
    })
    class Both {
      readonly control = new FormControl('', { nonNullable: true })
      readonly mask = signal('00-00')
      readonly model = signal<'formatted' | 'raw'>('formatted')
    }

    const { component, field } = await mount(Both)
    const seen: string[] = []

    await type(field, '1234')
    component.control.valueChanges.subscribe(value => seen.push(value))
    component.mask.set('000')
    component.model.set('raw')
    await tick()

    expect(field.value).toBe('123')
    expect(seen).toEqual(['123'])
  })

  it('N5 holds the value of a new mask until blur with updateOn blur', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input [cInputMask]="mask()" [formControl]="control" />`
    })
    class Held {
      readonly control = new FormControl('1234', { nonNullable: true, updateOn: 'blur' })
      readonly mask = signal('00-00')
    }

    const { component, field } = await mount(Held)

    component.mask.set('000')
    await tick()

    expect([field.value, component.control.value, component.control.dirty]).toEqual([
      '123',
      '1234',
      false
    ])

    field.focus()
    field.blur()

    expect([component.control.value, component.control.dirty]).toEqual(['123', true])
  })

  it('N9 renders the control value in an OnPush component without zones after typing and undo', async () => {
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="00-00" [formControl]="control" /><output>{{ control.value }}</output>`
    })
    class Pushed {
      readonly control = new FormControl('', { nonNullable: true })
    }

    const { field, fixture } = await mount(Pushed, [provideZonelessChangeDetection()])
    const output = (fixture.nativeElement as HTMLElement).querySelector('output')!

    await type(field, '123')
    await fixture.whenStable()

    expect(output.textContent).toBe('123')

    await userEvent.keyboard('{Control>}z{/Control}')
    await fixture.whenStable()

    expect(output.textContent).toBe('12')
  })

  it('N10 follows a bound value on a plain input and shows the state above the field', async () => {
    @Component({
      imports: [InputMaskDirective],
      template: `<output>{{ ref.raw() }}</output
        ><input #ref="cInputMask" cInputMask="00-00" [value]="value()" />`
    })
    class Bound {
      readonly value = signal('12')
    }

    const { component, field, fixture } = await mount(Bound)
    const output = (fixture.nativeElement as HTMLElement).querySelector('output')!

    await fixture.whenStable()

    expect([field.value, output.textContent]).toEqual(['12', '12'])

    component.value.set('3456')
    await fixture.whenStable()

    expect([field.value, output.textContent]).toEqual(['34-56', '3456'])
  })

  it('N3 leaves a template-driven form pristine after the first value', async () => {
    @Component({
      imports: [InputMaskDirective, FormsModule],
      template: `<form #form="ngForm">
        <input cInputMask="00-00" cInputMaskModel="formatted" name="code" value="5678" [(ngModel)]="text" />
      </form>`
    })
    class Pristine {
      readonly form = viewChild.required<{ dirty: boolean; value: unknown }>('form')
      readonly text = signal('1234')
    }

    const { component, field, fixture } = await mount(Pristine)

    await fixture.whenStable()
    await tick()

    expect([field.value, component.form().dirty, component.text()]).toEqual([
      '12-34',
      false,
      '1234'
    ])
  })

  it('N9 calls the control inside the Angular zone', async () => {
    const { component, field } = await mount(Reactive, [provideZoneChangeDetection()])
    const inside: boolean[] = []

    component.control.valueChanges.subscribe(() => inside.push(NgZone.isInAngularZone()))
    await type(field, '1')
    await userEvent.keyboard('{Control>}z{/Control}')

    expect(inside).toEqual([true, true])
  })

  it('N11 works as the accessor of a Signal Forms field', async () => {
    @Component({
      imports: [InputMaskDirective, FormField],
      template: `<input cInputMask="0400" cInputMaskModel="formatted" [formField]="fields.code" />`
    })
    class Signals {
      readonly data = signal({ code: '1' })
      readonly fields = form(this.data)
    }

    const { component, field, fixture } = await mount(Signals)

    expect([field.value, component.fields.code().dirty()]).toEqual(['1', false])

    await type(field, '2')
    await fixture.whenStable()

    expect([field.value, component.data().code, component.fields.code().dirty()]).toEqual([
      '142',
      '142',
      true
    ])

    component.data.set({ code: '9' })
    await fixture.whenStable()

    expect(field.value).toBe('9')
  })

  it.runIf(server.browser === 'chromium')(
    'N4 lets a value the control writes during a composition win',
    async () => {
      @Component({
        imports: [InputMaskDirective, ReactiveFormsModule],
        template: `<input #ref="cInputMask" cInputMask="000" [formControl]="control" />`
      })
      class Superseded {
        readonly control = new FormControl('', { nonNullable: true })
        readonly directive = viewChild.required(InputMaskDirective)
      }

      const { component, field } = await mount(Superseded)
      const session = cdp() as unknown as {
        send(method: string, parameters: object): Promise<void>
      }

      await type(field, '1')
      await session.send('Input.imeSetComposition', {
        text: '2',
        selectionStart: 1,
        selectionEnd: 1
      })
      component.control.setValue('777')
      await session.send('Input.insertText', { text: '2' })
      await tick()

      expect([field.value, component.control.value, component.directive().raw()]).toEqual([
        '777',
        '777',
        '777'
      ])

      await userEvent.keyboard('{Backspace}')

      expect([field.value, component.control.value]).toEqual(['77', '77'])
    }
  )

  it.runIf(server.browser === 'chromium')(
    'N2 holds the control until a composition ends on a field without a mask',
    async () => {
      @Component({
        imports: [InputMaskDirective, ReactiveFormsModule],
        template: `<input cInputMask="" [formControl]="control" />`
      })
      class Unmasked {
        readonly control = new FormControl('', { nonNullable: true })
      }

      const { component, field } = await mount(Unmasked)
      const session = cdp() as unknown as {
        send(method: string, parameters: object): Promise<void>
      }

      await type(field, 'a')
      await session.send('Input.imeSetComposition', {
        text: 'b',
        selectionStart: 1,
        selectionEnd: 1
      })

      expect([field.value, component.control.value]).toEqual(['ab', 'a'])

      await session.send('Input.insertText', { text: 'b' })
      await tick()

      expect([field.value, component.control.value]).toEqual(['ab', 'ab'])
    }
  )
})

describe('after the gate', () => {
  const session = () =>
    cdp() as unknown as { send(method: string, parameters: object): Promise<void> }

  it('N1 sets no validity: an incomplete value leaves the control and the field valid and complete() tells', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="SN****" [formControl]="raw" /><input
          [cInputMask]="tax"
          cInputMaskModel="formatted"
          [formControl]="formatted"
        />`
    })
    class Unvalidated {
      readonly directives = viewChildren(InputMaskDirective)
      readonly formatted = new FormControl('', { nonNullable: true })
      readonly raw = new FormControl('', { nonNullable: true })
      readonly tax = TAX
    }

    const { component, fixture } = await mount(Unvalidated)
    const fields = [...(fixture.nativeElement as HTMLElement).querySelectorAll('input')]

    for (const field of fields) {
      await type(field, '12')
    }

    expect([component.raw.valid, component.raw.errors, component.formatted.valid, component.formatted.errors]).toEqual([
      true,
      null,
      true,
      null
    ])
    expect(fields.map(field => [field.validity.valid, field.classList.contains('ng-invalid')])).toEqual([
      [true, false],
      [true, false]
    ])
    expect(component.directives().map(directive => directive.complete())).toEqual([false, false])
  })

  it('N1 describes the field, not a written value the field does not show', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="+48 000 000 000" [formControl]="control" />`
    })
    class Written {
      readonly control = new FormControl('1234567890', { nonNullable: true })
      readonly directive = viewChild.required(InputMaskDirective)
    }

    const { component, field } = await mount(Written)

    expect([field.value, component.directive().complete(), component.directive().raw(), component.control.value]).toEqual([
      '+48 123 456 789',
      true,
      '123456789',
      '1234567890'
    ])
    expect([component.control.valid, component.control.errors]).toEqual([true, null])
  })

  it('N1 follows complete when a new mask leaves the text as it is', async () => {
    const { component, field, fixture } = await mount(Plain)

    component.mask.set('000')
    await fixture.whenStable()

    expect([field.value, component.directive().complete()]).toEqual(['123', true])

    component.mask.set('0000')
    await fixture.whenStable()

    expect([field.value, component.directive().complete()]).toEqual(['123', false])
  })

  it('N2 drops the tokens and the placeholder when the mask becomes a plain string', async () => {
    const { component, field, fixture } = await mount(Plain)

    component.mask.set({ mask: 'X0/00', maskPlaceholder: '_', tokens: { X: /[1-3]/ } })
    await fixture.whenStable()

    expect(field.value).toBe('12/3_')

    component.mask.set('X0/00')
    await fixture.whenStable()

    expect(field.value).toBe('X1/23')
    expect(component.changes).toHaveLength(0)
  })

  it.each([
    ['zoneless', provideZonelessChangeDetection()],
    ['zone', provideZoneChangeDetection()]
  ])('N5 renders the control value above and below the field after a new mask (%s)', async (_, detection) => {
    @Component({
      changeDetection: ChangeDetectionStrategy.OnPush,
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<output>{{ control.value }}</output
        ><input [cInputMask]="mask()" cInputMaskModel="formatted" [formControl]="control" /><b>{{
          control.value
        }}</b>`
    })
    class Around {
      readonly control = new FormControl('', { nonNullable: true })
      readonly mask = signal('00-00')
    }

    const { component, field, fixture } = await mount(Around, [detection])
    const host = fixture.nativeElement as HTMLElement

    await type(field, '1234')
    component.mask.set('000')
    await fixture.whenStable()

    expect([
      field.value,
      component.control.value,
      host.querySelector('output')!.textContent,
      host.querySelector('b')!.textContent
    ]).toEqual(['123', '123', '123', '123'])
  })

  it('N3 writes null as an empty field and a number as its digits', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="***" [formControl]="control" />`
    })
    class Nullable {
      readonly control = new FormControl<number | string | null>('abc')
    }

    const { component, field } = await mount(Nullable)

    component.control.reset()

    expect(field.value).toBe('')

    component.control.setValue(12)

    expect(field.value).toBe('12')
  })

  it('N3 leaves the caret and the history when the control writes its raw value back', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input cInputMask="0400" [formControl]="control" />`
    })
    class Echo {
      readonly control = new FormControl('', { nonNullable: true })
    }

    const { component, field } = await mount(Echo)

    await type(field, '12')
    field.setSelectionRange(1, 1)
    component.control.setValue(component.control.value)

    expect([field.value, component.control.value, field.selectionStart]).toEqual(['142', '12', 1])

    await userEvent.keyboard('{Control>}z{/Control}')

    expect(field.value).toBe('1')
  })

  it('N4 calls the control before the output, in the task of the event, and reports the state of a rejected edit', async () => {
    @Component({
      imports: [InputMaskDirective, ReactiveFormsModule],
      template: `<input
        cInputMask="00-00"
        [formControl]="control"
        (cInputMaskReject)="order.push('reject ' + $event.text + ' ' + $event.state.formatted + ' ' + zone())"
        (cInputMaskValueChange)="order.push('output ' + $event.formatted + ' ' + zone())"
      />`
    })
    class Ordered {
      readonly control = new FormControl('', { nonNullable: true })
      readonly order: string[] = []
      readonly zone = () => NgZone.isInAngularZone()
    }

    const { component, field } = await mount(Ordered, [provideZoneChangeDetection()])

    component.control.valueChanges.subscribe(value => component.order.push(`control ${value}`))
    field.addEventListener('input', () => component.order.push(`event ${component.control.value}`))
    await type(field, '1x')
    component.control.setValue('34')
    component.control.reset()

    expect(component.order).toEqual([
      'control 1',
      'output 1 true',
      'event 1',
      'reject x 1 true',
      'event 1',
      'control 34',
      'control '
    ])
  })

  it('N3 reads a written value as raw or as text by cInputMaskModel', async () => {
    const { component, field } = await mount(Reactive)

    component.model.set('raw')
    await tick()
    component.control.setValue('+48 123 456 789')

    expect(field.value).toBe('+48 481 234 567')

    component.model.set('formatted')
    await tick()
    component.control.setValue('+48 123 456 789')

    expect(field.value).toBe('+48 123 456 789')

    component.control.setValue('55')

    expect(field.value).toBe('+48 55')

    component.mask.set('0400')
    await tick()
    component.control.setValue('142')

    expect(field.value).toBe('1442')
  })

  it('N5 does not send the value of a new mask after the control wrote or the directive is gone', async () => {
    const { component, field, fixture } = await mount(Reactive)
    const seen: string[] = []

    component.control.setValue('123456')
    component.control.valueChanges.subscribe(value => seen.push(value))
    component.mask.set('000')
    fixture.detectChanges()
    component.control.setValue('99999', { emitEvent: false })
    await tick()

    expect([field.value, component.control.value, seen]).toEqual(['999', '99999', []])

    component.mask.set('00')
    fixture.detectChanges()
    fixture.destroy()
    await tick()

    expect(seen).toEqual([])
  })

  it('N2 has empty signals while there is no mask', async () => {
    const { component, field, fixture } = await mount(Plain)

    component.mask.set(null)
    await fixture.whenStable()
    await type(field, 'x')

    expect([field.value, component.directive().formatted(), component.directive().raw()]).toEqual([
      '+48 123x',
      '',
      ''
    ])
  })

  it('N11 lets Angular put a maxLength rule of the schema on the field, where it counts the text', async () => {
    @Component({
      imports: [InputMaskDirective, FormField],
      template: `<input cInputMask="+48 000 000 000" [formField]="fields.code" />`
    })
    class Limited {
      readonly data = signal({ code: '' })
      readonly fields = form(this.data, path => {
        maxLength(path.code, 9)
      })
    }

    const { component, field, fixture } = await mount(Limited)

    await type(field, '123456789')
    await fixture.whenStable()

    expect([field.value, field.maxLength, component.data().code]).toEqual([
      '+48 123 4',
      9,
      '1234'
    ])
  })

  it.runIf(server.browser === 'chromium')(
    'N4 shows the last value the control writes during a composition',
    async () => {
      const { component, field } = await mount(Reactive)

      component.mask.set('000')
      await tick()
      await type(field, '1')
      await session().send('Input.imeSetComposition', {
        text: '2',
        selectionStart: 1,
        selectionEnd: 1
      })
      component.control.setValue('777')
      component.control.setValue('1')
      await session().send('Input.insertText', { text: '2' })
      await tick()

      expect([field.value, component.control.value]).toEqual(['1', '1'])
    }
  )

  it.runIf(server.browser === 'chromium')(
    'N5 sends the value of a mask changed during a composition after it ends',
    async () => {
      const { component, field } = await mount(Reactive)

      component.mask.set('00-00')
      component.model.set('formatted')
      await tick()
      await type(field, '123')
      await session().send('Input.imeSetComposition', {
        text: '4',
        selectionStart: 1,
        selectionEnd: 1
      })
      component.mask.set('000')
      await tick()
      await session().send('Input.insertText', { text: '4' })
      await tick()

      expect([field.value, component.control.value]).toEqual(['123', '123'])
    }
  )

  it('N5 leaves the control alone when a new mask does not change its value', async () => {
    const { component, field } = await mount(Reactive)

    component.mask.set('000')
    await tick()
    component.control.setValue('123')
    component.mask.set('0000')
    await tick()

    expect([field.value, component.control.value, component.control.dirty]).toEqual([
      '123',
      '123',
      false
    ])
  })

  it.runIf(server.browser === 'chromium')(
    'N5 sends the value of a mask changed during a composition also when it is the value from before',
    async () => {
      const { component, field } = await mount(Reactive)

      component.mask.set('0000')
      await tick()
      await type(field, '123')
      await session().send('Input.imeSetComposition', {
        text: '4',
        selectionStart: 1,
        selectionEnd: 1
      })
      component.mask.set('000')
      await tick()
      await session().send('Input.insertText', { text: '4' })
      await tick()

      expect([field.value, component.control.value]).toEqual(['123', '123'])
    }
  )

  it.runIf(server.browser === 'chromium')(
    'N5 lets a value the control writes during a composition win over a mask changed in it',
    async () => {
      const { component, field } = await mount(Reactive)

      component.mask.set('0000')
      await tick()
      component.control.setValue('123')
      field.focus()
      field.setSelectionRange(3, 3)
      await session().send('Input.imeSetComposition', {
        text: '4',
        selectionStart: 1,
        selectionEnd: 1
      })
      component.mask.set('00')
      await tick()
      component.control.setValue('987')
      await session().send('Input.insertText', { text: '4' })
      await tick()

      expect([field.value, component.control.value, component.control.dirty]).toEqual([
        '98',
        '987',
        false
      ])
    }
  )

  it.runIf(server.browser === 'chromium')(
    'N2 sends each change of a composition on a field without a mask when Angular does not buffer',
    async () => {
      @Component({
        imports: [InputMaskDirective, ReactiveFormsModule],
        template: `<input cInputMask="" [formControl]="control" />`
      })
      class Unbuffered {
        readonly control = new FormControl('', { nonNullable: true })
      }

      const { component, field } = await mount(Unbuffered, [
        { provide: COMPOSITION_BUFFER_MODE, useValue: false }
      ])

      await type(field, 'a')
      await session().send('Input.imeSetComposition', {
        text: 'b',
        selectionStart: 1,
        selectionEnd: 1
      })

      expect([field.value, component.control.value]).toEqual(['ab', 'ab'])

      await session().send('Input.insertText', { text: 'b' })
    }
  )
})
