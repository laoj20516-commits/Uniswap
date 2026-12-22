describe('uniswapUrls.dataApiServiceUrl (override)', () => {
  beforeEach(() => {
    jest.resetModules()
    jest.dontMock('uniswap/src/config')
  })

  it('should use config.dataApiServiceUrlOverride when it is non-empty', () => {
    const override = 'https://custom-data-api.example/v2/data.v1.DataApiService'

    jest.isolateModules(() => {
      jest.doMock('uniswap/src/config', () => {
        const mod = jest.requireActual<typeof import('uniswap/src/config')>('uniswap/src/config')
        return {
          config: {
            ...mod.config,
            dataApiServiceUrlOverride: override,
          },
        }
      })

      const { uniswapUrls } =
        require('uniswap/src/constants/urls') as typeof import('uniswap/src/constants/urls')

      expect(uniswapUrls.dataApiServiceUrl).toBe(override)
    })
  })
})
