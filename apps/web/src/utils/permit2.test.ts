import { PERMIT2_ABI } from 'constants/abis'
import { getPermit2Address, PERMIT2_CONSTANTS } from 'constants/permit2'
import type { EnhancedPermitSingle, PermitSingle, SerializablePermitSingle } from 'types/permit2'
import { isEnhancedPermitSingle, isSerializablePermitSingle } from 'types/permit2'
import { CSRF_HEADER_NAME } from 'utilities/src/csrf/names'
import {
  bigintToString,
  buildPermitSubmissionRequest,
  deserializeEnhancedPermit,
  deserializePermit,
  generatePermit,
  getCurrentTimestamp,
  getPermit2Nonce,
  normalizeAddress,
  serializePermit,
  submitPermitSignature,
  toEnhancedPermitSingle,
  toPermitSingle,
  updatePermit2Nonce,
  validateAddress,
  validateChainTime,
  validateHash,
  validateTimestamp,
  validateUint160,
  validateUint48,
} from 'utils/permit2'
import { getAddress, type Hash, type PublicClient, type WalletClient } from 'viem'

const TOKEN = getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
const SPENDER = getAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')
const OWNER = getAddress('0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC')
const CHAIN_ID = 1
const PERMIT2_ADDRESS = getPermit2Address(CHAIN_ID)

/** Exact wire fixture — mirrors backend `Permit2SerializedPermitSchema` / route tests. */
const VALID_SERIALIZED: SerializablePermitSingle = {
  details: {
    token: TOKEN,
    amount: '1000000',
    expiration: '4102444800',
    nonce: '0',
  },
  spender: SPENDER,
  sigDeadline: '4102444800',
  chainId: CHAIN_ID,
}

/** In-memory EnhancedPermitSingle — bigint fields used for EIP-712 / local math. */
const VALID_ENHANCED: EnhancedPermitSingle = {
  details: {
    token: TOKEN,
    amount: 1000000n,
    expiration: 4102444800n,
    nonce: 0n,
  },
  spender: SPENDER,
  sigDeadline: 4102444800n,
  chainId: CHAIN_ID,
}

function createPublicClientStub(stubs: {
  readContract?: PublicClient['readContract']
  getCode?: PublicClient['getCode']
  getBlockNumber?: PublicClient['getBlockNumber']
  getBlock?: PublicClient['getBlock']
}): PublicClient {
  return {
    readContract: stubs.readContract ?? jest.fn(),
    getCode: stubs.getCode ?? jest.fn(),
    getBlockNumber: stubs.getBlockNumber ?? jest.fn(),
    getBlock: stubs.getBlock ?? jest.fn(),
  } as PublicClient
}

function createWalletClientStub(
  writeContract: WalletClient['writeContract'] = jest.fn(),
): WalletClient {
  return {
    writeContract,
  } as WalletClient
}

