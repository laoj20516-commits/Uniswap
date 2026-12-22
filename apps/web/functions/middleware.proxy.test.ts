import { cloudTestWebOrigin } from './test-utils/cloudTestWebOrigin'

describe('_middleware live backend proxy', () => {
  const webOrigin = cloudTestWebOrigin()

  it('should proxy GET /api/permit2/health to the Node backend', async () => {
    const res = await fetch(`${webOrigin}/api/permit2/health`, { redirect: 'manual' })
    expect(res.status).toBe(200)
    const body = await res.text()
    expect(body.length).toBeGreaterThan(0)
  })

  it('should proxy POST /v1/graphql to the Node backend', async () => {
    const res = await fetch(`${webOrigin}/v1/graphql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: '{ __typename }' }),
      redirect: 'manual',
    })
    expect(res.ok).toBe(true)
    const json = (await res.json()) as { data?: { __typename?: string } }
    expect(json.data?.__typename).toBe('Query')
  })

  it('should serve Pages OG image routes without backend 502', async () => {
    const res = await fetch(
      `${webOrigin}/api/image/tokens/ethereum/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`,
      { redirect: 'manual' },
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/image\/png/i)
  })
})
