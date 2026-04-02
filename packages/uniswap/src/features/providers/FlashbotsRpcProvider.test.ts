import { Signer } from '@ethersproject/abstract-signer'
import { JsonRpcProvider } from '@ethersproject/providers'
import { ConnectionInfo } from '@ethersproject/web'
import {
  buildFlashbotsProtectRpcUrl,
  FlashbotsRpcProvider,
  FLASHBOTS_RPC_URL,
  validateFlashbotsMevRefunds,
} from './FlashbotsRpcProvider'

jest.mock('@ethersproject/web')
const testAddress = '0xF570F45f598fD48AF83FABD692629a2caFe899ec'

describe('FlashbotsRpcProvider', () => {
  let mockSigner: jest.Mocked<Signer>
  let provider: FlashbotsRpcProvider

  beforeEach(() => {
    jest.mock('@ethersproject/properties', () => ({
      resolveProperties: jest.fn().mockImplementation((input) => Promise.resolve(input)),
    }))
    mockSigner = {
      getAddress: jest.fn().mockResolvedValue(testAddress),
      signMessage: jest.fn().mockResolvedValue('0xsignature'),
    } as unknown as jest.Mocked<Signer>
    provider = new FlashbotsRpcProvider({ signer: mockSigner, address: testAddress })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('getTransactionCount', () => {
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

      const result = await provider.getTransactionCount('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', 'latest')

      expect(result).toBe(11)
      expect(superGetTransactionCount).toHaveBeenCalledWith('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', 'latest')
    })

    it('should use authenticated request for pending blocks', async () => {
      const mockFetchJson = require('@ethersproject/web').fetchJson
      mockFetchJson.mockImplementation((connection: ConnectionInfo, request: string) => {
        const parsedRequest = JSON.parse(request)
        if (parsedRequest.method === 'eth_chainId') {
          return Promise.resolve(0x1)
        } else if (parsedRequest.method === 'eth_getTransactionCount') {
          expect(connection.headers?.['X-Flashbots-Signature']).toBe(`${testAddress}:0xsignature`)
          return Promise.resolve(0x3)
        }
        return undefined
      })

      const result = await provider.getTransactionCount(testAddress, 'pending')

      expect(result).toBe(3)
      expect(mockSigner.signMessage).toHaveBeenCalled()
    })

    it('should throw an error if the response contains an error', async () => {
      const mockFetchJson = require('@ethersproject/web').fetchJson
      mockFetchJson.mockResolvedValue({ error: { message: 'Test error', code: 123 } })

      await expect(provider.getTransactionCount(testAddress, 'pending')).rejects.toThrow('Test error')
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
      validateFlashbotsMevRefunds([{ address: '0x1111111111111111111111111111111111111111', percent: 0 }]),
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
    )
    expect(p.connection.url).toContain('refund=0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa%3A25')
    expect(p.connection.url).not.toContain('0xF570F45f598fD48AF83FABD692629a2caFe899ec')
  })
})
