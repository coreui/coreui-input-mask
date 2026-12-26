import { version } from '../../input-mask/package.json'

interface ExampleData {
  code: string
  componentName?: string
  js?: string | null
}

const MASK = `@coreui/input-mask@${version}`
const CORE = '@coreui/coreui'

const cdn = (pkg: string, path: string) => `https://cdn.jsdelivr.net/npm/${pkg}/${path}`

export function buildProject(data: ExampleData) {
  const { code, componentName = 'Input Mask', js } = data
  const scripts = [`<script src="${cdn(MASK, 'dist/coreui-input-mask.min.js')}"></script>`]

  for (const [name, file] of [['CoreUIInputMaskDate', 'date'], ['CoreUIInputMaskNumber', 'number']]) {
    if (js?.includes(name)) {
      scripts.push(`<script src="${cdn(MASK, `dist/coreui-input-mask-${file}.min.js`)}"></script>`)
    }
  }

  if (js) {
    scripts.push('<script src="index.js"></script>')
  }

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link href="${cdn(CORE, 'dist/css/coreui.min.css')}" rel="stylesheet" />
    <title>CoreUI ${componentName} Example</title>
  </head>
  <body class="p-3">
${code}
    ${scripts.join('\n    ')}
  </body>
</html>
`

  return {
    title: `${componentName} Example`,
    description: `CoreUI — ${componentName} example`,
    template: 'html',
    files: {
      'index.html': indexHtml,
      ...(js && { 'index.js': js })
    },
    dependencies: {},
    openFile: 'index.html'
  }
}

export const TARGETS = ['stackblitz', 'codesandbox'] as const
