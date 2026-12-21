import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { generate, serialize, TARGETS } from './docs-api.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const tables = generate()

test('every stored table matches the sources', () => {
  for (const { path, data } of tables) {
    assert.equal(readFileSync(`${root}${path}`, 'utf8'), serialize(data), `${path} is out of date: npm run docs:api`)
  }
})

test('every row has a description', () => {
  for (const { data } of tables) {
    for (const prop of data.props) {
      assert.notEqual(prop.description, '', `${data.name}.${prop.name} has no JSDoc`)
    }
  }
})

test('every input and output of the Angular directive has a description', () => {
  const directive = JSON.parse(readFileSync(`${root}packages/docs-angular/src/api/InputMaskDirective.api.json`, 'utf8'))

  assert.deepEqual(directive.props.map(prop => prop.name), ['cInputMask', 'cInputMaskModel'])
  assert.deepEqual(directive.events.map(event => event.name), ['cInputMaskReject', 'cInputMaskValueChange'])

  for (const member of [...directive.props, ...directive.events]) {
    assert.notEqual(member.description, '', `${member.name} has no JSDoc`)
  }
})

test('an option inherited from the core keeps its description in the adapters, onValueChange has its own', () => {
  const core = tables.find(({ path }) => path === 'packages/docs/src/api/InputMaskOptions.api.json').data.props
  const react = tables.find(({ path }) => path.endsWith('UseInputMaskOptions.api.json')).data.props
  const vue = tables.find(({ path }) => path.endsWith('VueInputMaskOptions.api.json')).data.props

  for (const option of core) {
    if (option.name !== 'onValueChange') {
      assert.deepEqual(react.find(prop => prop.name === option.name), option)
      assert.deepEqual(vue.find(prop => prop.name === option.name), option)
    }
  }

  const onValueChange = core.find(prop => prop.name === 'onValueChange')

  for (const adapter of [react, vue]) {
    const restated = adapter.find(prop => prop.name === 'onValueChange')

    assert.equal(restated.type, onValueChange.type)
    assert.match(restated.description, /user edit, undo or redo/)
    assert.match(restated.description, /default value, a new mask/)
  }
})

test('an optional member is shown without undefined', () => {
  const options = tables.find(({ path }) => path === 'packages/docs/src/api/InputMaskOptions.api.json').data.props

  assert.equal(options.find(prop => prop.name === 'maskPlaceholder').type, 'string')
  assert.equal(options.find(prop => prop.name === 'onReject').type, '(text: string, state: MaskState) => void')
})

test('a function returning a union is wrapped, so the table does not split it', () => {
  const declarative = tables.find(({ path }) => path.endsWith('DeclarativeFunctions.api.json')).data.props
  const react = tables.find(({ path }) => path.endsWith('UseInputMaskOptions.api.json')).data.props

  assert.equal(declarative.find(prop => prop.name === 'getInputMask').type, '((element: HTMLInputElement) => InputMask | undefined)')
  assert.equal(declarative.find(prop => prop.name === 'initInputMasks').type, '(root?: Document | DocumentFragment | Element) => InputMask[]')
  assert.equal(react.find(prop => prop.name === 'resolveElement').type, '((node: unknown) => HTMLInputElement | null)')
})

test('a function with several signatures shows their intersection, each signature wrapped', () => {
  for (const site of ['docs', 'docs-react', 'docs-vue', 'docs-angular']) {
    const functions = tables.find(({ path }) => path === `packages/${site}/src/api/Functions.api.json`).data.props

    assert.equal(
      functions.find(prop => prop.name === 'compileMask').type,
      '((pattern: string, options?: MaskOptions) => Mask) & ((pattern: string | MaskKind, options?: MaskOptions) => MaskKind | Mask)'
    )
  }
})

test('a name in a functions table that is not a function stops the generator', () => {
  const functions = TARGETS.find(target => target.name === 'Functions')

  assert.throws(() => generate([{ ...functions, functions: ['MaskKind'] }]), /MaskKind is not a function/)
})

test('a named type is not wrapped, also when it is a function returning a union', () => {
  const result = tables.find(({ path }) => path.endsWith('UseInputMaskResult.api.json')).data.props

  assert.equal(result.find(prop => prop.name === 'ref').type, 'RefCallback<unknown>')
})
