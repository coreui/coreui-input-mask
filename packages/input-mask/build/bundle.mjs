import { readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const common = {
  entryPoints: ['src/browser.ts'],
  banner: { js: `/*! CoreUI Input Mask v${version} | MIT License | https://coreui.io */` },
  bundle: true,
  minify: true,
  sourcemap: true,
  target: 'es2022'
}

buildSync({
  ...common,
  format: 'iife',
  globalName: 'CoreUIInputMask',
  outfile: 'dist/coreui-input-mask.min.js'
})
buildSync({ ...common, format: 'esm', outfile: 'dist/coreui-input-mask.esm.min.js' })