describe('utils/permit2', () => {
  describe('getCurrentTimestamp', () => {
    beforeEach(() => {
      jest.useFakeTimers()
      jest.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should return unix seconds aligned with Date.now', () => {
      expect(getCurrentTimestamp()).toBe(BigInt(Math.floor(Date.now() / 1000)))
    })
  })

  describe('validateAddress', () => {
    it('should return a valid checksummed address', () => {
      expect(validateAddress(TOKEN, 'token')).toBe(TOKEN)
    })

    it('should throw when value is not a string', () => {
      expect(() => validateAddress(null, 'token')).toThrow('token 必须是字符串')
    })

    it('should throw when value is not a valid address', () => {
      expect(() => validateAddress('not-an-address', 'owner')).toThrow('owner 必须是有效的以太坊地址')
    })
  })

  describe('validateUint48', () => {
    it('should accept zero and MAX_UINT48', () => {
      expect(() => validateUint48(0n, 'nonce')).not.toThrow()
      expect(() => validateUint48(PERMIT2_CONSTANTS.MAX_UINT48, 'nonce')).not.toThrow()
    })

    it('should throw when value exceeds uint48 range', () => {
      expect(() => validateUint48(PERMIT2_CONSTANTS.MAX_UINT48 + 1n, 'nonce')).toThrow(
        'nonce 必须在 uint48 范围内',
      )
    })
  })

  describe('validateUint160', () => {
    it('should accept unlimited amount constant', () => {
      expect(() => validateUint160(PERMIT2_CONSTANTS.UNLIMITED_AMOUNT, 'amount')).not.toThrow()
    })

    it('should throw when value exceeds uint160 range', () => {
      expect(() => validateUint160(PERMIT2_CONSTANTS.MAX_UINT160 + 1n, 'amount')).toThrow(
        'amount 必须在 uint160 范围内',
      )
    })
  })

  describe('validateTimestamp', () => {
    beforeEach(() => {
      jest.useFakeTimers()
      jest.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should throw when timestamp is in the past', () => {
      const now = getCurrentTimestamp()
      expect(() => validateTimestamp(now - 1n, 'expiration')).toThrow('expiration 不能小于当前时间')
    })

    it('should throw when timestamp is within MIN_EXPIRATION window', () => {
      const now = getCurrentTimestamp()
      expect(() => validateTimestamp(now + BigInt(PERMIT2_CONSTANTS.MIN_EXPIRATION - 1), 'sigDeadline')).toThrow(
        `sigDeadline 必须至少比当前时间大 ${PERMIT2_CONSTANTS.MIN_EXPIRATION} 秒`,
      )
    })

    it('should pass when timestamp is far enough in the future', () => {
      const now = getCurrentTimestamp()
      expect(() =>
        validateTimestamp(now + BigInt(PERMIT2_CONSTANTS.MIN_EXPIRATION + 60), 'sigDeadline'),
      ).not.toThrow()
    })
  })

  describe('validateHash', () => {
    const txHash = '0x' + 'ab'.repeat(32) as Hash

    it('should return a valid hash', () => {
      expect(validateHash(txHash, 'txHash')).toBe(txHash)
    })

    it('should throw for invalid hash format', () => {
      expect(() => validateHash('0xzzzz', 'txHash')).toThrow('txHash 必须是有效的以太坊哈希值')
      expect(() => validateHash(undefined, 'txHash')).toThrow('txHash 必须是字符串')
    })
  })

  describe('normalizeAddress', () => {
    it('should normalize lowercase input to valid address', () => {
      expect(normalizeAddress(TOKEN.toLowerCase())).toBe(TOKEN.toLowerCase())
    })

    it('should wrap validateAddress failures', () => {
      expect(() => normalizeAddress('bad')).toThrow('无效的地址格式')
    })
  })

  describe('toPermitSingle / toEnhancedPermitSingle', () => {
    const rawPermit = {
      details: {
        token: TOKEN,
        amount: '1000',
        expiration: '4102444800',
        nonce: '2',
      },
      spender: SPENDER,
      sigDeadline: '4102444800',
    }

    it('should convert wire-format permit data to typed PermitSingle', () => {
      const permit = toPermitSingle(rawPermit)
      expect(permit.details.token).toBe(TOKEN)
      expect(permit.details.amount).toBe(1000n)
      expect(permit.details.nonce).toBe(2n)
      expect(permit.spender).toBe(SPENDER)
      expect(permit.sigDeadline).toBe(4102444800n)
    })

    it('should attach chainId in toEnhancedPermitSingle', () => {
      const enhanced = toEnhancedPermitSingle(rawPermit, CHAIN_ID)
      expect(enhanced.chainId).toBe(CHAIN_ID)
      expect(enhanced.details.amount).toBe(1000n)
    })

    it('should throw for invalid chainId', () => {
      expect(() => toEnhancedPermitSingle(rawPermit, 0)).toThrow('无效的 chainId')
    })

    it('should throw when required detail fields are missing', () => {
      expect(() => toPermitSingle({ spender: SPENDER, sigDeadline: '1' })).toThrow('无效的 PermitDetails 数据')
      expect(() => toPermitSingle({ ...rawPermit, details: { token: TOKEN } })).toThrow('缺少 amount 字段')
    })
  })

  describe('EnhancedPermitSingle ↔ SerializablePermitSingle closed loop', () => {
    it('should recognize enhanced vs wire shapes with type guards', () => {
      expect(isEnhancedPermitSingle(VALID_ENHANCED)).toBe(true)
      expect(isSerializablePermitSingle(VALID_SERIALIZED)).toBe(true)
      expect(isEnhancedPermitSingle(VALID_SERIALIZED)).toBe(false)
      expect(isSerializablePermitSingle(VALID_ENHANCED)).toBe(false)
    })

    it('should serialize EnhancedPermitSingle to backend wire strings (no bigint)', () => {
      const wire = serializePermit(VALID_ENHANCED)
      expect(wire).toEqual(VALID_SERIALIZED)
      expect(typeof wire.details.amount).toBe('string')
      expect(typeof wire.details.expiration).toBe('string')
      expect(typeof wire.details.nonce).toBe('string')
      expect(typeof wire.sigDeadline).toBe('string')
      expect(wire.chainId).toBe(CHAIN_ID)
      expect(JSON.parse(JSON.stringify(wire))).toEqual(VALID_SERIALIZED)
    })

    it('should restore EnhancedPermitSingle from wire via deserializeEnhancedPermit', () => {
      expect(deserializeEnhancedPermit(VALID_SERIALIZED)).toEqual(VALID_ENHANCED)
      expect(deserializeEnhancedPermit(VALID_SERIALIZED, CHAIN_ID)).toEqual(VALID_ENHANCED)
    })

    it('should reject chainId mismatch between wire and override', () => {
      expect(() => deserializeEnhancedPermit(VALID_SERIALIZED, 8453)).toThrow(
        'permitData.chainId must match top-level chainId',
      )
    })

    it('should build submission request matching submitPermit2 / backend schema', () => {
      const signature = ('0x' + 'cd'.repeat(65)) as Hash
      const request = buildPermitSubmissionRequest(signature, VALID_ENHANCED, OWNER)

      expect(request).toEqual({
        signature,
        permitData: VALID_SERIALIZED,
        from: OWNER,
        chainId: CHAIN_ID,
      })
      // Same nested permitData shape production `submitPermit2` posts.
      expect(request.permitData).toEqual({
        details: {
          token: TOKEN,
          amount: '1000000',
          expiration: '4102444800',
          nonce: '0',
        },
        spender: SPENDER,
        sigDeadline: '4102444800',
        chainId: CHAIN_ID,
      })
    })
  })

  describe('serializePermit / deserializePermit', () => {
    it('should round-trip PermitSingle through JSON-safe strings', () => {
      const permit = toPermitSingle(VALID_SERIALIZED)
      const serialized = serializePermit(permit)
      expect(serialized).toEqual(VALID_SERIALIZED)
      expect(deserializePermit(serialized)).toEqual(permit)
    })

    it('should preserve chainId for EnhancedPermitSingle', () => {
      expect(serializePermit(VALID_ENHANCED).chainId).toBe(CHAIN_ID)
    })

    it('should throw on invalid serialized payload', () => {
      expect(() => deserializePermit(null)).toThrow('无效的序列化数据')
      expect(() => deserializePermit({ spender: SPENDER, sigDeadline: '1' })).toThrow('无效的 details 字段')
    })
  })

  describe('generatePermit', () => {
    beforeEach(() => {
      jest.useFakeTimers()
      jest.setSystemTime(new Date('2026-01-15T12:00:00.000Z'))
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should build EnhancedPermitSingle with default expiration windows', () => {
      const now = getCurrentTimestamp()
      const permit = generatePermit(TOKEN, SPENDER, 500n, { chainId: CHAIN_ID })

      expect(permit.chainId).toBe(CHAIN_ID)
      expect(permit.details.token).toBe(TOKEN)
      expect(permit.details.amount).toBe(500n)
      expect(permit.details.nonce).toBe(0n)
      expect(permit.details.expiration).toBe(now + BigInt(PERMIT2_CONSTANTS.DEFAULT_EXPIRATION))
      expect(permit.sigDeadline).toBe(now + BigInt(PERMIT2_CONSTANTS.DEFAULT_SIG_DEADLINE))
    })

    it('should honor custom nonce and deadline options', () => {
      const now = getCurrentTimestamp()
      const permit = generatePermit(TOKEN, SPENDER, 1n, {
        chainId: CHAIN_ID,
        nonce: 7n,
        expirationSeconds: 3600,
        sigDeadlineSeconds: 120,
      })

      expect(permit.details.nonce).toBe(7n)
      expect(permit.details.expiration).toBe(now + 3600n)
      expect(permit.sigDeadline).toBe(now + 120n)
    })
  })

  describe('bigintToString', () => {
    it('should stringify bigint values', () => {
      expect(bigintToString(42n)).toBe('42')
    })
  })

  describe('getPermit2Nonce', () => {
    it('should read nonce from Permit2 allowance on the canonical address', async () => {
      const readContract = jest.fn().mockResolvedValue({ amount: 0n, expiration: 0n, nonce: 5 })

      const publicClient = createPublicClientStub({ readContract })
      const nonce = await getPermit2Nonce(publicClient, OWNER, TOKEN, SPENDER, CHAIN_ID)

      expect(nonce).toBe(5n)
      expect(readContract).toHaveBeenCalledWith({
        address: PERMIT2_ADDRESS,
        abi: PERMIT2_ABI,
        functionName: 'allowance',
        args: [OWNER, TOKEN, SPENDER],
      })
    })

    it('should return 0 when readContract fails', async () => {
      const readContract = jest.fn().mockRejectedValue(new Error('RPC unavailable'))
      const publicClient = createPublicClientStub({ readContract })

      await expect(getPermit2Nonce(publicClient, OWNER, TOKEN, SPENDER, CHAIN_ID)).resolves.toBe(0n)
    })
  })

  describe('updatePermit2Nonce', () => {
    it('should no-op when on-chain nonce is already at or above target', async () => {
      const readContract = jest.fn().mockResolvedValue({ amount: 0n, expiration: 0n, nonce: 3 })
      const writeContract = jest.fn()
      const publicClient = createPublicClientStub({ readContract })
      const walletClient = createWalletClientStub(writeContract)

      await updatePermit2Nonce(publicClient, walletClient, OWNER, TOKEN, SPENDER, 2n, CHAIN_ID)

      expect(writeContract).not.toHaveBeenCalled()
    })

    it('should throw when Permit2 bytecode is missing on chain', async () => {
      const readContract = jest.fn().mockResolvedValue({ amount: 0n, expiration: 0n, nonce: 0 })
      const getCode = jest.fn().mockResolvedValue('0x')
      const writeContract = jest.fn()
      const publicClient = createPublicClientStub({ readContract, getCode })
      const walletClient = createWalletClientStub(writeContract)

      await expect(
        updatePermit2Nonce(publicClient, walletClient, OWNER, TOKEN, SPENDER, 1n, CHAIN_ID),
      ).rejects.toThrow('Permit2 合约未部署')
      expect(writeContract).not.toHaveBeenCalled()
    })

    it('should invalidate nonces when bytecode exists and target nonce is ahead', async () => {
      const readContract = jest.fn().mockResolvedValue({ amount: 0n, expiration: 0n, nonce: 0 })
      const getCode = jest.fn().mockResolvedValue('0x608060405234801561001057600080fd5b50')
      const writeContract = jest.fn().mockResolvedValue('0xdeadbeef')
      const publicClient = createPublicClientStub({ readContract, getCode })
      const walletClient = createWalletClientStub(writeContract)

      await updatePermit2Nonce(publicClient, walletClient, OWNER, TOKEN, SPENDER, 1n, CHAIN_ID)

      expect(getCode).toHaveBeenCalledWith({ address: PERMIT2_ADDRESS })
      expect(writeContract).toHaveBeenCalledWith({
        address: PERMIT2_ADDRESS,
        abi: PERMIT2_ABI,
        functionName: 'invalidateNonces',
        args: [TOKEN, SPENDER, 1],
        chain: null,
        account: OWNER,
      })
    })
  })

  describe('submitPermitSignature', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>

    beforeEach(() => {
      fetchSpy = jest.spyOn(globalThis, 'fetch')
    })

    afterEach(() => {
      fetchSpy.mockRestore()
    })

    it('should POST exact SerializablePermitSingle wire body (no bigint)', async () => {
      const signature = ('0x' + 'cd'.repeat(65)) as Hash
      const request = buildPermitSubmissionRequest(signature, VALID_ENHANCED, OWNER)
      const csrfToken = 'csrf-test-token'
      const expectedBody = JSON.stringify({
        signature,
        permitData: VALID_SERIALIZED,
        from: OWNER,
        chainId: CHAIN_ID,
      })

      fetchSpy.mockResolvedValue(
        new Response(JSON.stringify({ txHash: '0x' + 'ef'.repeat(32), status: 'success' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

      const result = await submitPermitSignature(request, csrfToken)

      expect(fetchSpy).toHaveBeenCalledWith('/api/permit2/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [CSRF_HEADER_NAME]: csrfToken,
        },
        body: expectedBody,
      })
      expect(JSON.parse(expectedBody).permitData).toEqual(VALID_SERIALIZED)
      expect(result.status).toBe('success')
      expect(result.txHash).toBe(('0x' + 'ef'.repeat(32)) as Hash)
      expect(typeof result.processedAt).toBe('number')
    })

    it('should throw when backend responds non-ok', async () => {
      fetchSpy.mockResolvedValue(new Response('bad', { status: 500 }))

      await expect(
        submitPermitSignature(
          buildPermitSubmissionRequest(('0x' + '11'.repeat(65)) as Hash, VALID_ENHANCED, OWNER),
          'csrf',
        ),
      ).rejects.toThrow('提交失败')
    })
  })

  describe('validateChainTime', () => {
    it('should return true when block timestamp is before sigDeadline', async () => {
      const permit: PermitSingle = {
        details: {
          token: TOKEN,
          amount: 1n,
          expiration: 9999999999n,
          nonce: 0n,
        },
        spender: SPENDER,
        sigDeadline: 2000n,
      }
      const getBlockNumber = jest.fn().mockResolvedValue(100n)
      const getBlock = jest.fn().mockResolvedValue({ timestamp: 1500n })
      const publicClient = createPublicClientStub({ getBlockNumber, getBlock })

      await expect(validateChainTime(permit, publicClient)).resolves.toBe(true)
      expect(getBlock).toHaveBeenCalledWith({ blockNumber: 100n })
    })

    it('should return false when block timestamp exceeds sigDeadline', async () => {
      const permit: PermitSingle = {
        details: {
          token: TOKEN,
          amount: 1n,
          expiration: 9999999999n,
          nonce: 0n,
        },
        spender: SPENDER,
        sigDeadline: 1000n,
      }
      const getBlockNumber = jest.fn().mockResolvedValue(50n)
      const getBlock = jest.fn().mockResolvedValue({ timestamp: 2000n })
      const publicClient = createPublicClientStub({ getBlockNumber, getBlock })

      await expect(validateChainTime(permit, publicClient)).resolves.toBe(false)
    })
  })
})
