import process from 'node:process'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

const browsers = (process.env.INPUT_MASK_BROWSERS ?? 'chromium,firefox,webkit').split(',')

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.spec.ts']
        }
      },
      {
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.spec.ts'],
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
