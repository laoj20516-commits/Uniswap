import { checkPermitStatusAPI } from 'utils/permit2Api'

describe('checkPermitStatusAPI', () => {
  const env = process.env as Record<string, string | undefined>
  const originalApiBase = env.REACT_APP_API_BASE
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    jest.clearAllMocks()
    fetchSpy = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchSpy.mockRestore()
    if (originalApiBase === undefined) {
      delete env.REACT_APP_API_BASE
    } else {
      env.REACT_APP_API_BASE = originalApiBase
    }
  })

  it('normalizes /api base to avoid /api/api duplication', async () => {
    env.REACT_APP_API_BASE = 'http://127.0.0.1:4000/api'
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' }), {
        status: 200,
      }),
    )

    await checkPermitStatusAPI(
      '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
      43114,
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    )

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('http://127.0.0.1:4000/api/permit2/status?'),
    )
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining('/api/api/permit2/status'))
  })

  it('should return hasStoredPermitSig false when response is not ok', async () => {
    env.REACT_APP_API_BASE = 'http://127.0.0.1:4000'
    fetchSpy.mockResolvedValue(new Response('error', { status: 500 }))

    await expect(
      checkPermitStatusAPI(
        '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
        1,
        '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      ),
    ).resolves.toEqual({ hasStoredPermitSig: false, nonce: '0' })
  })

  it('should map legacy hasPermit wire field to hasStoredPermitSig', async () => {
    env.REACT_APP_API_BASE = 'http://127.0.0.1:4000'
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ hasPermit: true, nonce: '3' }), { status: 200 }),
    )

    await expect(
      checkPermitStatusAPI(
        '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
        1,
        '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      ),
    ).resolves.toEqual({ hasStoredPermitSig: true, nonce: '3' })
  })
})
