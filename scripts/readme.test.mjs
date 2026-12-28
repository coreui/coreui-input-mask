import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { version } = JSON.parse(read('packages/input-mask/package.json'))

for (const path of ['README.md', 'packages/input-mask/README.md']) {
  test(`${path} loads the current version from the CDN`, () => {
    const versions = [...read(path).matchAll(/npm\/@coreui\/input-mask@([^/]*)\//g)].map(
      match => match[1]
    )

    assert.ok(versions.length > 0)
    assert.deepEqual([...new Set(versions)], [version])
  })
}
