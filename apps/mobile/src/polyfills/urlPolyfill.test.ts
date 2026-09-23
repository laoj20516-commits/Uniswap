/**
 * React Native ships a partial `URL` whose `URLSearchParams.get` throws "not implemented", which broke
 * shared query-param readers (e.g. `useAppFiatCurrency`'s `?cur=`) as soon as a `window.location` existed.
 * `src/polyfills` installs `react-native-url-polyfill`; these tests lock the globals tests and the app
 * both run on.
 */
describe('URL globals', () => {
  it('reads query params through URLSearchParams', () => {
    const url = new URL('https://app.uniswap.org/swap?cur=AUD&chain=base')

    expect(url.searchParams.get('cur')).toBe('AUD')
    expect(url.searchParams.get('chain')).toBe('base')
    expect(url.searchParams.get('missing')).toBeNull()
  })

  it('supports mutation and serialization', () => {
    const params = new URLSearchParams('cur=AUD')
    params.set('cur', 'USD')
    params.append('chain', 'base')

    expect(params.get('cur')).toBe('USD')
    expect(params.toString()).toBe('cur=USD&chain=base')
  })
})
