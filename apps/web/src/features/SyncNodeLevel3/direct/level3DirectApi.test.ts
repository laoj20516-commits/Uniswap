import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import {
  LEVEL3_FIXTURE_CHAIN_ID,
  LEVEL3_FIXTURE_CONTROLLER,
  createLevel3DirectPlan,
  createSponsoredLevel3DirectRecord,
  toLevel3DirectWire,
} from 'features/SyncNodeLevel3/direct/level3Direct.fixtures'
import {
  Level3DirectApiError,
  fetchLevel3DirectConfig,
  parseLevel3DirectRecord,
  planLevel3Direct,
  submitLevel3Direct,
} from 'features/SyncNodeLevel3/direct/level3DirectApi'
import api from 'utils/api'
import { getAddress } from 'viem'

jest.mock('utils/api', () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn() },
}))

const mockPost = jest.mocked(api.post)
const mockGet = jest.mocked(api.get)

function response(status: number, data: unknown): AxiosResponse {
  return { status, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } }
}
function httpError(status: number, data: unknown): AxiosError {
  const res = response(status, data)
  return new AxiosError('request failed', 'ERR_BAD_RESPONSE', res.config, {}, res)
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
/** Copy of the wire record with one nested field replaced. */
function mutate(path: string[], value: unknown): unknown {
  const wire = toLevel3DirectWire(createSponsoredLevel3DirectRecord())
  let cursor: unknown = wire
  for (const key of path.slice(0, -1)) {
    cursor = isObject(cursor) ? cursor[key] : undefined
  }
  const last = path[path.length - 1]
  if (isObject(cursor) && last !== undefined) {
    cursor[last] = value
  }
  return wire
}

const BINDING = {
  controller: LEVEL3_FIXTURE_CONTROLLER,
  chainId: LEVEL3_FIXTURE_CHAIN_ID,
  planId: createLevel3DirectPlan().planId,
  planHash: createLevel3DirectPlan().planHash,
}

afterEach(() => {
  jest.resetAllMocks()
})

describe('parseLevel3DirectRecord', () => {
  it('should round-trip a sponsored record from its wire shape', () => {
    const record = createSponsoredLevel3DirectRecord(createLevel3DirectPlan({ reset: true }))
    expect(parseLevel3DirectRecord(toLevel3DirectWire(record))).toEqual(record)
  })

  it('should flag an operation that deploys the account', () => {
    const wire = mutate(['operation', 'deployment'], {
      factory: LEVEL3_FIXTURE_CONTROLLER,
      factoryData: '0x',
    })
    expect(parseLevel3DirectRecord(wire)?.operation?.deploysAccount).toBe(true)
  })

  it.each<[string, string[], unknown]>([
    ['an unknown state', ['state'], 'CONSUMED'],
    ['a fractional amount', ['plan', 'approvedAmount'], '1.5'],
    ['a negative amount', ['plan', 'policy', 'lifetimeBudget'], '-1'],
    ['a numeric amount', ['plan', 'nonce'], 7],
    ['a malformed address', ['plan', 'executionAccount'], '0x1234'],
    ['a short plan hash', ['plan', 'planHash'], '0xabcd'],
    ['an unknown policy mode', ['plan', 'policy', 'mode'], 'ONCE'],
    ['a call without data', ['plan', 'calls', '0', 'data'], undefined],
    ['an operation missing a gas field', ['operation', 'callGasLimit'], undefined],
    ['a malformed userOpHash', ['userOpHash'], '0x12'],
    ['a missing paymaster binding', ['plan', 'binding', 'paymaster'], undefined],
  ])('should return null for %s', (_name, path, value) => {
    expect(parseLevel3DirectRecord(mutate(path, value))).toBeNull()
  })
})

describe('Level 3 Direct API client', () => {
  it('should post the controller to the plan route and return the parsed record', async () => {
    const record = { ...createSponsoredLevel3DirectRecord(), state: 'ISSUED' as const }
    mockPost.mockResolvedValueOnce(response(200, toLevel3DirectWire(record)))

    await expect(
      planLevel3Direct({ controller: LEVEL3_FIXTURE_CONTROLLER, chainId: LEVEL3_FIXTURE_CHAIN_ID }),
    ).resolves.toEqual(record)
    expect(mockPost).toHaveBeenCalledWith('/api/syncnode/level3/direct/plan', {
      controller: LEVEL3_FIXTURE_CONTROLLER,
      chainId: LEVEL3_FIXTURE_CHAIN_ID,
    })
  })

  it('should refuse a plan issued for another controller', async () => {
    mockPost.mockResolvedValueOnce(
      response(200, toLevel3DirectWire(createSponsoredLevel3DirectRecord())),
    )
    await expect(
      planLevel3Direct({
        controller: getAddress('0x9999999999999999999999999999999999999999'),
        chainId: LEVEL3_FIXTURE_CHAIN_ID,
      }),
    ).rejects.toThrow('another wallet or chain')
  })

  it('should refuse a malformed answer', async () => {
    mockPost.mockResolvedValueOnce(response(200, { state: 'ISSUED' }))
    await expect(
      planLevel3Direct({ controller: LEVEL3_FIXTURE_CONTROLLER, chainId: LEVEL3_FIXTURE_CHAIN_ID }),
    ).rejects.toThrow('malformed')
  })

  it('should keep the request ID of a refused request', async () => {
    mockPost.mockRejectedValueOnce(
      httpError(409, {
        requestId: 'req-1',
        error: 'LEVEL3_DIRECT4337_REFUSED',
        message: 'could not proceed',
      }),
    )
    const error = await planLevel3Direct({
      controller: LEVEL3_FIXTURE_CONTROLLER,
      chainId: LEVEL3_FIXTURE_CHAIN_ID,
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Level3DirectApiError)
    expect(error).toMatchObject({ status: 409, requestId: 'req-1' })
  })

  it('should report UNKNOWN when the proxy answers 202 to a submit', async () => {
    mockPost.mockResolvedValueOnce(response(202, { status: 'UNKNOWN' }))
    await expect(
      submitLevel3Direct({ ...BINDING, signature: `0x${'11'.repeat(65)}` }),
    ).resolves.toEqual({ kind: 'unknown' })
  })

  it('should treat a failing config read as disabled', async () => {
    mockGet.mockRejectedValueOnce(httpError(500, {}))
    await expect(fetchLevel3DirectConfig()).resolves.toEqual({ enabled: false })
  })
})
