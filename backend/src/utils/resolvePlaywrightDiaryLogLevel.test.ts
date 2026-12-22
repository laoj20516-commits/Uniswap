import { describe, expect, it } from '@jest/globals'
import { resolvePlaywrightDiaryLogLevel } from './resolvePlaywrightDiaryLogLevel.js'

describe('resolvePlaywrightDiaryLogLevel', () => {
  it('should promote info to http so requestLogger http lines reach the diary file', () => {
    expect(resolvePlaywrightDiaryLogLevel('info')).toBe('http')
    expect(resolvePlaywrightDiaryLogLevel('warn')).toBe('http')
    expect(resolvePlaywrightDiaryLogLevel('error')).toBe('http')
  })

  it('should keep levels that already include http', () => {
    expect(resolvePlaywrightDiaryLogLevel('http')).toBe('http')
    expect(resolvePlaywrightDiaryLogLevel('debug')).toBe('debug')
  })
})
