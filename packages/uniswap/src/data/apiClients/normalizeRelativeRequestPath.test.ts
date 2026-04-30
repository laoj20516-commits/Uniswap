import { normalizeRelativeRequestPath } from '@laotl5342/axios'

describe('normalizeRelativeRequestPath (@laotl5342/axios)', () => {
  it.each([
    ['', ''],
    ['/v1/quote', '/v1/quote'],
    ['v1/quote', '/v1/quote'],
    ['https://a.com/x', 'https://a.com/x'],
    ['//cdn/x', '//cdn/x'],
    ['data:application/json,{}', 'data:application/json,{}'],
    ['blob:http://x', 'blob:http://x'],
  ])('should normalize %s → %s', (input, expected) => {
    expect(normalizeRelativeRequestPath(input)).toBe(expected)
  })
})
