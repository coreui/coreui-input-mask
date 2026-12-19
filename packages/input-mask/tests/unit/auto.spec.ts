import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { initInputMasks } from '../../src/index.ts'

describe('without a document', () => {
  it('I6 the auto entry and initInputMasks do nothing', async () => {
    expect(typeof document).toBe('undefined')
    await expect(import('../../src/auto.ts')).resolves.toBeDefined()
    expect(initInputMasks()).toEqual([])
  })
})

describe('package manifest', () => {
  it('I7 names the classic file for the CDNs, exports the auto entry and marks the files that scan', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
    ) as Record<string, unknown>

    expect([manifest.unpkg, manifest.jsdelivr]).toEqual([
      './dist/coreui-input-mask.min.js',
      './dist/coreui-input-mask.min.js'
    ])
    expect(manifest.exports).toMatchObject({
      './auto': { types: './dist/auto.d.ts', default: './dist/auto.js' }
    })
    expect(manifest.sideEffects).toEqual(
      expect.arrayContaining([
        './dist/auto.js',
        './dist/coreui-input-mask.esm.min.js',
        './dist/coreui-input-mask.min.js'
      ])
    )
  })
})
