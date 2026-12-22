import { MaxAllowanceTransferAmount } from '@uniswap/permit2-sdk'
import {
  SEPOLIA_DATA_SYNC_CHAIN_ID,
  SEPOLIA_DATA_SYNC_NODE,
  SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI,
} from 'constants/dataSyncSepolia'
import { getPermit2Address } from 'constants/permit2'
import { createMockViemPublicClientStub } from 'test-utils/wagmiHookTestDoubles'
import {
  AllowancePermitUnusableError,
  type Permit2AllowanceState,
  planAllowancePermitSync,
  resolveSepoliaAllowancePermitSync,
  type SignedSepoliaAllowancePermit,
} from 'utils/dataSyncAllowancePermit'
import { decodeFunctionData, getAddress } from 'viem'

const CUSTOMER = getAddress('0x00000000000000000000000000000000000c0FFe')
const TOKEN = getAddress('0x000000000000000000000000000000000000dEaD')
const NOW = 1_800_000_000
const UNLIMITED = BigInt(MaxAllowanceTransferAmount.toString())

const createSignedPermit = (nonce = 3): SignedSepoliaAllowancePermit => ({
  permitSingle: {
    details: { token: TOKEN, amount: UNLIMITED, expiration: NOW + 30 * 24 * 3600, nonce },
    spender: SEPOLIA_DATA_SYNC_NODE,
    sigDeadline: BigInt(NOW + 1800),
  },
  signature: '0x1234',
})

const createAllowance = (overrides: Partial<Permit2AllowanceState> = {}): Permit2AllowanceState => ({
  amount: UNLIMITED,
  expiration: NOW + 30 * 24 * 3600,
  nonce: 4,
  ...overrides,
})

const decode = (data: `0x${string}`) => decodeFunctionData({ abi: SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI, data })

describe('planAllowancePermitSync', () => {
  it('should register and pull with the signature when its nonce is still unused', () => {
    const signed = createSignedPermit(3)

    const plan = planAllowancePermitSync({
      from: CUSTOMER,
      signed,
      requestedAmount: 10n,
      allowance: createAllowance({ amount: 0n, expiration: 0, nonce: 3 }),
      nowSeconds: NOW,
    })

    expect(plan.method).toBe('syncWithAllowancePermit')
    const decoded = decode(plan.data)
    expect(decoded.functionName).toBe('syncWithAllowancePermit')
    expect(decoded.args).toEqual([CUSTOMER, signed.permitSingle, signed.signature, 10n])
  })

  it('should fall back to pullWithAllowance when the signature was already consumed and the allowance is unlimited', () => {
    const plan = planAllowancePermitSync({
      from: CUSTOMER,
      signed: createSignedPermit(3),
      requestedAmount: 10n,
      allowance: createAllowance({ nonce: 4 }),
      nowSeconds: NOW,
    })

    expect(plan.method).toBe('pullWithAllowance')
    const decoded = decode(plan.data)
    expect(decoded.functionName).toBe('pullWithAllowance')
    expect(decoded.args).toEqual([CUSTOMER, TOKEN, 10n])
  })

  it('should fall back to pullWithAllowance when a finite remaining allowance covers the pull', () => {
    const plan = planAllowancePermitSync({
      from: CUSTOMER,
      signed: createSignedPermit(3),
      requestedAmount: 10n,
      allowance: createAllowance({ amount: 10n, nonce: 4 }),
      nowSeconds: NOW,
    })

    expect(plan.method).toBe('pullWithAllowance')
  })

  it('should still pull at the exact expiration second, which Permit2 accepts', () => {
    const plan = planAllowancePermitSync({
      from: CUSTOMER,
      signed: createSignedPermit(3),
      requestedAmount: 1n,
      allowance: createAllowance({ expiration: NOW, nonce: 4 }),
      nowSeconds: NOW,
    })

    expect(plan.method).toBe('pullWithAllowance')
  })

  it('should throw when the signature was consumed and the registered allowance has expired', () => {
    expect(() =>
      planAllowancePermitSync({
        from: CUSTOMER,
        signed: createSignedPermit(3),
        requestedAmount: 1n,
        allowance: createAllowance({ expiration: NOW - 1, nonce: 4 }),
        nowSeconds: NOW,
      }),
    ).toThrow(AllowancePermitUnusableError)
  })

  it('should throw when the signature was consumed and the finite remaining allowance is too small', () => {
    expect(() =>
      planAllowancePermitSync({
        from: CUSTOMER,
        signed: createSignedPermit(3),
        requestedAmount: 11n,
        allowance: createAllowance({ amount: 10n, nonce: 4 }),
        nowSeconds: NOW,
      }),
    ).toThrow(AllowancePermitUnusableError)
  })

  it('should throw when the signed nonce is ahead of Permit2, which Permit2 would reject', () => {
    expect(() =>
      planAllowancePermitSync({
        from: CUSTOMER,
        signed: createSignedPermit(5),
        requestedAmount: 1n,
        allowance: createAllowance({ nonce: 4 }),
        nowSeconds: NOW,
      }),
    ).toThrow(AllowancePermitUnusableError)
  })

  it('should reject a non-positive pull amount on both paths', () => {
    expect(() =>
      planAllowancePermitSync({
        from: CUSTOMER,
        signed: createSignedPermit(3),
        requestedAmount: 0n,
        allowance: createAllowance({ nonce: 3 }),
        nowSeconds: NOW,
      }),
    ).toThrow('requestedAmount must be positive')
    expect(() =>
      planAllowancePermitSync({
        from: CUSTOMER,
        signed: createSignedPermit(3),
        requestedAmount: 0n,
        allowance: createAllowance({ nonce: 4 }),
        nowSeconds: NOW,
      }),
    ).toThrow('amount must be positive')
  })
})

describe('resolveSepoliaAllowancePermitSync', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW * 1000)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should read the Permit2 allowance for (customer, token, node) and pull when the signature was front-run', async () => {
    const live = createAllowance({ nonce: 4 })
    const readContract = jest.fn().mockResolvedValue([live.amount, live.expiration, live.nonce])
    const publicClient = createMockViemPublicClientStub({ readContract })

    const plan = await resolveSepoliaAllowancePermitSync({
      publicClient,
      from: CUSTOMER,
      signed: createSignedPermit(3),
      requestedAmount: 10n,
    })

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: getPermit2Address(SEPOLIA_DATA_SYNC_CHAIN_ID),
        functionName: 'allowance',
        args: [CUSTOMER, TOKEN, SEPOLIA_DATA_SYNC_NODE],
      }),
    )
    expect(plan.method).toBe('pullWithAllowance')
  })

  it('should keep the signature path when the allowance nonce still matches', async () => {
    const readContract = jest.fn().mockResolvedValue([0n, 0, 3])
    const publicClient = createMockViemPublicClientStub({ readContract })

    const plan = await resolveSepoliaAllowancePermitSync({
      publicClient,
      from: CUSTOMER,
      signed: createSignedPermit(3),
      requestedAmount: 10n,
    })

    expect(plan.method).toBe('syncWithAllowancePermit')
  })
})
