jest.mock('uniswap/src/config', () => ({
  config: {
    apiBaseUrlV2Override: 'https://backend.example/api/v2/',
  },
}))

import { getConnectRpcBaseUrl } from 'uniswap/src/data/rest/base'

describe('data/rest/base with apiBaseUrlV2Override', () => {
  it('should strip trailing slash from override', () => {
    expect(getConnectRpcBaseUrl()).toBe('https://backend.example/api/v2')
  })
})
