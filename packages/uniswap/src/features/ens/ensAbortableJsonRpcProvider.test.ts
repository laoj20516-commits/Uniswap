import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  AbortableJsonRpcProvider,
  ENS_JSON_RPC_TIMEOUT_MS,
  EnsJsonRpcTimeoutError,
} from 'uniswap/src/features/ens/ensAbortableJsonRpcProvider'
import { ensAvatarTextRecordToImageUri } from 'uniswap/src/features/ens/ensAvatarTextRecordToImageUri'
import { createEnsHttpSession } from 'uniswap/src/features/ens/ensHttpSession.node'

describe('AbortableJsonRpcProvider', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('should abort in-flight JSON-RPC when the signal is aborted', async () => {
    const ac = new AbortController()
    globalThis.fetch = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        return new Promise<Response>((_resolve, reject) => {
          const s = init?.signal
          if (!s) {
            reject(new Error('expected RequestInit.signal'))
            return
          }
          if (s.aborted) {
            reject(new DOMException('Aborted', 'AbortError'))
            return
          }
          s.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      },
    )

    const provider = new AbortableJsonRpcProvider('https://example.invalid', {
      rpcSignal: ac.signal,
    })
    const pending = provider.send('eth_chainId', [])
    ac.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('should parse a successful JSON-RPC result', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }),
    } as Response)

    const provider = new AbortableJsonRpcProvider('https://example.invalid', {
      network: UniverseChainId.Mainnet,
    })
    await expect(provider.send('eth_chainId', [])).resolves.toBe('0x1')
  })

  it('should reject with EnsJsonRpcTimeoutError when the per-request timeout elapses', async () => {
    jest.useFakeTimers()
    globalThis.fetch = jest.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      },
    )

    const provider = new AbortableJsonRpcProvider('https://example.invalid')
    const pending = provider.send('eth_chainId', [])
    jest.advanceTimersByTime(ENS_JSON_RPC_TIMEOUT_MS + 1)

    await expect(pending).rejects.toBeInstanceOf(EnsJsonRpcTimeoutError)
    jest.useRealTimers()
  })

  it('should failover to the next URL after a transport failure', async () => {
    globalThis.fetch = jest
      .fn()
      .mockRejectedValueOnce(new Error('connect ETIMEDOUT'))
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }),
      } as Response)

    const provider = new AbortableJsonRpcProvider(
      ['https://primary.invalid', 'https://fallback.invalid'],
      { network: UniverseChainId.Mainnet },
    )
    await expect(provider.send('eth_chainId', [])).resolves.toBe('0x1')
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
  })
})

describe('ensAvatarTextRecordToImageUri', () => {
  it('should rewrite ipfs:// to a gateway URL without fetching', () => {
    expect(ensAvatarTextRecordToImageUri('ipfs://QmHash/path.png')).toBe(
      'https://ipfs.io/ipfs/QmHash/path.png',
    )
  })

  it('should return null for eip155 NFT records (no unscoped metadata fetch)', () => {
    expect(
      ensAvatarTextRecordToImageUri('eip155:1/erc721:0xb32979486938aa9694bfc898f35dbed459f44424/1'),
    ).toBeNull()
  })
})

describe('createEnsHttpSession (Node)', () => {
  it('should dispose Node http(s) agents without throwing', () => {
    const session = createEnsHttpSession(ENS_JSON_RPC_TIMEOUT_MS)
    expect(() => {
      session.dispose()
    }).not.toThrow()
  })
})
