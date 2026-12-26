import {
 afterEach, describe, expect, it, vi
} from 'vitest'
import { userEvent } from 'vitest/browser'
import { createMask, getInputMask, initInputMasks } from '../../src/index.ts'

const html = (markup: string) => {
  const host = document.createElement('div')

  host.innerHTML = markup
  document.body.append(host)

  return host
}

const values = (root: ParentNode) => [...root.querySelectorAll('input')].map(input => input.value)

const frame = async (markup: string) => {
  const element = document.createElement('iframe')
  const loaded = new Promise(resolve => {
    element.addEventListener('load', resolve, { once: true })
  })

  element.srcdoc = markup
  document.body.append(element)
  await loaded

  return element.contentWindow as Window & { CoreUIInputMask?: Record<string, unknown> }
}

afterEach(() => {
  for (const input of document.querySelectorAll('input')) {
    getInputMask(input)?.destroy()
  }

  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('initInputMasks', () => {
  it('I1 masks every input that carries the attribute and returns the instances in document order', () => {
    const host = html(`
      <input data-coreui-input-mask="+48 000 000 000" value="123">
      <input value="123">
      <input data-coreui-input-mask="" value="123">
      <input data-coreui-input-mask="00/00" data-coreui-input-mask-placeholder="_" value="456">
      <input data-coreui-input-mask="00" data-coreui-input-mask-tokens="0:[a-z]" value="ab7">
    `)
    const report = vi.spyOn(console, 'error')
    const instances = initInputMasks()

    expect(report).not.toHaveBeenCalled()
    expect(values(host)).toEqual(['+48 123', '123', '123', '45/6_', '7'])
    expect(instances.map(({ raw }) => raw)).toEqual(['123', '456', '7'])
    expect(instances[0]).toBe(getInputMask(host.querySelector('input')!))
  })

  it('I1 reads the attributes as they are written', () => {
    const host = html(
      String.raw`<input data-coreui-input-mask=" \0 00 " data-coreui-input-mask-placeholder=" " value="1">`
    )

    initInputMasks(host)

    expect(values(host)).toEqual([' 0 1  '])
  })

  it('I2 takes an element, the input itself, a fragment, a shadow root and a tree outside the document', () => {
    const host = html('<input data-coreui-input-mask="00-00" value="1234"><p></p>')
    const [input] = host.querySelectorAll('input')
    const shadow = host.querySelector('p')!.attachShadow({ mode: 'open' })
    const fragment = document.createDocumentFragment()
    const outside = document.createElement('div')

    shadow.innerHTML = '<input data-coreui-input-mask="00-00" value="1234">'
    outside.innerHTML = '<input data-coreui-input-mask="00-00" value="1234">'
    fragment.append(Object.assign(document.createElement('input'), { value: '1234' }))
    fragment.querySelector('input')!.dataset.coreuiInputMask = '00-00'

    expect(initInputMasks(input)).toHaveLength(1)
    expect(initInputMasks(document)).toHaveLength(1)
    expect(shadow.querySelector('input')!.value).toBe('1234')
    expect(initInputMasks(shadow)).toHaveLength(1)
    expect(initInputMasks(fragment)).toHaveLength(1)
    expect(initInputMasks(outside)).toHaveLength(1)
    expect([...values(shadow), ...values(fragment), ...values(outside), input!.value]).toEqual([
      '12-34',
      '12-34',
      '12-34',
      '12-34'
    ])
  })

  it('I3 follows a changed pattern and a removed placeholder on the next call and keeps the instance', async () => {
    const host = html(
      '<input data-coreui-input-mask="00/00" data-coreui-input-mask-placeholder="_">'
    )
    const input = host.querySelector('input')!
    const [instance] = initInputMasks(host)

    input.focus()
    await userEvent.keyboard('123')

    expect(input.value).toBe('12/3_')

    expect(initInputMasks(host)[0]).toBe(instance)

    await userEvent.keyboard('{Control>}z{/Control}')

    expect(input.value).toBe('12/__')

    input.dataset.coreuiInputMaskPlaceholder = '#'

    expect(initInputMasks(host)[0]).toBe(instance)
    expect(input.value).toBe('12/##')

    await userEvent.keyboard('{Control>}z{/Control}')

    expect(input.value).toBe('12/##')

    delete input.dataset.coreuiInputMaskPlaceholder
    initInputMasks(host)
    await userEvent.keyboard('3')

    expect(input.value).toBe('12/3')

    input.dataset.coreuiInputMask = '000'
    initInputMasks(host)

    expect([input.value, instance!.raw]).toEqual(['123', '123'])
  })

  it('I3 keeps the mask of a field whose attribute was removed until it is destroyed', async () => {
    const host = html('<input data-coreui-input-mask="00-00">')
    const input = host.querySelector('input')!

    initInputMasks(host)
    input.dataset.coreuiInputMask = ''

    expect(initInputMasks(host)).toEqual([])

    delete input.dataset.coreuiInputMask

    expect(initInputMasks(host)).toEqual([])

    input.focus()
    await userEvent.keyboard('123x')

    expect(input.value).toBe('12-3')

    getInputMask(input)!.destroy()
    await userEvent.keyboard('x')

    expect([input.value, getInputMask(input)]).toEqual(['12-3x', undefined])
  })

  it('I4 reports a field it cannot mask and goes on with the others', () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    const host = html(`
      <input type="email" data-coreui-input-mask="000" value="1">
      <input data-coreui-input-mask="xyz" value="1">
      <input data-coreui-input-mask="00" data-coreui-input-mask-placeholder="0" value="1">
      <input data-coreui-input-mask="0-0" value="12">
    `)
    const inputs = [...host.querySelectorAll('input')]

    expect(initInputMasks(host)).toHaveLength(1)
    expect(values(host)).toEqual(['1', '1', '1', '1-2'])
    expect(report.mock.calls.map(([error, element]) => [error instanceof TypeError, element])).toEqual([
      [true, inputs[0]],
      [true, inputs[1]],
      [true, inputs[2]]
    ])
  })

  it('I4 keeps the mask of a field whose new pattern is refused', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    const host = html('<input data-coreui-input-mask="00-00">')
    const input = host.querySelector('input')!
    const [instance] = initInputMasks(host)

    input.dataset.coreuiInputMask = 'xyz'

    expect(initInputMasks(host)).toEqual([instance])
    expect(report).toHaveBeenCalledTimes(1)

    input.focus()
    await userEvent.keyboard('123')

    expect(input.value).toBe('12-3')
  })

  it('I5 leaves a field alone when the page created its mask', () => {
    const host = html('<input data-coreui-input-mask="000" value="1234">')
    const input = host.querySelector('input')!
    const own = createMask(input, '00-00')

    expect(initInputMasks(host)).toEqual([])
    expect([input.value, getInputMask(input)]).toEqual(['12-34', own])
  })

  it('I5 applies the attributes again to a field the page masked after the scan', () => {
    const host = html('<input data-coreui-input-mask="00-00" value="1234">')
    const input = host.querySelector('input')!
    const [instance] = initInputMasks(host)

    expect(createMask(input, '0000')).toBe(instance)
    expect(input.value).toBe('1234')
    expect(initInputMasks(host)).toEqual([instance])
    expect(input.value).toBe('12-34')
  })
})

