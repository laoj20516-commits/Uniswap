import { beforeEach, describe, expect, it } from '@jest/globals'
import { setProcessEnvForTests } from 'utilities/src/environment/nodeProcessEnv'
import {
  DEFAULT_GRAPHQL_HTTP_MOUNT_PATH,
  getGraphqlHttpMountPath,
  getGraphqlHttpMountPathFromEnv,
  normalizeGraphqlHttpMountPath,
} from 'utilities/src/format/graphqlHttpMountPath'

const KEY_R = 'REACT_APP_BACKEND_GRAPHQL_PATH'
const KEY_B = 'BACKEND_GRAPHQL_PATH'

describe(normalizeGraphqlHttpMountPath, () => {
  it('defaults empty or slash-only', () => {
    expect(normalizeGraphqlHttpMountPath(undefined)).toBe(DEFAULT_GRAPHQL_HTTP_MOUNT_PATH)
    expect(normalizeGraphqlHttpMountPath('')).toBe(DEFAULT_GRAPHQL_HTTP_MOUNT_PATH)
    expect(normalizeGraphqlHttpMountPath('/')).toBe(DEFAULT_GRAPHQL_HTTP_MOUNT_PATH)
  })

  it('adds leading slash and trims trailing', () => {
    expect(normalizeGraphqlHttpMountPath('v1/graphql')).toBe('/v1/graphql')
    expect(normalizeGraphqlHttpMountPath('/v1/graphql/')).toBe('/v1/graphql')
  })
})

describe(getGraphqlHttpMountPathFromEnv, () => {
  it('prefers REACT_APP_BACKEND_GRAPHQL_PATH over BACKEND_GRAPHQL_PATH', () => {
    expect(
      getGraphqlHttpMountPathFromEnv({
        [KEY_R]: '/a',
        [KEY_B]: '/b',
      }),
    ).toBe('/a')
  })
})

describe(getGraphqlHttpMountPath, () => {
  beforeEach(() => {
    setProcessEnvForTests(KEY_R, '')
    setProcessEnvForTests(KEY_B, '')
  })

  it('should default when unset', () => {
    expect(getGraphqlHttpMountPath()).toBe(DEFAULT_GRAPHQL_HTTP_MOUNT_PATH)
  })

  it('should normalize slashes from BACKEND_GRAPHQL_PATH', () => {
    setProcessEnvForTests(KEY_B, 'v1/graphql/')
    expect(getGraphqlHttpMountPath()).toBe('/v1/graphql')
  })

  it('should prefer REACT_APP_BACKEND_GRAPHQL_PATH over BACKEND_GRAPHQL_PATH', () => {
    setProcessEnvForTests(KEY_R, '/a')
    setProcessEnvForTests(KEY_B, '/b')
    expect(getGraphqlHttpMountPath()).toBe('/a')
  })
})
