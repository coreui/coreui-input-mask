import process from 'node:process'
import { fileURLToPath } from 'node:url'
import angular from '@analogjs/vite-plugin-angular'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

const browsers = (process.env.INPUT_MASK_BROWSERS ?? 'chromium,firefox,webkit').split(',')
const alias = {
  '@coreui/input-mask': fileURLToPath(new URL('../input-mask/src/index.ts', import.meta.url))
}
const plugins = [
  angular({
    jit: false,
    tsconfig: fileURLToPath(new URL('tsconfig.json', import.meta.url)),
    workspaceRoot: fileURLToPath(new URL('.', import.meta.url))
  })
]

export default defineConfig({
  test: {
    projects: [
      {
        plugins,
        resolve: { alias },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.spec.ts']
        }
      },
      {
        plugins,
        resolve: { alias },
        optimizeDeps: {
          include: [
            '@angular/core',
            '@angular/core/testing',
            '@angular/forms',
            '@angular/forms/signals',
            '@angular/platform-browser',
            '@angular/platform-browser/testing',
            '@coreui/angular',
            'zone.js'
          ]
        },
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.spec.ts'],
          setupFiles: ['tests/browser/setup.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: browsers.map(browser => ({
              browser: browser as 'chromium' | 'firefox' | 'webkit'
            }))
          }
        }
      }
    ]
  }
})
