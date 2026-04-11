/**
 * Resolve pools manifest entry → on-disk JSON basename (protobuf-canonical wire JSON + stable hash).
 */
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { poolsUnaryFixtureBasename } from './connectRestPoolsFixtureHash.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(__dirname, '..')

const require = createRequire(import.meta.url)

function loadApiPb() {
  const resolved = require.resolve('@uniswap/client-pools/dist/pools/v1/api_pb.js', {
    paths: [pkgRoot, join(pkgRoot, '..'), join(pkgRoot, '../..')],
  })
  return require(resolved)
}

let _apiPb
function apiPb() {
  if (!_apiPb) {
    _apiPb = loadApiPb()
  }
  return _apiPb
}

function wireForPoolsEntry(entry) {
  const {
    GetPairRequest,
    GetPoolRequest,
    ListPoolsRequest,
    GetRewardsRequest,
    GetPositionRequest,
    ListPositionsRequest,
  } = apiPb()
  const method = entry.path.split('/').pop()
  const msg = entry.message
  switch (method) {
    case 'GetPair':
      return GetPairRequest.fromJson(msg).toJson()
    case 'GetPool':
      return GetPoolRequest.fromJson(msg).toJson()
    case 'ListPools':
      return ListPoolsRequest.fromJson(msg).toJson()
    case 'GetRewards':
      return GetRewardsRequest.fromJson(msg).toJson()
    case 'GetPosition':
      return GetPositionRequest.fromJson(msg).toJson()
    case 'ListPositions':
      return ListPositionsRequest.fromJson(msg).toJson()
    default:
      throw new Error(`Unknown pools RPC for fixture: ${method}`)
  }
}

export function resolveConnectRestFixtureOutFile(entry) {
  if (entry.group === 'pools') {
    const method = entry.path.split('/').pop()
    const wire = wireForPoolsEntry(entry)
    return poolsUnaryFixtureBasename(method, wire)
  }
  return entry.outFile
}
