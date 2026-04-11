import { afterEach, describe, expect, it } from '@jest/globals'
import { GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { clearCacheKey, getCached, setCached } from './graphQLcache.js'

const key = '__test_graphQLcache_protobuf_message__'

describe('graphQLcache protobuf Message', () => {
  afterEach(() => {
    clearCacheKey(key)
  })

  ;(process.env.DISABLE_CACHE === 'true' ? it.skip : it)(
    'should preserve Message through setCached so toJson works on cache hit',
    () => {
      const res = new GetPositionResponse()
      setCached(key, res, 120_000)
      const hit = getCached<GetPositionResponse>(key)
      expect(hit).not.toBeNull()
      expect(typeof hit?.toJson).toBe('function')
      expect(() => hit!.toJson()).not.toThrow()
    }
  )
})
