/**
 * L2：对 **本机 Anvil 主网分叉** 发起真实 `eth_call`（`NonfungiblePositionManager.tokenURI`），验证
 * `usePositionTokenURI` 在合约可用时的成功路径。
 *
 * 不包含在默认 `yarn test`：见 `craco.config.cjs` `testPathIgnorePatterns` 与 `jest.config.position-token-uri-anvil.cjs`。
 *
 * 前置：`yarn anvil:mainnet:pinned`（或等价 `ANVIL_FORK_URL` + 可选 `ANVIL_FORK_BLOCK_NUMBER`），默认 RPC `http://127.0.0.1:8545`。
 * 运行：`yarn test:position-token-uri:anvil`
 */
import { Interface } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import { NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import { waitFor } from '@testing-library/react'
import { getPositionTokenUriQueryKey, usePositionTokenURI } from 'hooks/usePositionTokenURI'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { readReactAppEnvVar } from 'utilities/src/environment'

const npmIface = new Interface(['function tokenURI(uint256 tokenId) view returns (string)'])

function anvilRpcUrl(): string {
  const override = readReactAppEnvVar('REACT_APP_LOCAL_ANVIL_RPC_1')
  if (override?.trim()) {
    return override.trim()
  }
  return 'http://127.0.0.1:8545'
}

async function jsonRpc<T = unknown>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(anvilRpcUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status} ${res.statusText}`)
  }
  const body = (await res.json()) as { result?: T; error?: { message?: string } }
  if (body.error) {
    throw new Error(body.error.message ?? 'json-rpc error')
  }
  return body.result as T
}

async function readTokenUriOnFork(tokenId: BigNumber): Promise<string> {
  const npm = NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[UniverseChainId.Mainnet]
  const data = npmIface.encodeFunctionData('tokenURI', [tokenId])
  const raw = await jsonRpc<string>('eth_call', [{ to: npm, data }, 'latest'])
  return npmIface.decodeFunctionResult('tokenURI', raw)[0] as string
}

describe('usePositionTokenURI (Anvil mainnet fork)', () => {
  beforeAll(async () => {
    const chainIdHex = await jsonRpc<string>('eth_chainId', [])
    if (chainIdHex !== '0x1') {
      throw new Error(`Anvil fork is not on mainnet (chainId=${chainIdHex}); run \`yarn anvil:mainnet:pinned\``)
    }
  }, 20_000)

  it('returns parsed metadata for an existing V3 position NFT on the fork', async () => {
    const candidates = [1, 10, 100, 500, 1000, 5000, 10000].map((n) => BigNumber.from(n))
    let tokenIdBn: BigNumber | undefined
    let uri: string | undefined
    for (const c of candidates) {
      try {
        uri = await readTokenUriOnFork(c)
        tokenIdBn = c
        break
      } catch {
        // try next id (burned / missing positions revert on tokenURI)
      }
    }
    expect(uri).toBeDefined()
    expect(tokenIdBn).toBeDefined()
    expect(uri!.startsWith('data:application/json;base64,')).toBe(true)

    const { result } = await renderHookAndFlush(() =>
      usePositionTokenURI(tokenIdBn!, UniverseChainId.Mainnet, ProtocolVersion.V3),
    )

    await waitFor(
      () => {
        expect(result.current).toMatchObject({ valid: true, loading: false })
      },
      { timeout: 45_000 },
    )

    const settled = result.current as Extract<typeof result.current, { valid: true; loading: false }>
    expect(settled.result.name.length).toBeGreaterThan(0)
    expect(settled.result.image.length).toBeGreaterThan(0)
  }, 90_000)

  it('getPositionTokenUriQueryKey matches useQuery cache shape', () => {
    const id = BigNumber.from(42)
    expect(getPositionTokenUriQueryKey(id, UniverseChainId.Mainnet, ProtocolVersion.V3)).toEqual([
      ReactQueryCacheKey.PositionTokenURI,
      id,
      UniverseChainId.Mainnet,
      ProtocolVersion.V3,
    ])
  })
})
