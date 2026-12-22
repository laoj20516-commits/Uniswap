describe('uniswapUrls.dataApiServiceUrl (empty override)', () => {
  beforeEach(() => {
    jest.resetModules()
    jest.dontMock('uniswap/src/config')
  })

  it('should fall back to the default gateway URL when dataApiServiceUrlOverride is empty', () => {
    let baselineUrl: string
    jest.isolateModules(() => {
      const { uniswapUrls } =
        require('uniswap/src/constants/urls') as typeof import('uniswap/src/constants/urls')
      baselineUrl = uniswapUrls.dataApiServiceUrl
    })

    jest.resetModules()
    jest.dontMock('uniswap/src/config')

    jest.isolateModules(() => {
      jest.doMock('uniswap/src/config', () => {
        const mod = jest.requireActual<typeof import('uniswap/src/config')>('uniswap/src/config')
        return {
          config: {
            ...mod.config,
            dataApiServiceUrlOverride: '',
          },
        }
      })

      const { uniswapUrls } =
        require('uniswap/src/constants/urls') as typeof import('uniswap/src/constants/urls')

      expect(uniswapUrls.dataApiServiceUrl).toBe(baselineUrl)
    })
  })
})
