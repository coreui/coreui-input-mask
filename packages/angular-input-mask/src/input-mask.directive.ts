import {
  ChangeDetectorRef,
  Directive,
  type DoCheck,
  ElementRef,
  NgZone,
  type OnDestroy,
  PLATFORM_ID,
  Renderer2,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  untracked
} from '@angular/core'
import {
  COMPOSITION_BUFFER_MODE,
  type ControlValueAccessor,
  NG_VALUE_ACCESSOR
} from '@angular/forms'
import {
  type InputMask,
  type MaskKind,
  type MaskOptions,
  type MaskState,
  compileMask,
  createMask,
  createState,
  createStateFromRaw
} from '@coreui/input-mask'

export type InputMaskConfig = MaskOptions & { mask: string | MaskKind }
export type InputMaskModel = 'formatted' | 'raw'
export type InputMaskReject = { text: string; state: MaskState }

type Applied = Partial<InputMaskConfig>

const TYPES = new Set(['text', 'tel', 'search', 'url', 'password'])

export const isBareMask = (value: unknown): value is string | MaskKind =>
  typeof value === 'string' || (typeof value === 'object' && value !== null && 'version' in value)

const applied = (value: InputMaskConfig | MaskKind | string | null | undefined): Applied =>
  isBareMask(value) ?
    { mask: value, tokens: undefined, maskPlaceholder: undefined } :
    { mask: value?.mask, tokens: value?.tokens, maskPlaceholder: value?.maskPlaceholder }

const same = (a: Applied, b: Applied) =>
  a.mask === b.mask && a.tokens === b.tokens && a.maskPlaceholder === b.maskPlaceholder

@Directive({
  selector: 'input[cInputMask]',
  exportAs: 'cInputMask',
  host: {
    '(blur)': 'onTouched()',
    '(compositionend)': 'onCompositionEnd()',
    '(compositionstart)': 'onCompositionStart()',
    '(input)': 'onInput()'
  },
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputMaskDirective),
      multi: true
    }
  ]
})
export class InputMaskDirective implements ControlValueAccessor, DoCheck, OnDestroy {
  /**
   * The pattern, a kind made by `dateMask`, `listMask`, `numberMask` or `regexpMask`, or either with options (`tokens` and `maskPlaceholder` for a pattern only). An empty value removes the mask.
   */
  readonly cInputMask = input<InputMaskConfig | MaskKind | string | null>()
  /**
   * What the form control holds: the raw value, or the text of the field.
   */
  readonly cInputMaskModel = input<InputMaskModel>('raw')

  /**
   * Fires with `{ text, state }` when the mask refuses a whole insertion: a typed character, or a paste of which nothing fits. Not for a fixed character typed where the mask shows it, a partly accepted paste, a written value or during an IME composition.
   */
  readonly cInputMaskReject = output<InputMaskReject>()
  /**
   * Fires after an edit of the user with `{ formatted, raw, complete, selection }`.
   */
  readonly cInputMaskValueChange = output<MaskState>()

  private readonly state = signal<MaskState | undefined>(undefined, {
    equal: (a, b) =>
      a?.formatted === b?.formatted && a?.raw === b?.raw && a?.complete === b?.complete
  })

  /**
   * `true` when the value is finished (every slot filled, or a number within `min` and `max`); `false` while the field has no mask.
   */
  readonly complete = computed(() => this.state()?.complete ?? false)
  /**
   * What the field shows; empty while the field has no mask.
   */
  readonly formatted = computed(() => this.state()?.formatted ?? '')
  /**
   * The value without literals (the characters in the slots, or the decimal string of a number); empty while the field has no mask.
   */
  readonly raw = computed(() => this.state()?.raw ?? '')

  protected onTouched = () => {}

  private readonly browser = inject(PLATFORM_ID) === 'browser'
  private readonly buffered =
    inject(COMPOSITION_BUFFER_MODE, { optional: true }) ??
    !/android \d/i.test(globalThis.navigator?.userAgent ?? '')
  private readonly changeDetector = inject(ChangeDetectorRef)
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement
  private readonly renderer = inject(Renderer2)
  private readonly zone = inject(NgZone)

