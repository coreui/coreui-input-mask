import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

const browsers = (process.env.INPUT_MASK_BROWSERS ?? 'chromium,firefox,webkit').split(',')
const alias = {
  '@coreui/input-mask': fileURLToPath(new URL('../input-mask/src/index.ts', import.meta.url))
}

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.spec.{ts,tsx}']
        }
      },
      {
        resolve: { alias },
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.spec.{ts,tsx}'],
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
