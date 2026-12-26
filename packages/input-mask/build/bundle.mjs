import { readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const common = {
  banner: { js: `/*! CoreUI Input Mask v${version} | MIT License | https://coreui.io */` },
  bundle: true,
  minify: true,
  sourcemap: true,
  target: 'es2022'
}

for (const [entry, globalName, name] of [
  ['src/browser.ts', 'CoreUIInputMask', 'coreui-input-mask'],
  ['src/browser-date.ts', 'CoreUIInputMaskDate', 'coreui-input-mask-date'],
  ['src/browser-number.ts', 'CoreUIInputMaskNumber', 'coreui-input-mask-number']
]) {
  buildSync({
    ...common,
    entryPoints: [entry],
    format: 'iife',
    globalName,
    outfile: `dist/${name}.min.js`
  })
  buildSync({
    ...common,
    entryPoints: [entry],
    format: 'esm',
    outfile: `dist/${name}.esm.min.js`
  })
}
