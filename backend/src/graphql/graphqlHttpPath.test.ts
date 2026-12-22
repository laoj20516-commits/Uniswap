import { afterEach, describe, expect, it } from '@jest/globals'
import { DEFAULT_BACKEND_GRAPHQL_HTTP_PATH, getBackendGraphQLHttpPath } from './graphqlHttpPath.js'

describe('getBackendGraphQLHttpPath', () => {
  const prev = process.env.BACKEND_GRAPHQL_PATH

  afterEach(() => {
    if (prev === undefined) {
      delete process.env.BACKEND_GRAPHQL_PATH
    } else {
      process.env.BACKEND_GRAPHQL_PATH = prev
    }
  })

  it('should default to /v1/graphql when unset or empty', () => {
    delete process.env.BACKEND_GRAPHQL_PATH
    expect(getBackendGraphQLHttpPath()).toBe(DEFAULT_BACKEND_GRAPHQL_HTTP_PATH)
    process.env.BACKEND_GRAPHQL_PATH = '   '
    expect(getBackendGraphQLHttpPath()).toBe(DEFAULT_BACKEND_GRAPHQL_HTTP_PATH)
  })

  it('should add leading slash and trim trailing slashes', () => {
    process.env.BACKEND_GRAPHQL_PATH = 'v1/graphql'
    expect(getBackendGraphQLHttpPath()).toBe('/v1/graphql')
    process.env.BACKEND_GRAPHQL_PATH = '/v1/graphql/'
    expect(getBackendGraphQLHttpPath()).toBe('/v1/graphql')
  })

  it('should fall back when override is only slash', () => {
    process.env.BACKEND_GRAPHQL_PATH = '/'
    expect(getBackendGraphQLHttpPath()).toBe(DEFAULT_BACKEND_GRAPHQL_HTTP_PATH)
  })
})
