import '@angular/compiler'
import { expect, it } from 'vitest'
import * as entry from '../../src/index.ts'

it('N1 exports the directive alone, with no validator', () => {
  expect(Object.keys(entry)).toEqual(['InputMaskDirective'])
})
