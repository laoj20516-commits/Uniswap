import { Signer } from '@ethersproject/abstract-signer'
import { JsonRpcProvider } from '@ethersproject/providers'
import nock from 'nock'
import {
  buildFlashbotsProtectRpcUrl,
  FLASHBOTS_RPC_URL,
  FlashbotsRpcProvider,
  validateFlashbotsMevRefunds,
} from 'uniswap/src/features/providers/FlashbotsRpcProvider'

const testAddress = '0xF570F45f598fD48AF83FABD692629a2caFe899ec'

const FLASHBOTS_ORIGIN = 'https://rpc.flashbots.net'

/** Flashbots Protect Fast path is `/fast` with query string (e.g. `originId`, optional `refund`). */
function isFlashbotsFastPath(uri: string): boolean {
  return uri === '/fast' || uri.startsWith('/fast?')
}

type FlashbotsProtectRpcNockMode = {
  ethGetTransactionCount: 'success' | 'error'
  /** When set, asserts `x-flashbots-signature` on `eth_getTransactionCount` requests. */
  expectSignatureHeader?: string
}

/**
 * HTTP-level stub for `rpc.flashbots.net` JSON-RPC POSTs. Uses real `@ethersproject/web` `fetchJson`
 * (no `jest.spyOn` on `fetchJson`); nock intercepts Node `https` before it leaves the process.
 */
function installFlashbotsProtectRpcNock(mode: FlashbotsProtectRpcNockMode): nock.Scope {
  return nock(FLASHBOTS_ORIGIN)
    .persist()
    .post(isFlashbotsFastPath)
    .reply(
      200,
      function (
        this: nock.ReplyFnContext,
        _uri: string,
        requestBody: string | Record<string, unknown>,
      ) {
        const body = (typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody) as {
          method: string
          id: number
        }
        if (body.method === 'eth_chainId') {
          return { jsonrpc: '2.0', id: body.id, result: '0x1' }
        }
        if (body.method === 'eth_getTransactionCount') {
          if (mode.expectSignatureHeader !== undefined) {
            const h = this.req.headers['x-flashbots-signature']
            expect(h).toBe(mode.expectSignatureHeader)
          }
          if (mode.ethGetTransactionCount === 'error') {
            return { jsonrpc: '2.0', id: body.id, error: { message: 'Test error', code: 123 } }
          }
          return { jsonrpc: '2.0', id: body.id, result: '0x3' }
        }
        throw new Error(`unexpected JSON-RPC method in nock: ${body.method}`)
      },
    )
}

describe('FlashbotsRpcProvider', () => {
  let mockSigner: jest.Mocked<Signer>
  let provider: FlashbotsRpcProvider

  beforeEach(() => {
    nock.cleanAll()
    mockSigner = {
      getAddress: jest.fn().mockResolvedValue(testAddress),
      signMessage: jest.fn().mockResolvedValue('0xsignature'),
    } as unknown as jest.Mocked<Signer>
    // Fixed chain id avoids JsonRpcProvider's initial async `detectNetwork` bootstrap (saves timers + duplicate work).
    provider = new FlashbotsRpcProvider(
      { signer: mockSigner, address: testAddress },
      undefined,
      undefined,
      1,
    )
  })

  afterEach(() => {
    nock.cleanAll()
    jest.clearAllMocks()
    jest.restoreAllMocks()
  })

  describe('getTransactionCount', () => {
    jest.setTimeout(30_000)

    beforeAll(() => {
      nock.disableNetConnect()
    })

    afterAll(() => {
      nock.enableNetConnect()
    })

    it('should use super.getTransactionCount for non-pending blocks', async () => {
      const superGetTransactionCount = jest.spyOn(JsonRpcProvider.prototype, 'getTransactionCount')
      superGetTransactionCount.mockResolvedValue(5)

      const result = await provider.getTransactionCount(testAddress, 'latest')

      expect(result).toBe(5)
      expect(superGetTransactionCount).toHaveBeenCalledWith(testAddress, 'latest')
    })

    it('should use super.getTransactionCount for other addresses', async () => {
      const superGetTransactionCount = jest.spyOn(JsonRpcProvider.prototype, 'getTransactionCount')
      superGetTransactionCount.mockResolvedValue(11)

      const result = await provider.getTransactionCount(
        '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
        'latest',
      )

      expect(result).toBe(11)
      expect(superGetTransactionCount).toHaveBeenCalledWith(
        '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
        'latest',
      )
    })

    it('should use authenticated request for pending blocks', async () => {
      installFlashbotsProtectRpcNock({
        ethGetTransactionCount: 'success',
        expectSignatureHeader: `${testAddress}:0xsignature`,
      })

      const result = await provider.getTransactionCount(testAddress, 'pending')

      expect(result).toBe(3)
      expect(mockSigner.signMessage).toHaveBeenCalled()
    })

    it('should throw an error if the response contains an error', async () => {
      installFlashbotsProtectRpcNock({
        ethGetTransactionCount: 'error',
      })

      await expect(provider.getTransactionCount(testAddress, 'pending')).rejects.toThrow(
        'Test error',
      )
    })
  })
})

