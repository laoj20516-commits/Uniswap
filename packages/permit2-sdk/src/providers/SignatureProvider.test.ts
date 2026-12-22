import { describe, expect, it, beforeEach, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { BaseProvider } from '@ethersproject/providers'
import type { Block, BlockTag } from '@ethersproject/providers'
import { SignatureProvider } from './SignatureProvider'
import { PermitTransferFrom, PermitBatchTransferFrom } from '../signatureTransfer'

/**
 * Local closed-loop coverage for SignatureProvider RPC methods.
 * Upstream Uniswap/sdks hits a live fork (FORK_URL / localhost:8545); here we stub
 * Permit2.nonceBitmap + provider.getBlock so the same behaviors run offline.
 */

const mockNonceBitmap = jest.fn<(owner: string, wordPos: BigNumber) => Promise<BigNumber>>()

jest.mock('@ethersproject/contracts', () => {
  const actual = jest.requireActual('@ethersproject/contracts') as typeof import('@ethersproject/contracts')
  return {
    ...actual,
    Contract: jest.fn().mockImplementation(() => ({
      nonceBitmap: (owner: string, wordPos: BigNumber) => mockNonceBitmap(owner, wordPos),
    })),
  }
})

const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
const OWNER = '0x1234567890123456789012345678901234567890'
const SPENDER = '0x0987654321098765432109876543210987654321'
const TOKEN = '0xA0b86a33E6441b8C4C8C8C8C8C8C8C8C8C8C8C8C'
/** Mainnet-observed used nonce from upstream SignatureProvider tests */
const KNOWN_USED_NONCE = BigNumber.from(
  '1993349591429988950323706171037443285812821323100932422320925456272859199745'
)
const KNOWN_SWAPPER = '0xa7152Fad7467857dC2D4060FEcaAdf9f6B8227d3'

const BLOCK_TIMESTAMP = 1_700_000_000

/** Minimal ethers Provider: only `getBlock('latest').timestamp` is used by SignatureProvider. */
class TimestampProvider extends BaseProvider {
  readonly getBlockCalls: BlockTag[] = []

  constructor(private readonly blockTimestamp: number) {
    super({ name: 'test', chainId: 1 })
  }

  async detectNetwork() {
    return this.network
  }

  async getBlock(blockTag: BlockTag): Promise<Block> {
    this.getBlockCalls.push(blockTag)
    return {
      hash: `0x${'11'.repeat(32)}`,
      parentHash: `0x${'00'.repeat(32)}`,
      number: 1,
      timestamp: this.blockTimestamp,
      nonce: '0x0',
      difficulty: 0,
      _difficulty: BigNumber.from(0),
      gasLimit: BigNumber.from(0),
      gasUsed: BigNumber.from(0),
      miner: OWNER,
      extraData: '0x',
      transactions: [],
    }
  }
}

/** Bitmap with only `bitPos` set (0–255). */
function bitmapWithBit(bitPos: number): BigNumber {
  return BigNumber.from(1).shl(bitPos)
}

describe('SignatureProvider', () => {
  describe('isBitSet', () => {
    it('should check if a specific bit is set in a bitmap', () => {
      const bitmap = BigNumber.from('0x0000000000000000000000000000000000000000000000000000000000000001')

      expect(SignatureProvider.isBitSet(bitmap, 0)).toBe(true)
      expect(SignatureProvider.isBitSet(bitmap, 1)).toBe(false)
    })

    it('should handle different bit positions', () => {
      const bitmap = BigNumber.from('0x00000000000000000000000000000000000000000000000000000000000000FF')

      for (let i = 0; i < 8; i++) {
        expect(SignatureProvider.isBitSet(bitmap, i)).toBe(true)
      }
      for (let i = 8; i < 16; i++) {
        expect(SignatureProvider.isBitSet(bitmap, i)).toBe(false)
      }
    })

    it('should throw error for invalid bit positions', () => {
      const bitmap = BigNumber.from(0)

      expect(() => SignatureProvider.isBitSet(bitmap, -1)).toThrow('BIT_POSITION_OUT_OF_RANGE')
      expect(() => SignatureProvider.isBitSet(bitmap, 256)).toThrow('BIT_POSITION_OUT_OF_RANGE')
    })
  })

  describe('getNoncePositions', () => {
    it('should calculate correct word and bit positions', () => {
      const nonce = BigNumber.from(123)
      const positions = SignatureProvider.getNoncePositions(nonce)

      expect(positions.wordPos.eq(BigNumber.from(0))).toBe(true)
      expect(positions.bitPos).toBe(123)
    })

    it('should handle nonces that span multiple words', () => {
      const nonce = BigNumber.from(300)
      const positions = SignatureProvider.getNoncePositions(nonce)

      expect(positions.wordPos.eq(BigNumber.from(1))).toBe(true)
      expect(positions.bitPos).toBe(44)
    })
  })

  describe('RPC-backed methods (mocked Permit2 + block)', () => {
    let signatureProvider: SignatureProvider
    let provider: TimestampProvider

    beforeEach(() => {
      mockNonceBitmap.mockReset()
      mockNonceBitmap.mockResolvedValue(BigNumber.from(0))

      provider = new TimestampProvider(BLOCK_TIMESTAMP)
      signatureProvider = new SignatureProvider(provider, PERMIT2_ADDRESS)
    })

    describe('isNonceUsed', () => {
      it('should return false when the nonce bit is unset', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const isUsed = await signatureProvider.isNonceUsed(OWNER, BigNumber.from(123))
        expect(isUsed).toBe(false)
        expect(mockNonceBitmap).toHaveBeenCalled()
      })

      it('should return true when the nonce bit is set', async () => {
        const nonce = BigNumber.from(123)
        const { bitPos } = SignatureProvider.getNoncePositions(nonce)
        mockNonceBitmap.mockResolvedValue(bitmapWithBit(bitPos))

        expect(await signatureProvider.isNonceUsed(OWNER, nonce)).toBe(true)
      })

      it('should handle different nonce word boundaries', async () => {
        for (const nonce of [0, 255, 256, 1000, 10000]) {
          mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
          expect(await signatureProvider.isNonceUsed(OWNER, nonce)).toBe(false)
        }
      })

      it('should detect known used nonce when bitmap has the corresponding bit', async () => {
        const { wordPos, bitPos } = SignatureProvider.getNoncePositions(KNOWN_USED_NONCE)
        mockNonceBitmap.mockImplementation(async (owner, requestedWord) => {
          if (owner.toLowerCase() === KNOWN_SWAPPER.toLowerCase() && requestedWord.eq(wordPos)) {
            return bitmapWithBit(bitPos)
          }
          return BigNumber.from(0)
        })

        expect(await signatureProvider.isNonceUsed(KNOWN_SWAPPER, KNOWN_USED_NONCE)).toBe(true)
      })

      it('should return false for unused nonce when bitmap is empty', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const unusedNonce = BigNumber.from(1234567890)
        const swapper = '0x54539967a06Fc0E3C3ED0ee320Eb67362D13C5fF'

        expect(await signatureProvider.isNonceUsed(swapper, unusedNonce)).toBe(false)
      })
    })

    describe('isExpired', () => {
      it('should return false for a future deadline and true for a past deadline', async () => {
        const futureDeadline = BigNumber.from(BLOCK_TIMESTAMP + 3600)
        const pastDeadline = BigNumber.from(BLOCK_TIMESTAMP - 3600)

        expect(await signatureProvider.isExpired(futureDeadline)).toBe(false)
        expect(await signatureProvider.isExpired(pastDeadline)).toBe(true)
        expect(provider.getBlockCalls).toContain('latest')
      })
    })

    describe('isPermitValid', () => {
      it('should return true for a non-expired permit with unused nonce', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce: BigNumber.from(123),
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        expect(await signatureProvider.isPermitValid(permit, OWNER)).toBe(true)
      })

      it('should return false for expired permits', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce: BigNumber.from(123),
          deadline: BigNumber.from(BLOCK_TIMESTAMP - 3600),
        }

        expect(await signatureProvider.isPermitValid(permit, OWNER)).toBe(false)
      })

      it('should return false when the permit nonce is already used', async () => {
        const nonce = BigNumber.from(123)
        const { bitPos } = SignatureProvider.getNoncePositions(nonce)
        mockNonceBitmap.mockResolvedValue(bitmapWithBit(bitPos))

        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce,
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        expect(await signatureProvider.isPermitValid(permit, OWNER)).toBe(false)
      })

      it('should validate a batch permit the same way', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const permit: PermitBatchTransferFrom = {
          permitted: [
            { token: TOKEN, amount: BigNumber.from(1000000) },
            { token: '0xB0b86a33E6441b8C4C8C8C8C8C8C8C8C8C8C8C8C', amount: BigNumber.from(2000000) },
          ],
          spender: SPENDER,
          nonce: BigNumber.from(456),
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        expect(await signatureProvider.isPermitValid(permit, OWNER)).toBe(true)
      })
    })

    describe('validatePermit', () => {
      it('should return detailed validation results', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce: BigNumber.from(123),
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        const result = await signatureProvider.validatePermit(permit, OWNER)

        expect(result).toEqual({ isUsed: false, isExpired: false, isValid: true })
      })

      it("should report a used nonce from the signer's bitmap even when the spender's bitmap is empty", async () => {
        const nonce = BigNumber.from(123)
        const { wordPos, bitPos } = SignatureProvider.getNoncePositions(nonce)
        mockNonceBitmap.mockImplementation(async (owner, requestedWord) =>
          owner === OWNER && requestedWord.eq(wordPos) ? bitmapWithBit(bitPos) : BigNumber.from(0)
        )
        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce,
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        const result = await signatureProvider.validatePermit(permit, OWNER)

        expect(result).toEqual({ isUsed: true, isExpired: false, isValid: false })
        expect(mockNonceBitmap.mock.calls.map(([owner]) => owner)).toEqual([OWNER])
      })

      it("should treat a permit as valid when only the spender's bitmap has the nonce bit set", async () => {
        const nonce = BigNumber.from(123)
        const { wordPos, bitPos } = SignatureProvider.getNoncePositions(nonce)
        mockNonceBitmap.mockImplementation(async (owner, requestedWord) =>
          owner === SPENDER && requestedWord.eq(wordPos) ? bitmapWithBit(bitPos) : BigNumber.from(0)
        )
        const permit: PermitBatchTransferFrom = {
          permitted: [{ token: TOKEN, amount: BigNumber.from(1000000) }],
          spender: SPENDER,
          nonce,
          deadline: BigNumber.from(BLOCK_TIMESTAMP + 3600),
        }

        expect(await signatureProvider.isPermitValid(permit, OWNER)).toBe(true)
      })
    })

    describe('getNonceBitmap', () => {
      it('should return the bitmap from Permit2', async () => {
        const expected = BigNumber.from(42)
        mockNonceBitmap.mockResolvedValue(expected)

        const bitmap = await signatureProvider.getNonceBitmap(OWNER, BigNumber.from(0))
        expect(bitmap.eq(expected)).toBe(true)
      })
    })

    describe('batchCheckNonces', () => {
      it('should check multiple nonces and reuse word fetches', async () => {
        // word 0: bits 1 and 2 set; word 1: empty
        mockNonceBitmap.mockImplementation(async (_owner, wordPos) => {
          if (wordPos.eq(0)) {
            return bitmapWithBit(1).or(bitmapWithBit(2))
          }
          return BigNumber.from(0)
        })

        const nonces = [BigNumber.from(1), BigNumber.from(2), BigNumber.from(256), BigNumber.from(257)]
        const results = await signatureProvider.batchCheckNonces(OWNER, nonces)

        expect(results).toEqual([true, true, false, false])
        // two unique words → two contract reads
        expect(mockNonceBitmap.mock.calls.length).toBe(2)
      })

      it('should mark the known used nonce true in a batch', async () => {
        const { wordPos, bitPos } = SignatureProvider.getNoncePositions(KNOWN_USED_NONCE)
        mockNonceBitmap.mockImplementation(async (owner, requestedWord) => {
          if (owner.toLowerCase() === KNOWN_SWAPPER.toLowerCase() && requestedWord.eq(wordPos)) {
            return bitmapWithBit(bitPos)
          }
          return BigNumber.from(0)
        })

        const results = await signatureProvider.batchCheckNonces(KNOWN_SWAPPER, [
          KNOWN_USED_NONCE,
          BigNumber.from(1234567890),
          BigNumber.from(9876543210),
        ])

        expect(results[0]).toBe(true)
        expect(results[1]).toBe(false)
        expect(results[2]).toBe(false)
      })
    })

    describe('getCurrentTimestamp', () => {
      it('should return the latest block timestamp', async () => {
        const timestamp = await signatureProvider.getCurrentTimestamp()
        expect(timestamp).toBe(BLOCK_TIMESTAMP)
        expect(provider.getBlockCalls).toEqual(['latest'])
      })
    })

    describe('integration', () => {
      it('should keep isPermitValid consistent with isNonceUsed and isExpired', async () => {
        mockNonceBitmap.mockResolvedValue(BigNumber.from(0))
        const nonce = BigNumber.from(789)
        const deadline = BigNumber.from(BLOCK_TIMESTAMP + 7200)
        const permit: PermitTransferFrom = {
          permitted: { token: TOKEN, amount: BigNumber.from(1000000) },
          spender: SPENDER,
          nonce,
          deadline,
        }

        const isNonceUsed = await signatureProvider.isNonceUsed(OWNER, nonce)
        const isExpired = await signatureProvider.isExpired(deadline)
        const isValid = await signatureProvider.isPermitValid(permit, OWNER)

        expect(isValid).toBe(!isNonceUsed && !isExpired)
      })

      it('should match individual isNonceUsed results in batchCheckNonces', async () => {
        mockNonceBitmap.mockImplementation(async (_owner, wordPos) => {
          if (wordPos.eq(0)) {
            return bitmapWithBit(1)
          }
          return BigNumber.from(0)
        })

        const nonces = [BigNumber.from(1), BigNumber.from(2), BigNumber.from(256)]
        const individual = await Promise.all(nonces.map((n) => signatureProvider.isNonceUsed(OWNER, n)))
        const batch = await signatureProvider.batchCheckNonces(OWNER, nonces)

        expect(batch).toEqual(individual)
      })
    })
  })
})
