/**
 * LP (Liquidity Position) Service - 实现入口
 *
 * V3: v3-sdk NonfungiblePositionManager (create/increase/decrease/claim)
 * V2: Router02 addLiquidity/removeLiquidity (create/increase/decrease; claim 返回 NOT_APPLICABLE)
 * V4: modifyLiquidities + V4Planner (create/increase/decrease; claim 返回 NOT_APPLICABLE)
 * 完整方案见同目录 TRADING_API_LP_IMPLEMENTATION_PLAN.md。
 */

import type {
  CreateLPPositionRequest,
  CreateLPPositionResponse,
  IncreaseLPPositionRequest,
  IncreaseLPPositionResponse,
  DecreaseLPPositionRequest,
  DecreaseLPPositionResponse,
  ClaimLPFeesRequest,
  ClaimLPFeesResponse,
  ClaimLPRewardsRequest,
  ClaimLPRewardsResponse,
  MigrateLPPositionRequest,
  MigrateLPPositionResponse,
  TransactionRequest,
} from '../../../types/tradingApi.js'
import { createLPPositionV3, increaseLPPositionV3, decreaseLPPositionV3, claimLPFeesV3 } from './lpService.v3.js'
import {
  createLPPositionV2,
  increaseLPPositionV2,
  decreaseLPPositionV2,
  claimLPFeesV2,
} from './lpService.v2.js'
import {
  createLPPositionV4,
  increaseLPPositionV4,
  decreaseLPPositionV4,
  claimLPFeesV4,
} from './lpService.v4.js'
import { claimLPRewardsMerkl } from './claimLPRewardsMerklService.js'
import { migrateLPPositionV2ToV3 } from './migrateLPPositionService.v2.js'
import { attachLpTransactionGas } from './lpGasEstimate.js'

const NOT_IMPLEMENTED_MESSAGE = 'LP endpoint not implemented yet. See server/src/routes/tradingApi/TRADING_API_LP_IMPLEMENTATION_PLAN.md'

async function withAttachedLpTxGas<T extends { gasFee?: CreateLPPositionResponse['gasFee'] }>(
  response: T,
  txKey: 'create' | 'increase' | 'decrease',
  tx: TransactionRequest | undefined,
): Promise<T> {
  if (!tx) {
    return response
  }
  const { transaction, gasFee } = await attachLpTransactionGas(tx)
  return {
    ...response,
    [txKey]: transaction,
    ...(gasFee && !response.gasFee ? { gasFee } : {}),
  }
}

export class LPNotImplementedError extends Error {
  constructor(
    public readonly code: string = 'NOT_IMPLEMENTED',
    message: string = NOT_IMPLEMENTED_MESSAGE
  ) {
    super(message)
    this.name = 'LPNotImplementedError'
  }
}

function isV3Protocol(protocol?: { protocol?: string } | string): boolean {
  const p = typeof protocol === 'string' ? protocol : protocol?.protocol
  return p === 'V3' || !p
}

function isV2Protocol(protocol?: { protocol?: string } | string): boolean {
  const p = typeof protocol === 'string' ? protocol : protocol?.protocol
  return p === 'V2' || p === 'v2'
}

function isV4Protocol(protocol?: { protocol?: string } | string): boolean {
  const p = typeof protocol === 'string' ? protocol : protocol?.protocol
  return p === 'V4' || p === 'v4'
}

export async function createLPPositionService(
  request: CreateLPPositionRequest
): Promise<CreateLPPositionResponse> {
  let response: CreateLPPositionResponse
  if (isV3Protocol(request.protocol)) {
    response = await createLPPositionV3(request)
  } else if (isV2Protocol(request.protocol)) {
    response = await createLPPositionV2(request)
  } else if (isV4Protocol(request.protocol)) {
    response = await createLPPositionV4(request)
  } else {
    throw new LPNotImplementedError('PROTOCOL_NOT_SUPPORTED', 'Only V2, V3 and V4 are supported for create.')
  }
  return withAttachedLpTxGas(response, 'create', response.create)
}

export async function increaseLPPositionService(
  request: IncreaseLPPositionRequest
): Promise<IncreaseLPPositionResponse> {
  let response: IncreaseLPPositionResponse
  if (isV3Protocol(request.protocol)) {
    response = await increaseLPPositionV3(request)
  } else if (isV2Protocol(request.protocol)) {
    response = await increaseLPPositionV2(request)
  } else if (isV4Protocol(request.protocol)) {
    response = await increaseLPPositionV4(request)
  } else {
    throw new LPNotImplementedError('PROTOCOL_NOT_SUPPORTED', 'Only V2, V3 and V4 are supported for increase.')
  }
  return withAttachedLpTxGas(response, 'increase', response.increase)
}

export async function decreaseLPPositionService(
  request: DecreaseLPPositionRequest
): Promise<DecreaseLPPositionResponse> {
  let response: DecreaseLPPositionResponse
  if (isV3Protocol(request.protocol)) {
    response = await decreaseLPPositionV3(request)
  } else if (isV2Protocol(request.protocol)) {
    response = await decreaseLPPositionV2(request)
  } else if (isV4Protocol(request.protocol)) {
    response = await decreaseLPPositionV4(request)
  } else {
    throw new LPNotImplementedError('PROTOCOL_NOT_SUPPORTED', 'Only V2, V3 and V4 are supported for decrease.')
  }
  return withAttachedLpTxGas(response, 'decrease', response.decrease)
}

export async function claimLPFeesService(
  request: ClaimLPFeesRequest
): Promise<ClaimLPFeesResponse> {
  if (isV3Protocol(request.protocol)) {return claimLPFeesV3(request)}
  if (isV2Protocol(request.protocol)) {return claimLPFeesV2(request)}
  if (isV4Protocol(request.protocol)) {return claimLPFeesV4(request)}
  throw new LPNotImplementedError('PROTOCOL_NOT_SUPPORTED', 'Only V2, V3 and V4 are supported for claim fees.')
}

export async function claimLPRewardsService(
  request: ClaimLPRewardsRequest
): Promise<ClaimLPRewardsResponse> {
  if (request.walletAddress && request.chainId) {
    return claimLPRewardsMerkl(request)
  }
  throw new LPNotImplementedError(
    'INVALID_REQUEST',
    'claim_lp_rewards requires walletAddress and chainId (Merkl integration)'
  )
}

function isV2ToV3Migration(inputProtocol?: { protocol?: string } | string, outputProtocol?: { protocol?: string } | string): boolean {
  const inp = typeof inputProtocol === 'string' ? inputProtocol : inputProtocol?.protocol
  const out = typeof outputProtocol === 'string' ? outputProtocol : outputProtocol?.protocol
  return (inp === 'V2' || inp === 'v2') && (out === 'V3' || out === 'v3' || !out)
}

export async function migrateLPPositionService(
  request: MigrateLPPositionRequest
): Promise<MigrateLPPositionResponse> {
  if (isV2ToV3Migration(request.inputProtocol, request.outputProtocol)) {
    return migrateLPPositionV2ToV3(request)
  }
  throw new LPNotImplementedError(
    'PROTOCOL_NOT_SUPPORTED',
    'Only V2→V3 migration is supported. Other migration paths not implemented.'
  )
}
