import { resolveGraphQLHttpUrl } from './resolveGraphQLHttpUrl'

const envSnapshot = { ...process.env }

function setTestEnv(overrides: Record<string, string | undefined>): void {
  const next: Record<string, string | undefined> = { ...envSnapshot, ...overrides }
  for (const key of Object.keys(overrides)) {
    if (overrides[key] === undefined) {
      delete next[key]
    }
  }
  process.env = next as NodeJS.ProcessEnv
}

describe('resolveGraphQLHttpUrl', () => {
  afterEach(() => {
    process.env = { ...envSnapshot } as NodeJS.ProcessEnv
  })

  it('should prefer GRAPHQL_URL_OVERRIDE', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: ' https://override.example/graphql ',
      REACT_APP_GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: undefined,
    })
    expect(resolveGraphQLHttpUrl()).toBe('https://override.example/graphql')
  })

  it('should prefer REACT_APP_GRAPHQL_URL_OVERRIDE over GRAPHQL_URL_OVERRIDE', () => {
    setTestEnv({
      REACT_APP_GRAPHQL_URL_OVERRIDE: 'https://react-override.example/graphql',
      GRAPHQL_URL_OVERRIDE: 'https://override.example/graphql',
    })
    expect(resolveGraphQLHttpUrl()).toBe('https://react-override.example/graphql')
  })

  it('should resolve relative REACT_APP_GRAPHQL_URL_OVERRIDE with origin', () => {
    setTestEnv({
      REACT_APP_GRAPHQL_URL_OVERRIDE: '/api/v1/graphql',
      REACT_APP_GRAPHQL_URL: undefined,
    })
    expect(resolveGraphQLHttpUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000/api/v1/graphql')
  })

  it('should resolve absolute REACT_APP_GRAPHQL_URL', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: 'http://127.0.0.1:4000/v1/graphql',
    })
    expect(resolveGraphQLHttpUrl()).toBe('http://127.0.0.1:4000/v1/graphql')
  })

  it('should resolve relative REACT_APP_GRAPHQL_URL with origin', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: '/v1/graphql',
    })
    expect(resolveGraphQLHttpUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000/v1/graphql')
  })

  it('should return null for relative graphql url without origin', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: '/v1/graphql',
    })
    expect(resolveGraphQLHttpUrl()).toBeNull()
  })

  it('should append mount path to REACT_APP_BACKEND_BASE_URL', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: undefined,
      REACT_APP_AWS_API_ENDPOINT: undefined,
      REACT_APP_UNISWAP_BASE_API_URL: undefined,
      REACT_APP_BACKEND_BASE_URL: 'http://127.0.0.1:4000',
    })
    expect(resolveGraphQLHttpUrl()).toBe('http://127.0.0.1:4000/v1/graphql')
  })

  it('should not double-append mount path when REACT_APP_UNISWAP_BASE_API_URL is already a graphql endpoint', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: undefined,
      REACT_APP_AWS_API_ENDPOINT: undefined,
      REACT_APP_BACKEND_BASE_URL: undefined,
      REACT_APP_UNISWAP_BASE_API_URL: 'http://127.0.0.1:4000/v1/graphql',
    })
    expect(resolveGraphQLHttpUrl()).toBe('http://127.0.0.1:4000/v1/graphql')
  })

  it('should append custom graphql path to UNISWAP base host', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: undefined,
      REACT_APP_AWS_API_ENDPOINT: undefined,
      REACT_APP_BACKEND_BASE_URL: undefined,
      REACT_APP_UNISWAP_BASE_API_URL: 'https://api.example.com/',
      REACT_APP_BACKEND_GRAPHQL_PATH: '/custom/graphql',
    })
    expect(resolveGraphQLHttpUrl()).toBe('https://api.example.com/custom/graphql')
  })

  it('should fall back to origin + default mount path', () => {
    setTestEnv({
      GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_GRAPHQL_URL: undefined,
      REACT_APP_GRAPHQL_URL_OVERRIDE: undefined,
      REACT_APP_AWS_API_ENDPOINT: undefined,
      REACT_APP_UNISWAP_BASE_API_URL: undefined,
      REACT_APP_BACKEND_BASE_URL: undefined,
      REACT_APP_BACKEND_GRAPHQL_PATH: undefined,
    })
    expect(resolveGraphQLHttpUrl('https://app.uniswap.org')).toBe('https://app.uniswap.org/v1/graphql')
  })

  it('should use backend mount path when origin is backend port even if REACT_APP_GRAPHQL_URL is proxy path', () => {
    setTestEnv({
      REACT_APP_GRAPHQL_URL: '/api/v1/graphql',
      BACKEND_PORT: '4000',
    })
    expect(resolveGraphQLHttpUrl('http://127.0.0.1:4000')).toBe('http://127.0.0.1:4000/v1/graphql')
  })
})
