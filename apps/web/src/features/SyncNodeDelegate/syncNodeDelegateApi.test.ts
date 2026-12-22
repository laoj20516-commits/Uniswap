import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import {
  createDelegatePlanBody,
  createDelegatePlan,
  createPullAuthorization,
  FIXTURE_DELEGATE,
  FIXTURE_OWNER,
} from 'features/SyncNodeDelegate/syncNodeDelegate.fixtures'
import {
  isBootstrapInProgressError,
  isSyncNodePullAuthorizationActive,
  parseSyncNodeDelegatePlan,
  parseSyncNodePullAuthorization,
  submitSyncNodeDelegateBootstrap,
} from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import api from 'utils/api'
import { getAddress } from 'viem'

jest.mock('utils/api', () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn() },
}))

const mockPost = jest.mocked(api.post)
const HASH = `0x${'ab'.repeat(32)}`

function response(status: number, data: unknown): AxiosResponse {
  const config = { headers: new AxiosHeaders() }
  return { status, statusText: '', data, headers: {}, config }
}

function httpError(status: number, data: unknown): AxiosError {
  const res = response(status, data)
  return new AxiosError('request failed', 'ERR_BAD_RESPONSE', res.config, {}, res)
}

const bootstrapInput = {
  owner: FIXTURE_OWNER,
  policy: createDelegatePlan().policy,
  authorization: null,
  replaceDelegation: null,
}

describe('parseSyncNodeDelegatePlan', () => {
  it('should parse the amounts and the authorization request from a well-formed plan', () => {
    const plan = parseSyncNodeDelegatePlan(createDelegatePlanBody())

    expect(plan?.disclosure.total).toBe(5_000_000n)
    expect(plan?.authorization).toEqual({ chainId: 11155111, address: FIXTURE_DELEGATE, nonce: 3 })
  })

  it('should return null when the authorization designates another contract than the delegate', () => {
    const body = createDelegatePlanBody({
      authorization: { chainId: 11155111, address: getAddress('0x2222222222222222222222222222222222222222'), nonce: 3 },
    })

    expect(parseSyncNodeDelegatePlan(body)).toBeNull()
  })

  it('should return null when the disclosed total differs from the policy amount', () => {
    expect(parseSyncNodeDelegatePlan(createDelegatePlanBody({}, { total: '9999999' }))).toBeNull()
  })

  it('should return null for malformed input', () => {
    expect(parseSyncNodeDelegatePlan(null)).toBeNull()
    expect(parseSyncNodeDelegatePlan('plan')).toBeNull()
    expect(parseSyncNodeDelegatePlan(createDelegatePlanBody({ owner: '' }))).toBeNull()
    expect(parseSyncNodeDelegatePlan(createDelegatePlanBody({ replacesDelegation: 'not-an-address' }))).toBeNull()
  })

  it('should keep the replaced delegation so the disclosure can show it', () => {
    const current = getAddress('0x6666666666666666666666666666666666666666')

    expect(parseSyncNodeDelegatePlan(createDelegatePlanBody({ replacesDelegation: current }))?.replacesDelegation).toBe(
      current,
    )
  })
})

describe('parseSyncNodePullAuthorization', () => {
  const body = {
    token: createPullAuthorization().token,
    spender: createPullAuthorization().spender,
    source: 'PERMIT2',
    tokenDisabled: false,
    permit2: { amount: '5000000', expiration: 1_900_000_000 },
    erc2612Direct: { allowance: '0', expiration: '0' },
    pullableNow: '1000000',
    chainTimestamp: 1_800_000_000,
  }

  it('should parse a well-formed state', () => {
    expect(parseSyncNodePullAuthorization(body)).toEqual(
      expect.objectContaining({ source: 'PERMIT2', permit2Amount: 5_000_000n, erc2612Allowance: 0n, pullableNow: 1_000_000n }),
    )
    expect(
      parseSyncNodePullAuthorization({
        ...body,
        source: 'ERC20_ALLOWANCE',
        erc2612Direct: { allowance: '5000000', expiration: '1802592000' },
      }),
    ).toEqual(
      expect.objectContaining({ source: 'ERC20_ALLOWANCE', erc2612Allowance: 5_000_000n, erc2612Expiration: 1_802_592_000n }),
    )
  })

  it('should return null for an unknown source or a missing field', () => {
    expect(parseSyncNodePullAuthorization({ ...body, source: 'OTHER' })).toBeNull()
    expect(parseSyncNodePullAuthorization({ ...body, tokenDisabled: 'no' })).toBeNull()
    expect(parseSyncNodePullAuthorization({ ...body, permit2: undefined })).toBeNull()
    expect(parseSyncNodePullAuthorization({ ...body, erc2612Direct: undefined })).toBeNull()
    expect(parseSyncNodePullAuthorization({ ...body, erc2612Direct: { allowance: '-1', expiration: '0' } })).toBeNull()
  })
})

