import { readFileSync } from 'node:fs'
import process from 'node:process'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { buildSync } from 'esbuild'

const BUDGETS = {
  'format + unformat': [
    "import { format, unformat } from './src/index.ts'; export { format, unformat }",
    3000
  ],
  createMask: ["import { createMask } from './src/index.ts'; export { createMask }", 6000],
  dateMask: ["import { dateMask } from './src/index.ts'; export { dateMask }", 3500],
  listMask: ["import { listMask } from './src/index.ts'; export { listMask }", 3500],
  numberMask: ["import { numberMask } from './src/index.ts'; export { numberMask }", 5000],
  regexpMask: ["import { regexpMask } from './src/index.ts'; export { regexpMask }", 2000]
}
const KIND_MODULES = {
  dateMask: 'src/date.ts',
  listMask: 'src/list.ts',
  numberMask: 'src/number.ts',
  regexpMask: 'src/regexp.ts'
}
const WITHOUT_KINDS = new Set(['format + unformat', 'createMask'])
const FILES = {
  'dist/coreui-input-mask.min.js': 7500,
  'dist/coreui-input-mask.esm.min.js': 7500,
  'dist/coreui-input-mask-date.min.js': 3500,
  'dist/coreui-input-mask-date.esm.min.js': 3500,
  'dist/coreui-input-mask-number.min.js': 5000,
  'dist/coreui-input-mask-number.esm.min.js': 5000
}

let failed = false

for (const [name, [contents, budget]] of Object.entries(BUDGETS)) {
  const { outputFiles, metafile } = buildSync({
    stdin: { contents, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    minify: true,
    metafile: true,
    write: false,
    format: 'esm',
    target: 'es2022'
  })
  const [{ contents: bytes }] = outputFiles
  const gzip = gzipSync(bytes, { level: 9 }).length
  const [output] = Object.values(metafile.outputs)
  const kinds = WITHOUT_KINDS.has(name) ?
    Object.entries(KIND_MODULES)
      .filter(([, module]) => (output.inputs[module]?.bytesInOutput ?? 0) > 0)
      .map(([kind]) => kind) :
    []

  failed ||= gzip > budget || kinds.length > 0
  console.log(
    `${name}: ${bytes.length} B min, ${gzip} B gzip, ${brotliCompressSync(bytes).length} B brotli (budget ${budget} B gzip)${
      kinds.length > 0 ? `, carries the code of ${kinds.join(' and ')}` : ''}`
  )
}

for (const [file, budget] of Object.entries(FILES)) {
  const bytes = readFileSync(file)
  const gzip = gzipSync(bytes, { level: 9 }).length

  failed ||= gzip > budget
  console.log(`${file}: ${bytes.length} B, ${gzip} B gzip (budget ${budget} B gzip)`)
}

process.exitCode = failed ? 1 : 0
