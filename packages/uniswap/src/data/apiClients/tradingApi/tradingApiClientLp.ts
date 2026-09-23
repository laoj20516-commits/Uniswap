import { getFeatureFlaggedHeaders } from 'uniswap/src/data/apiClients/tradingApi/tradingApiClientTypes'
import {
  CheckApprovalLPRequest,
  CheckApprovalLPResponse,
  ClaimLPFeesRequest,
  ClaimLPFeesResponse,
  ClaimLPRewardsRequest,
  ClaimLPRewardsResponse,
  CreateLPPositionRequest,
  CreateLPPositionResponse,
  DecreaseLPPositionRequest,
  DecreaseLPPositionResponse,
  IncreaseLPPositionRequest,
  IncreaseLPPositionResponse,
  MigrateLPPositionRequest,
  MigrateLPPositionResponse,
} from 'uniswap/src/data/tradingApi/__generated__'
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { request as __request } from 'uniswap/src/data/tradingApi/__generated__/core/request'
import { configuredAxiosClient } from 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'

export async function createLpPosition(
  params: CreateLPPositionRequest,
): Promise<CreateLPPositionResponse> {
  return await __request<CreateLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/create',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function decreaseLpPosition(
  params: DecreaseLPPositionRequest,
): Promise<DecreaseLPPositionResponse> {
  return await __request<DecreaseLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/decrease',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function increaseLpPosition(
  params: IncreaseLPPositionRequest,
): Promise<IncreaseLPPositionResponse> {
  return await __request<IncreaseLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/increase',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function checkLpApproval(
  params: CheckApprovalLPRequest,
  headers?: Record<string, string>,
): Promise<CheckApprovalLPResponse> {
  return await __request<CheckApprovalLPResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/approve',
      headers: {
        ...getFeatureFlaggedHeaders(),
        ...headers,
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Token allowance not found or Gas info not found.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function claimLpFees(params: ClaimLPFeesRequest): Promise<ClaimLPFeesResponse> {
  return await __request<ClaimLPFeesResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/claim',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function migrateLpPosition(
  params: MigrateLPPositionRequest,
): Promise<MigrateLPPositionResponse> {
  return await __request<MigrateLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/migrate',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}

export async function fetchClaimLpIncentiveRewards(
  params: ClaimLPRewardsRequest,
): Promise<ClaimLPRewardsResponse> {
  return await __request<ClaimLPRewardsResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/claim_rewards',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. No rewards found for wallet on given chain`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient,
  )
}
