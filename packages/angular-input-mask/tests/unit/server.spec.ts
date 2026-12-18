import '@angular/compiler'
import {
  Component,
  PendingTasks,
  inject,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { bootstrapApplication } from '@angular/platform-browser'
import { provideServerRendering, renderApplication } from '@angular/platform-server'
import { describe, expect, it } from 'vitest'
import { InputMaskDirective } from '../../src/index.ts'

@Component({
  imports: [InputMaskDirective, ReactiveFormsModule],
  selector: 'app-root',
  template: `<input cInputMask="+48 000 000 000" [formControl]="raw" /><input
      cInputMask="+48 000 000 000"
      cInputMaskModel="formatted"
      [formControl]="formatted"
      #ref="cInputMask"
    /><output>{{ ref.raw() }}</output
    ><input id="late" [cInputMask]="late()" [formControl]="later" />`
})
class App {
  readonly formatted = new FormControl('+48 123')
  readonly late = signal<string | null>(null)
  readonly later = new FormControl('1234')
  readonly raw = new FormControl('48123456789')

  constructor() {
    const done = inject(PendingTasks).add()

    setTimeout(() => {
      this.late.set('00-00')
      done()
    })
  }
}

describe('server rendering', () => {
  it('N12 renders on the server without listeners and writes the formatted value', async () => {
    const html = await renderApplication(
      context =>
        bootstrapApplication(
          App,
          { providers: [provideServerRendering(), provideZonelessChangeDetection()] },
          context
        ),
      { document: '<html><body><app-root></app-root></body></html>' }
    )

    expect(typeof document).toBe('undefined')
    expect(html).toContain('value="+48 481 234 567"')
    expect(html).toContain('value="+48 123"')
    expect(html).toContain('<output>123</output>')
    expect(html).toContain('value="12-34"')
  })
})
