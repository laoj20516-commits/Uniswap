import { beforeEach, describe, expect, it } from '@jest/globals'
import {
  DEFAULT_GRAPHQL_HTTP_MOUNT_PATH,
  getGraphqlHttpMountPath,
} from 'uniswap/src/utils/graphqlHttpPath'

const KEY_R = 'REACT_APP_BACKEND_GRAPHQL_PATH'
const KEY_B = 'BACKEND_GRAPHQL_PATH'

/** `ProcessEnv` 索引签名为只读；测试中需写入 env 时使用 */
function setTestEnv(key: string, value: string): void {
  const env = process.env as Record<string, string | undefined>
  env[key] = value
}

describe('getGraphqlHttpMountPath', () => {
  beforeEach(() => {
    setTestEnv(KEY_R, '')
    setTestEnv(KEY_B, '')
  })

  it('should default when unset', () => {
    expect(getGraphqlHttpMountPath()).toBe(DEFAULT_GRAPHQL_HTTP_MOUNT_PATH)
  })

  it('should normalize slashes from BACKEND_GRAPHQL_PATH', () => {
    setTestEnv(KEY_B, 'v1/graphql/')
    expect(getGraphqlHttpMountPath()).toBe('/v1/graphql')
  })

  it('should prefer REACT_APP_BACKEND_GRAPHQL_PATH over BACKEND_GRAPHQL_PATH', () => {
    setTestEnv(KEY_R, '/a')
    setTestEnv(KEY_B, '/b')
    expect(getGraphqlHttpMountPath()).toBe('/a')
  })
})