  private baseline: string | undefined
  private composing = false
  private current: Applied = {}
  private held = false
  private instance: InputMask | undefined
  private mode: InputMaskModel = 'raw'
  private onChange: (value: string) => void = () => {}
  private ready = false
  private text: string | undefined

  constructor() {
    effect(() => {
      const next = applied(this.cInputMask())
      const mode = this.cInputMaskModel()

      untracked(() => this.configure(next, mode))
    })
  }

  ngDoCheck() {
    if (this.instance && !this.composing && !this.held) {
      this.instance.sync()
      this.read()
    }
  }

  ngOnDestroy() {
    this.detach()
  }

  registerOnChange(fn: (value: string) => void) {
    this.onChange = fn
  }

  registerOnTouched(fn: () => void) {
    this.onTouched = fn
  }

  setDisabledState(disabled: boolean) {
    this.renderer.setProperty(this.element, 'disabled', disabled)
  }

  writeValue(value: unknown) {
    this.text = value === null || value === undefined ? '' : String(value)

    this.baseline = undefined

    if (this.ready && (this.held || !this.instance || !this.text || this.text !== this.model())) {
      this.held = Boolean(this.instance) && this.composing
      this.render(this.text)
    }
  }

  protected onCompositionEnd() {
    this.composing = false
    this.onInput()

    if (this.held || this.baseline !== undefined) {
      setTimeout(() => {
        this.settle()
        this.held = false
        this.read()
      })
    }
  }

  protected onCompositionStart() {
    this.composing = true
  }

  protected onInput() {
    if (!this.instance && !(this.buffered && this.composing)) {
      this.onChange(this.element.value)
    }
  }

  private configure(next: Applied, mode: InputMaskModel) {
    if (this.browser && !TYPES.has(this.element.type)) {
      throw new TypeError(
        'cInputMask needs an <input> of type text, tel, search, url or password.'
      )
    }

    const first = !this.ready
    const before = this.model()
    const changed = !same(this.current, next)

    this.ready = true
    this.mode = mode
    this.current = next

    if (this.browser) {
      if (!next.mask) {
        this.detach()
      } else if (!this.instance) {
        this.attach({ ...next, mask: next.mask })
      } else if (changed) {
        this.instance.update({ ...next, mask: next.mask })
      }
    }

    if (this.text !== undefined && (first || !this.browser)) {
      this.render(this.text)
    }

    this.read()

    if (!first && this.baseline === undefined) {
      this.baseline = before
      queueMicrotask(() => this.settle())
    }
  }

  private settle() {
    const before = this.baseline

    if (before === undefined || this.composing) {
      return
    }

    this.baseline = undefined
    this.read()

    if (this.model() !== before) {
      this.zone.run(() => {
        this.onChange(this.model())
        this.changeDetector.markForCheck()
      })
    }
  }

  private attach(options: InputMaskConfig) {
    this.instance = this.zone.runOutsideAngular(() =>
      createMask(this.element, {
        ...options,
        onReject: (text, state) => {
          this.zone.run(() => this.cInputMaskReject.emit({ text, state }))
        },
        onValueChange: state => {
          this.zone.run(() => {
            if (this.held) {
              return
            }

            this.read()
            this.onChange(this.model())

            if (this.baseline !== undefined) {
              this.baseline = this.model()
            }

            this.cInputMaskValueChange.emit(state)
          })
        }
      })
    )
  }

  private detach() {
    this.instance?.destroy()
    this.instance = undefined
    this.state.set(undefined)
  }

  private model() {
    if (!this.instance) {
      return this.element.value
    }

    return this.mode === 'raw' ? this.instance.raw : this.instance.formatted
  }

  private read() {
    if (this.browser) {
      this.state.set(this.instance?.state)
    }
  }

  private render(text: string) {
    if (this.instance) {
      if (this.mode === 'raw') {
        this.instance.setRaw(text)
      } else {
        this.instance.setValue(text)
      }
    } else {
      const projected = this.project(text)

      this.state.set(projected)
      this.renderer.setProperty(this.element, 'value', projected?.formatted ?? text)
    }

    this.read()
  }

  private project(text: string) {
    const { mask, ...options } = this.current

    if (!mask) {
      return
    }

    const compiled = compileMask(mask, options)

    return this.mode === 'raw' ? createStateFromRaw(compiled, text) : createState(compiled, text)
  }
}
