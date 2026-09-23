/**
 * @jest-environment node
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => { toBe: (expected: unknown) => void }

import { coerceLoopbackHttpsToHttp } from './coerceLoopbackHttpsToHttp.js'

describe('coerceLoopbackHttpsToHttp', () => {
  it('rewrites https to http for loopback hosts only', () => {
    expect(coerceLoopbackHttpsToHttp('https://127.0.0.1:3000/web/x.png')).toBe('http://127.0.0.1:3000/web/x.png')
    expect(coerceLoopbackHttpsToHttp('https://localhost:3000/')).toBe('http://localhost:3000/')
    expect(coerceLoopbackHttpsToHttp('http://127.0.0.1:3000/a')).toBe('http://127.0.0.1:3000/a')
  })

  it('leaves production https unchanged', () => {
    expect(coerceLoopbackHttpsToHttp('https://app.uniswap.org/foo')).toBe('https://app.uniswap.org/foo')
  })

  it('returns non-URL strings unchanged', () => {
    expect(coerceLoopbackHttpsToHttp('/web/token-logos/x.png')).toBe('/web/token-logos/x.png')
  })
})