describe('buildFlashbotsProtectRpcUrl', () => {
  it('should default to fast URL with originId uniswapwallet', () => {
    const url = buildFlashbotsProtectRpcUrl()
    expect(url).toBe(FLASHBOTS_RPC_URL)
    expect(url).toMatch(/\/fast\?/)
    expect(url).toContain('originId=uniswapwallet')
  })

  it('should allow custom originId', () => {
    expect(buildFlashbotsProtectRpcUrl({ originId: 'myapp' })).toContain('originId=myapp')
  })

  it('should append repeated hint and builder params', () => {
    const url = buildFlashbotsProtectRpcUrl({
      hints: ['hash', 'contract_address'],
      builders: ['Titan', 'flashbots'],
    })
    expect(url).toContain('hint=hash')
    expect(url).toContain('hint=contract_address')
    expect(url).toContain('builder=Titan')
    expect(url).toContain('builder=flashbots')
  })

  it('should set useMempool, mempoolRpc, canRevert, blockRange, auctionTimeout', () => {
    const url = buildFlashbotsProtectRpcUrl({
      useMempool: true,
      mempoolRpc: 'https://mempool.example/rpc',
      canRevert: true,
      blockRange: 10,
      auctionTimeoutMs: 3000,
    })
    expect(url).toContain('useMempool=true')
    expect(url).toContain('mempoolRpc=')
    expect(decodeURIComponent(url)).toContain('https://mempool.example/rpc')
    expect(url).toContain('canRevert=true')
    expect(url).toContain('blockRange=10')
    expect(url).toContain('auctionTimeout=3000')
  })

  it('should encode readRpcUrl for url= parameter', () => {
    const url = buildFlashbotsProtectRpcUrl({
      readRpcUrl: 'https://eth.node/path?x=1&y=2',
    })
    expect(url).toContain('url=https%3A%2F%2Feth.node%2Fpath%3Fx%3D1%26y%3D2')
  })

  it('should append multiple refund params when refunds are valid', () => {
    const url = buildFlashbotsProtectRpcUrl({
      refunds: [
        { address: '0x1111111111111111111111111111111111111111', percent: 10 },
        { address: '0x2222222222222222222222222222222222222222', percent: 20 },
      ],
    })
    expect(url).toContain('refund=0x1111111111111111111111111111111111111111%3A10')
    expect(url).toContain('refund=0x2222222222222222222222222222222222222222%3A20')
  })

  it('should throw when refund percents sum to 100 or more', () => {
    expect(() =>
      buildFlashbotsProtectRpcUrl({
        refunds: [
          { address: '0x1111111111111111111111111111111111111111', percent: 60 },
          { address: '0x2222222222222222222222222222222222222222', percent: 40 },
        ],
      }),
    ).toThrow(/strictly less than 100/)
  })

  it('should throw when a refund percent is out of range', () => {
    expect(() =>
      validateFlashbotsMevRefunds([
        { address: '0x1111111111111111111111111111111111111111', percent: 0 },
      ]),
    ).toThrow(/\(0, 100\]/)
  })
})

describe('FlashbotsRpcProvider multi-refund URL', () => {
  it('should not append legacy refund when protectOptions.refunds is non-empty', () => {
    const mockSigner = {
      getAddress: jest.fn().mockResolvedValue('0xF570F45f598fD48AF83FABD692629a2caFe899ec'),
      signMessage: jest.fn(),
    } as unknown as Signer
    const p = new FlashbotsRpcProvider(
      { signer: mockSigner, address: '0xF570F45f598fD48AF83FABD692629a2caFe899ec' },
      50,
      {
        refunds: [{ address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', percent: 25 }],
      },
      1,
    )
    expect(p.connection.url).toContain('refund=0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa%3A25')
    expect(p.connection.url).not.toContain('0xF570F45f598fD48AF83FABD692629a2caFe899ec')
  })
})
