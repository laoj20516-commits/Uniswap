import { applySyncLegacyPathRedirects } from 'pages/syncLegacyPathRedirects'

describe('applySyncLegacyPathRedirects', () => {
  const replace = jest.fn()

  beforeEach(() => {
    replace.mockClear()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        pathname: '/',
        search: '',
        origin: 'http://127.0.0.1:3000',
        replace,
      },
    })
  })

  it('should redirect /pool to /positions preserving query string', () => {
    window.location.pathname = '/pool'
    window.location.search = '?eagerlyConnect=false'

    applySyncLegacyPathRedirects()

    expect(replace).toHaveBeenCalledWith('http://127.0.0.1:3000/positions?eagerlyConnect=false')
  })

  it('should redirect /create-proposal to the vote site', () => {
    window.location.pathname = '/create-proposal'

    applySyncLegacyPathRedirects()

    expect(replace).toHaveBeenCalledWith('https://vote.uniswapfoundation.org')
  })

  it('should no-op for unrelated paths', () => {
    window.location.pathname = '/swap'

    applySyncLegacyPathRedirects()

    expect(replace).not.toHaveBeenCalled()
  })
})
