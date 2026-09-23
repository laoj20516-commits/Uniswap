import { cloudTestWebOrigin } from '../../../test-utils/cloudTestWebOrigin'

describe('config diagnostics Pages function', () => {
  it('should return JSON diagnostics in development', async () => {
    const res = await fetch(`${cloudTestWebOrigin()}/api/config/diagnostics`, { redirect: 'manual' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/application\/json/i)

    const json = (await res.json()) as {
      version?: string
      environment?: string
      diagnostics?: { graphqlEndpointConfigured?: boolean }
    }
    expect(json.version).toBe('1.0')
    expect(json.environment).toBe('development')
    expect(json.diagnostics?.graphqlEndpointConfigured).toBe(true)
  })
})