describe('automatic start', () => {
  it('I6 masks the fields of a document that is already loaded when the auto entry is imported', async () => {
    const host = html('<input data-coreui-input-mask="00-00" value="1234">')

    await import('../../src/auto.ts')

    expect(values(host)).toEqual(['12-34'])
  })

  it('I7 starts from a script tag in the head, exposes the global and survives a second copy', async () => {
    const page = await frame(`<!doctype html>
      <script src="/dist/coreui-input-mask.min.js"></script>
      <script src="/dist/coreui-input-mask.min.js?second"></script>
      <input data-coreui-input-mask="0400" value="12">
      <script>
        window.early = typeof CoreUIInputMask.getInputMask(document.querySelector('input'))
      </script>`)
    const input = page.document.querySelector('input')!
    const api = page.CoreUIInputMask!

    expect((page as unknown as { early: unknown }).early).toBe('undefined')

    expect(input.value).toBe('142')
    expect(Object.keys(api).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'applyEdit',
      'compileMask',
      'createMask',
      'createState',
      'createStateFromRaw',
      'format',
      'getInputMask',
      'initInputMasks',
      'listMask',
      'regexpMask',
      'unformat'
    ])
    expect((api.getInputMask as typeof getInputMask)(input)!.raw).toBe('12')

    input.dataset.coreuiInputMask = '000'

    expect((api.initInputMasks as typeof initInputMasks)(page.document)).toHaveLength(1)
    expect(input.value).toBe('12')
  })

  it.each([
    ['number', 'numberMask', { locale: 'pl-PL', currency: 'PLN' }, '12345,5', '12\u{A0}345,5\u{A0}zł'],
    ['date', 'dateMask', { format: 'dd/MM/yyyy' }, '2026-12-31', '31/12/2026']
  ])('I7 loads the %s kind from its own file, which works with the main file in either order', async (file, factory, options, text, shown) => {
    const name = `CoreUIInputMask${file[0]!.toUpperCase()}${file.slice(1)}`

    for (const files of [['', `-${file}`], [`-${file}`, '']]) {
      const page = await frame(`<!doctype html>${files.map(part => `<script src="/dist/coreui-input-mask${part}.min.js"></script>`).join('')}
        <input>
        <script>
          CoreUIInputMask.createMask(document.querySelector('input'), {
            mask: ${name}.${factory}(${JSON.stringify(options)})
          }).setValue('${text}')
        </script>`)

      expect(page.document.querySelector('input')!.value, files.join(' ')).toBe(shown)
      expect(Object.keys((page as unknown as Record<string, Record<string, unknown>>)[name]!)).toEqual([factory])
      expect(Object.keys(page.CoreUIInputMask!)).not.toContain(factory)
    }
  })

  it('I7 loads numberMask and dateMask from their own modules next to the main module', async () => {
    const page = await frame(`<!doctype html><input><input>
      <script type="module">
        import { createMask } from '/dist/coreui-input-mask.esm.min.js'
        import { dateMask } from '/dist/coreui-input-mask-date.esm.min.js'
        import { numberMask } from '/dist/coreui-input-mask-number.esm.min.js'

        const [amount, start] = document.querySelectorAll('input')

        createMask(amount, { mask: numberMask() }).setValue('1234.5')
        createMask(start, { mask: dateMask({ format: 'HH:mm' }) }).setValue('9:30')
        window.done = true
      </script>`)

    await expect.poll(() => (page as unknown as { done?: boolean }).done).toBe(true)
    expect([...page.document.querySelectorAll('input')].map(input => input.value)).toEqual(['1,234.5', '09:30'])
  })

  it('I7 starts from a deferred script, an async script and a module script', async () => {
    for (const script of [
      '<script defer src="/dist/coreui-input-mask.min.js"></script>',
      '<script async src="/dist/coreui-input-mask.min.js"></script>',
      '<script type="module" src="/dist/coreui-input-mask.esm.min.js"></script>'
    ]) {
      const page = await frame(
        `<!doctype html>${script}<input data-coreui-input-mask="00-00" value="1234">`
      )

      expect(page.document.querySelector('input')!.value).toBe('12-34')
    }
  })
})
