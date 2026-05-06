import { AbortableJsonRpcProvider } from 'uniswap/src/features/ens/ensAbortableJsonRpcProvider'

describe('AbortableJsonRpcProvider', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('should abort in-flight JSON-RPC when the signal is aborted', async () => {
    const ac = new AbortController()
    // Jest replaces `globalThis.fetch`; a never-resolving stub ignores `signal`, so mimic fetch abort.
    globalThis.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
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
    })

    const provider = new AbortableJsonRpcProvider('https://example.invalid', ac.signal)
    const pending = provider.send('eth_chainId', [])
    ac.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('should parse a successful JSON-RPC result', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x1' }),
    } as Response)

    const provider = new AbortableJsonRpcProvider('https://example.invalid')
    await expect(provider.send('eth_chainId', [])).resolves.toBe('0x1')
  })
})
