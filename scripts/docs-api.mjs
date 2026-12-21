import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('..', import.meta.url))

const CORE = 'packages/input-mask/src/index.ts'
const REACT = 'packages/react-input-mask/src/index.ts'
const VUE = 'packages/vue-input-mask/src/index.ts'
const ANGULAR = 'packages/angular-input-mask/src/index.ts'

const FUNCTIONS = ['format', 'unformat', 'compileMask', 'listMask', 'numberMask', 'regexpMask', 'createState', 'createStateFromRaw', 'applyEdit']
const DECLARATIVE = ['initInputMasks', 'getInputMask']
const SITES = ['docs', 'docs-react', 'docs-vue', 'docs-angular']
const NUMBERS = SITES.flatMap(site => [
  {
    site, name: 'NumberMaskOptions', file: CORE, type: 'NumberMaskOptions'
  },
  {
    site, name: 'NumberMask', file: CORE, type: 'NumberMask', pick: ['pad']
  }
])

export const TARGETS = [
  {
    site: 'docs', name: 'InputMaskOptions', file: CORE, type: 'InputMaskOptions'
  },
  {
    site: 'docs', name: 'InputMask', file: CORE, type: 'InputMask'
  },
  {
    site: 'docs', name: 'Functions', file: CORE, functions: FUNCTIONS
  },
  {
    site: 'docs', name: 'DeclarativeFunctions', file: CORE, functions: DECLARATIVE
  },
  {
    site: 'docs-react', name: 'UseInputMaskOptions', file: REACT, type: 'UseInputMaskOptions'
  },
  {
    site: 'docs-react', name: 'UseInputMaskResult', file: REACT, type: 'UseInputMaskResult'
  },
  {
    site: 'docs-react', name: 'Functions', file: CORE, functions: FUNCTIONS
  },
  {
    site: 'docs-vue', name: 'VueInputMaskOptions', file: VUE, type: 'VueInputMaskOptions'
  },
  {
    site: 'docs-vue', name: 'Functions', file: CORE, functions: FUNCTIONS
  },
  {
    site: 'docs-angular', name: 'InputMaskSignals', file: ANGULAR, type: 'InputMaskDirective', pick: ['complete', 'formatted', 'raw']
  },
  {
    site: 'docs-angular', name: 'InputMaskValidator', file: ANGULAR, functions: ['inputMaskValidator']
  },
  {
    site: 'docs-angular', name: 'Functions', file: CORE, functions: FUNCTIONS
  },
  ...NUMBERS
]

const COMPILER = {
  allowImportingTsExtensions: true,
  jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  noEmit: true,
  paths: { '@coreui/input-mask': [`${root}${CORE}`] },
  skipLibCheck: true,
  strict: true,
  target: ts.ScriptTarget.ES2022
}

const FORMAT = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType

const print = (checker, type) => checker.typeToString(type, undefined, FORMAT)

const callable = (checker, text, signature) =>
  signature && text.includes('=>') && print(checker, signature.getReturnType()).includes('|') ? `(${text})` : text

const describe = (symbol, checker) => ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim()

const tag = (symbol, name) => {
  const found = symbol.getJsDocTags().find(item => item.name === name)

  return found?.text ? ts.displayPartsToString(found.text).trim() : null
}

const row = (name, type, symbol, checker) => ({
  name,
  type,
  default: tag(symbol, 'default'),
  description: describe(symbol, checker),
  since: tag(symbol, 'since'),
  deprecated: tag(symbol, 'deprecated')
})

const exported = (checker, source, name) => {
  const module = checker.getSymbolAtLocation(source)
  const symbol = checker.getExportsOfModule(module).find(item => item.name === name)

  if (!symbol) {
    throw new Error(`${name} is not exported`)
  }

  return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
}

const members = (checker, symbol, pick) => {
  const type = checker.getDeclaredTypeOfSymbol(symbol)
  const properties = checker.getPropertiesOfType(type).filter(property => !pick || pick.includes(property.name))

  return properties.map(property => {
    const declaration = property.valueDeclaration ?? property.declarations?.[0]
    const declared = checker.getTypeOfSymbolAtLocation(property, declaration)
    const shown = property.flags & ts.SymbolFlags.Optional ? checker.getNonNullableType(declared) : declared

    const [signature] = shown.getCallSignatures()

    return row(property.name, callable(checker, print(checker, shown), signature), property, checker)
  })
}

const parameter = (checker, symbol) => {
  const declaration = symbol.valueDeclaration
  const optional = Boolean(declaration.questionToken || declaration.initializer)
  const type = checker.getTypeOfSymbolAtLocation(symbol, declaration)

  return `${symbol.name}${optional ? '?' : ''}: ${print(checker, optional ? checker.getNonNullableType(type) : type)}`
}

const arrow = (checker, signature) =>
  `(${signature.getParameters().map(item => parameter(checker, item)).join(', ')}) => ${print(checker, signature.getReturnType())}`

const functions = (checker, source, names) =>
  names.map(name => {
    const symbol = exported(checker, source, name)
    const declaration = symbol.valueDeclaration ?? symbol.declarations[0]
    const signatures = checker.getTypeOfSymbolAtLocation(symbol, declaration).getCallSignatures()

    if (signatures.length === 0) {
      throw new Error(`${name} is not a function`)
    }

    const type = signatures.length === 1 ?
      callable(checker, arrow(checker, signatures[0]), signatures[0]) :
      signatures.map(signature => `(${arrow(checker, signature)})`).join(' & ')

    return row(name, type, symbol, checker)
  })

/**
 * Reads the API tables of the docs sites from the sources.
 * @param {typeof TARGETS} targets The tables to read.
 * @returns {Array<{ path: string, data: object }>} One table per target, with the file it belongs in.
 */
export function generate(targets = TARGETS) {
  const files = [...new Set(targets.map(target => `${root}${target.file}`))]
  const program = ts.createProgram(files, COMPILER)
  const checker = program.getTypeChecker()

  return targets.map(target => {
    const source = program.getSourceFile(`${root}${target.file}`)
    const props = target.functions ?
      functions(checker, source, target.functions) :
      members(checker, exported(checker, source, target.type), target.pick).toSorted((a, b) => a.name.localeCompare(b.name))
    const data = { name: target.name, props }

    return { path: `packages/${target.site}/src/api/${target.name}.api.json`, data }
  })
}

/**
 * Prints a table as it is stored.
 * @param {object} data The table.
 * @returns {string} The JSON text of the file.
 */
export const serialize = data => `${JSON.stringify(data, null, 2)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const { path: target, data } of generate()) {
    const file = `${root}${target}`
    const text = serialize(data)
    let current = ''

    try {
      current = readFileSync(file, 'utf8')
    } catch {}

    if (current !== text) {
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, text)
      console.log(`wrote ${target}`)
    }
  }
}
