import { createApiConfig } from '@coreui/astro-docs-api-generator/config'

export default createApiConfig({
  framework: 'angular',
  configUrl: import.meta.url,
  importPackage: '@coreui/angular-input-mask',
  roots: ['../angular-input-mask/src'],
  tsconfig: '../angular-input-mask/tsconfig.lib.json'
})
