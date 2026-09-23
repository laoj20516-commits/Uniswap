import type { PartialMessage } from '@bufbuild/protobuf'
import {
  GetPairRequest,
  GetPoolRequest,
  GetPositionRequest,
  GetRewardsRequest,
  ListPoolsRequest,
  ListPositionsRequest,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'

import { poolsUnaryFixtureBasename } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureHash'

export function poolsFixtureBasenameGetPair(input?: PartialMessage<GetPairRequest>): string | null {
  if (!input) {
    return null
  }
  const wire = new GetPairRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('GetPair', wire)
}

export function poolsFixtureBasenameGetPool(input?: PartialMessage<GetPoolRequest>): string | null {
  if (!input) {
    return null
  }
  const wire = new GetPoolRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('GetPool', wire)
}

export function poolsFixtureBasenameListPools(
  input?: PartialMessage<ListPoolsRequest>,
): string | null {
  if (!input) {
    return null
  }
  const wire = new ListPoolsRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('ListPools', wire)
}

export function poolsFixtureBasenameGetRewards(
  input?: PartialMessage<GetRewardsRequest>,
): string | null {
  if (!input) {
    return null
  }
  const wire = new GetRewardsRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('GetRewards', wire)
}

export function poolsFixtureBasenameGetPosition(
  input?: PartialMessage<GetPositionRequest>,
): string | null {
  if (!input) {
    return null
  }
  const wire = new GetPositionRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('GetPosition', wire)
}

export function poolsFixtureBasenameListPositions(
  input?: PartialMessage<ListPositionsRequest>,
): string | null {
  if (!input) {
    return null
  }
  const wire = new ListPositionsRequest(input).toJson() as Record<string, unknown>
  return poolsUnaryFixtureBasename('ListPositions', wire)
}