describe('isSyncNodePullAuthorizationActive', () => {
  it('should be active only for an unexpired, non-disabled Permit2 allowance', () => {
    const active = createPullAuthorization({ source: 'PERMIT2', permit2Amount: 1n, permit2Expiration: 1_900_000_000n })

    expect(isSyncNodePullAuthorizationActive(active)).toBe(true)
    expect(isSyncNodePullAuthorizationActive({ ...active, tokenDisabled: true })).toBe(false)
    expect(isSyncNodePullAuthorizationActive({ ...active, permit2Expiration: active.chainTimestamp })).toBe(false)
    expect(isSyncNodePullAuthorizationActive({ ...active, source: 'ERC20_ALLOWANCE' })).toBe(false)
  })

  it('should be active only for an unexpired, non-disabled EIP-2612 allowance to the spender', () => {
    const active = createPullAuthorization({
      source: 'ERC20_ALLOWANCE',
      erc2612Allowance: 1n,
      erc2612Expiration: 1_900_000_000n,
    })

    expect(isSyncNodePullAuthorizationActive(active)).toBe(true)
    expect(isSyncNodePullAuthorizationActive({ ...active, tokenDisabled: true })).toBe(false)
    expect(isSyncNodePullAuthorizationActive({ ...active, erc2612Allowance: 0n })).toBe(false)
    expect(isSyncNodePullAuthorizationActive({ ...active, erc2612Expiration: active.chainTimestamp })).toBe(false)
    expect(isSyncNodePullAuthorizationActive({ ...active, source: 'PERMIT2' })).toBe(false)
  })
})

describe('submitSyncNodeDelegateBootstrap', () => {
  beforeEach(() => {
    mockPost.mockReset()
  })

  it('should return CONFIRMED only when the backend reports the activation', async () => {
    mockPost.mockResolvedValueOnce(
      response(200, {
        status: 'CONFIRMED',
        hash: HASH,
        delegate: FIXTURE_DELEGATE,
        permit2Amount: '5000000',
        permit2Expiration: '1900000000',
      }),
    )

    await expect(submitSyncNodeDelegateBootstrap(bootstrapInput)).resolves.toEqual(
      expect.objectContaining({ status: 'CONFIRMED', permit2Amount: 5_000_000n }),
    )
  })

  it('should return UNKNOWN for 202, a lost connection and an unreadable success', async () => {
    mockPost.mockResolvedValueOnce(response(202, { status: 'UNKNOWN', hash: HASH, error: 'timeout' }))
    await expect(submitSyncNodeDelegateBootstrap(bootstrapInput)).resolves.toEqual(
      expect.objectContaining({ status: 'UNKNOWN', hash: HASH }),
    )

    mockPost.mockRejectedValueOnce(new AxiosError('timeout of 200000ms exceeded', 'ECONNABORTED'))
    await expect(submitSyncNodeDelegateBootstrap(bootstrapInput)).resolves.toEqual(
      expect.objectContaining({ status: 'UNKNOWN' }),
    )

    mockPost.mockResolvedValueOnce(response(200, { status: 'CONFIRMED' }))
    await expect(submitSyncNodeDelegateBootstrap(bootstrapInput)).resolves.toEqual(
      expect.objectContaining({ status: 'UNKNOWN' }),
    )
  })

  it('should surface the in-progress refusal so the caller polls instead of re-signing', async () => {
    mockPost.mockRejectedValueOnce(httpError(409, { error: 'running', code: 'BOOTSTRAP_IN_PROGRESS' }))

    const error = await submitSyncNodeDelegateBootstrap(bootstrapInput).catch((e: unknown) => e)

    expect(isBootstrapInProgressError(error)).toBe(true)
  })

  it('should reject a definite refusal with the server message', async () => {
    mockPost.mockRejectedValueOnce(httpError(401, { error: 'Authorization is not signed by the owner' }))

    await expect(submitSyncNodeDelegateBootstrap(bootstrapInput)).rejects.toThrow('not signed by the owner')
  })
})
