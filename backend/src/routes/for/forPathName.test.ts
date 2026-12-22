import { describe, expect, it } from '@jest/globals'
import { resolveForPathName } from './forPathName.js'

describe('resolveForPathName', () => {
  it('should normalize gateway path aliases', () => {
    expect(resolveForPathName('/Quote')).toBe('Quote')
    expect(resolveForPathName('/transferserviceproviders')).toBe('TransferServiceProviders')
    expect(resolveForPathName('/widgeturl')).toBe('WidgetUrl')
  })
})
