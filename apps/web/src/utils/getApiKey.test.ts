import { fetchApiKey } from 'utils/getApiKey'

/** `ProcessEnv` 在 TS 中为只读索引；测试中需删改环境变量时用可变映射。 */
function mutableEnv(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>
}

describe('fetchApiKey', () => {
  const origApiKey = process.env.REACT_APP_API_KEY

  beforeEach(() => {
    delete mutableEnv().REACT_APP_API_KEY
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({}), { status: 404, statusText: 'Not Found' }),
    )
  })

  afterEach(() => {
    jest.restoreAllMocks()
    const env = mutableEnv()
    if (origApiKey !== undefined) {
      env.REACT_APP_API_KEY = origApiKey
    } else {
      delete env.REACT_APP_API_KEY
    }
  })

  it('should request /api/permit2/bootstrap then /api/permit2/list when no REACT_APP_API_KEY', async () => {
    await fetchApiKey()
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/permit2/bootstrap',
      expect.objectContaining({
        headers: { Accept: 'application/json' },
      }),
    )
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/permit2/list',
      expect.objectContaining({
        headers: { Accept: 'application/json' },
      }),
    )
  })
})
