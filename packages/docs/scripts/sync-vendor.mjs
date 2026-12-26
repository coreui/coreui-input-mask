import { copyFileSync, mkdirSync } from 'node:fs'

const from = new URL('../../input-mask/dist/', import.meta.url)
const to = new URL('../public/vendor/', import.meta.url)

mkdirSync(to, { recursive: true })

for (const file of ['coreui-input-mask.min.js', 'coreui-input-mask.min.js.map', 'coreui-input-mask-date.min.js', 'coreui-input-mask-date.min.js.map', 'coreui-input-mask-number.min.js', 'coreui-input-mask-number.min.js.map']) {
  copyFileSync(new URL(file, from), new URL(file, to))
}
