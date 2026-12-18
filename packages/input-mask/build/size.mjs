import { readFileSync } from 'node:fs'
import process from 'node:process'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { buildSync } from 'esbuild'

const BUDGETS = {
  'format + unformat': [
    "import { format, unformat } from './src/index.ts'; export { format, unformat }",
    3000
  ],
  createMask: ["import { createMask } from './src/index.ts'; export { createMask }", 6000]
}
const FILES = { 'dist/coreui-input-mask.min.js': 6000, 'dist/coreui-input-mask.esm.min.js': 6000 }

let failed = false

for (const [name, [contents, budget]] of Object.entries(BUDGETS)) {
  const [{ contents: bytes }] = buildSync({
    stdin: { contents, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    target: 'es2022'
  }).outputFiles
  const gzip = gzipSync(bytes, { level: 9 }).length

  failed ||= gzip > budget
  console.log(
    `${name}: ${bytes.length} B min, ${gzip} B gzip, ${brotliCompressSync(bytes).length} B brotli (budget ${budget} B gzip)`
  )
}

for (const [file, budget] of Object.entries(FILES)) {
  const bytes = readFileSync(file)
  const gzip = gzipSync(bytes, { level: 9 }).length

  failed ||= gzip > budget
  console.log(`${file}: ${bytes.length} B, ${gzip} B gzip (budget ${budget} B gzip)`)
}

process.exitCode = failed ? 1 : 0
