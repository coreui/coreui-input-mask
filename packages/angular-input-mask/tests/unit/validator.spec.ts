import '@angular/compiler'
import { FormControl } from '@angular/forms'
import { describe, expect, it } from 'vitest'
import { inputMaskValidator } from '../../src/index.ts'

const PHONE = '+48 000 000 000'
const errors = (value: unknown, ...rest: Parameters<typeof inputMaskValidator>) =>
  inputMaskValidator(...rest)(new FormControl(value))

describe('inputMaskValidator', () => {
  it('N15 passes an empty value and a complete raw value', () => {
    expect(errors('', PHONE)).toBeNull()
    expect(errors(null, PHONE)).toBeNull()
    expect(errors('123456789', PHONE)).toBeNull()
    expect(errors(123_456_789, PHONE)).toBeNull()
  })

  it('N15 reports an incomplete value with the mask and the value', () => {
    expect(errors('12345678', PHONE)).toEqual({
      inputMask: { mask: PHONE, value: '12345678' }
    })
  })

  it('N15 reports a raw value the mask would change: too long, with rejected characters, formatted', () => {
    expect(errors('1234567890', PHONE)).not.toBeNull()
    expect(errors('12345678x9', PHONE)).not.toBeNull()
    expect(errors('+48 123 456 789', PHONE)).not.toBeNull()
    expect(errors('12-34', '00-00')).not.toBeNull()
  })

  it('N15 takes formatted text or bare characters in formatted mode', () => {
    expect(errors('+48 123 456 789', PHONE, 'formatted')).toBeNull()
    expect(errors('123456789', PHONE, 'formatted')).toBeNull()
    expect(errors('+48 123 456', PHONE, 'formatted')).not.toBeNull()
    expect(errors('+48 123 456 789 0', PHONE, 'formatted')).not.toBeNull()
  })

  it('N15 reads the text a field would send before it reads bare characters in formatted mode', () => {
    expect(errors('142', '0400', 'formatted')).not.toBeNull()
    expect(errors('1442', '0400', 'formatted')).toBeNull()
    expect(errors('SN12', 'SN****', 'formatted')).not.toBeNull()
    expect(errors('SNab12', 'SN****', 'formatted')).toBeNull()
    expect(errors('12 kg', '00 kg', 'formatted')).toBeNull()
    expect(errors('12', '00 kg', 'formatted')).toBeNull()
    expect(errors('1', '00 kg', 'formatted')).not.toBeNull()
  })

  it('N15 reads the tokens and the placeholder of an options object', () => {
    const config = { mask: 'AA-00', maskPlaceholder: '_', tokens: { A: /[A-Z]/ } }

    expect(errors('AB12', config)).toBeNull()
    expect(errors('ab12', config)).toEqual({ inputMask: { mask: 'AA-00', value: 'ab12' } })
    expect(errors('AB-12', config, 'formatted')).toBeNull()
    expect(errors('AB-1_', config, 'formatted')).not.toBeNull()
    expect(errors('AB-1', config, 'formatted')).not.toBeNull()
    expect(errors('AB-1', { ...config, maskPlaceholder: undefined }, 'formatted')).not.toBeNull()
    expect(() => inputMaskValidator({ mask: '00', maskPlaceholder: '1' })).toThrow(TypeError)
  })

  it('N15 reports a number as its digits and passes everything without a mask', () => {
    expect(errors(12_345_678, PHONE)).toEqual({ inputMask: { mask: PHONE, value: '12345678' } })
    expect(errors('anything', '')).toBeNull()
    expect(errors('anything', null)).toBeNull()
  })
})
