import { afterEach, describe, expect, it } from '@jest/globals'
import { isDirectBackendGraphqlOrigin, resolveGraphQLHttpUrl } from './configDiagnostics.js'

describe('configDiagnostics resolveGraphQLHttpUrl', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should use backend mount path when origin targets backend port (not CRA proxy path)', () => {
    process.env.REACT_APP_GRAPHQL_URL = '/api/v1/graphql'
    process.env.BACKEND_PORT = '4000'
    expect(resolveGraphQLHttpUrl('http://127.0.0.1:4000')).toBe('http://127.0.0.1:4000/v1/graphql')
  })

  it('should keep CRA proxy graphql path for frontend origin', () => {
    process.env.REACT_APP_GRAPHQL_URL = '/api/v1/graphql'
    expect(resolveGraphQLHttpUrl('http://localhost:3000')).toBe('http://localhost:3000/api/v1/graphql')
  })

  it('should detect direct backend origin', () => {
    process.env.BACKEND_PORT = '4000'
    expect(isDirectBackendGraphqlOrigin('http://127.0.0.1:4000')).toBe(true)
    expect(isDirectBackendGraphqlOrigin('http://localhost:3000')).toBe(false)
  })
})
