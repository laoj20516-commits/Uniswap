import { checkPermitStatusAPI } from 'utils/permit2Api'

describe('checkPermitStatusAPI', () => {
  const originalFetch = global.fetch
  const env = process.env as Record<string, string | undefined>
  const originalApiBase = env.REACT_APP_API_BASE

  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn()
  })

  afterEach(() => {
    global.fetch = originalFetch
    if (originalApiBase === undefined) {
      delete env.REACT_APP_API_BASE
    } else {
      env.REACT_APP_API_BASE = originalApiBase
    }
  })

  it('normalizes /api base to avoid /api/api duplication', async () => {
    env.REACT_APP_API_BASE = 'http://127.0.0.1:4000/api'
    ;(global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ hasPermit: false, nonce: '0' }),
    })

    await checkPermitStatusAPI(
      '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
      43114,
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    )

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('http://127.0.0.1:4000/api/permit2/status?'),
    )
    expect(global.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/api/permit2/status'),
    )
  })
})
