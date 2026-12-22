/**
 * Jest + jsdom 下「本地 API」的 Nock 持久桩，供 `setupTests.core` 默认安装。
 *
 * ## 全局 vs 单个 suite
 *
 * - **全局（本文件 + setupTests）**：凡挂载 `test-utils/render` 等完整树时，常有 axios / Trading client 打到
 *   `http://localhost/...`（或 `:80`）下的 `/api/trading/v1/quote`、`/api/aggregator/.../quote`、CSRF 等。
 *   与 `disableNetConnect()` 配套，避免 `NetConnectNotAllowedError` 刷 jsdom `console.error`。
 *
 * - **仅某一个 `describe` / 文件会多打的特殊 URL**：在该测试文件内用 `beforeAll` 注册**额外**的
 *   `nock(origin).get/post(...).reply(...)` 即可（可 `.persist()` 若会多次请求）。
 *
 * ## 不要在 afterAll 里 `nock.cleanAll()`
 *
 * `nock.cleanAll()` 会移除**进程内全部**拦截器，包括 `setupTests` 已安装的全局 persist，同 Jest worker 里
 * **后续测试文件**会失去本地 API 桩，再次出现禁网报错。参见 `statsigTestNetwork.ts` 里对 `cleanAll` 的说明。
 * 若必须拆掉**本文件自建的**拦截器，应对每次 `nock(...)` 保存返回的 `Scope`，在 `afterAll` 中关闭 persist
 * 或使用 Nock 提供的按条移除 API；不要整进程 `cleanAll()`。
 *
 * `RUN_ROUTING_INTEGRATION=1` 时不要调用 {@link installPersistentLocalhostApiNocks}，以免挡真实 quote 集成流量。
 *
 * ## Cloudflare 绝对 URL（`NODE_ENV=test` 且未走 `createApiClient` 本地 `/api/...` 改写时）
 *
 * `createApiClient` 在 `window.location.hostname` 非 localhost 时会保留 `https://*.gateway.uniswap.org`；
 * 另 `uniswapUrls.graphQLUrl` 常为 `https://graphql.interface.gateway.uniswap.org/v1/graphql`。
 * 以下与 localhost 桩并列注册，避免禁网下真实 TCP → jsdom `AggregateError`。
 *
 * ## 外链静态资源（GitHub raw / example.com）
 *
 * `test-utils/appTestProviders` 的默认 Apollo mock 里 token logo 使用真实 HTTPS URL（与快照一致）。
 * jsdom 会对 `<img src="https://raw.githubusercontent.com/...">` 等发 GET；若只禁网而不 nock，会走真实 TCP
 * 失败 → VirtualConsole 打出 `AggregateError`（`type: 'XMLHttpRequest'`）。此处用 **nock 在 Node 层拦截**，
 * 与 `disableNetConnect()` 配套，仍是真实 HTTP 客户端栈，而非 `jest.mock('axios')`。
 */
import nock from 'nock'
import { getTransferServiceProvidersLocalStubResponse } from 'uniswap/src/features/fiatOnRamp/transferServiceProvidersLocalStubResponse'
import {
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  getAddress,
  multicall3Abi,
  numberToHex,
  type Address,
  type Chain,
  type Hex,
} from 'viem'
import {
  arbitrum,
  avalanche,
  base,
  blast,
  bsc,
  celo,
  mainnet,
  optimism,
  polygon,
  sepolia,
  soneium,
  unichain,
  unichainSepolia,
  worldchain,
  zksync,
  zora,
} from 'viem/chains'
import { getChainContractAddress } from 'viem/utils'
import { MULTICALL_ADDRESSES } from '@uniswap/sdk-core'
import { getQuicknodeEndpointUrl } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getJestErc20SymbolReadFixture } from 'test-utils/jestErc20RpcReadFixtures'
import { tryEncodeNpmOrInterfaceMulticallEthCallReturn } from 'test-utils/jestNpmPositionManagerRpcFixtures'
import { isJestStubbedGraphqlOperationBody, resolveJestGraphqlReplyBody } from 'test-utils/jestTokenGraphqlFixtures'

/**
 * 与 `wagmi/chains` / 应用 `chainInfo` 重叠的 EVM 链；用于按 `chainId` 解析 `contracts.multicall3`。
 * Unichain 主网自 `viem/chains` 的 {@link unichain}。
 * 未列入的 `chainId` 回退到主网 Multicall3 地址（多数 L2 与主网同址部署）。
 */
const VIEM_CHAINS_FOR_JEST_RPC: Chain[] = [
  mainnet,
  unichain,
  polygon,
  arbitrum,
  optimism,
  base,
  bsc,
  avalanche,
  blast,
  celo,
  zksync,
  zora,
  sepolia,
  soneium,
  unichainSepolia,
  worldchain,
]

function buildChainById(chains: readonly Chain[]): Map<number, Chain> {
  const m = new Map<number, Chain>()
  for (const c of chains) {
    if (!m.has(c.id)) {
      m.set(c.id, c)
    }
  }
  return m
}

const CHAIN_BY_ID = buildChainById(VIEM_CHAINS_FOR_JEST_RPC)

const MAINNET_MULTICALL3: Address = getAddress(
  getChainContractAddress({ chain: mainnet, contract: 'multicall3' }),
)

/** Matches `hooks/useCurrentBlockTimestamp` / Interface Multicall `getCurrentBlockTimestamp`. */
const JEST_INTERFACE_MULTICALL_GET_CURRENT_BLOCK_TIMESTAMP_ABI = [
  {
    inputs: [],
    name: 'getCurrentBlockTimestamp',
    outputs: [{ internalType: 'uint256', name: 'timestamp', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const

/**
 * Deterministic seconds value for Interface Multicall `getCurrentBlockTimestamp` in Jest RPC stubs
 * (`eth_call` direct or Multicall3 `aggregate3` inner call).
 */
export const JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC = 1700000000n

function resolveUniswapInterfaceMulticallAddress(chainId: number): Address | undefined {
  const raw = MULTICALL_ADDRESSES[chainId as keyof typeof MULTICALL_ADDRESSES]
  return raw ? getAddress(raw) : undefined
}

function tryEncodeInterfaceMulticallGetCurrentBlockTimestampReturn(
  contract: Hex,
  data: Hex,
  chainId: number,
): Hex | undefined {
  const expected = resolveUniswapInterfaceMulticallAddress(chainId)
  if (!expected || contract.toLowerCase() !== expected.toLowerCase()) {
    return undefined
  }
  try {
    const decoded = decodeFunctionData({
      abi: JEST_INTERFACE_MULTICALL_GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      data,
    })
    if (decoded.functionName !== 'getCurrentBlockTimestamp') {
      return undefined
    }
    return encodeFunctionResult({
      abi: JEST_INTERFACE_MULTICALL_GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      functionName: 'getCurrentBlockTimestamp',
      result: JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC,
    })
  } catch {
    return undefined
  }
}

function resolveMulticall3Address(chainId: number): Address {
  const chain = CHAIN_BY_ID.get(chainId)
  if (chain?.contracts?.multicall3) {
    return getAddress(getChainContractAddress({ chain, contract: 'multicall3' }))
  }
  return MAINNET_MULTICALL3
}

/** `POST /api/rpc?chainId=…` 的 URI（path + query）；缺省按主网处理。 */
function parseChainIdFromRpcRequestUri(uri: string): number {
  try {
    const url = uri.startsWith('http') ? new URL(uri) : new URL(uri, 'http://localhost')
    const raw = url.searchParams.get('chainId')
    if (raw) {
      const n = Number.parseInt(raw, 10)
      if (Number.isFinite(n)) {
        return n
      }
    }
  } catch {
    /* ignore */
  }
  return 1
}

function parseEthCallRpcParams(params: unknown): { to: Hex; data: Hex } | null {
  if (!Array.isArray(params) || params.length < 1) {
    return null
  }
  const first = params[0]
  if (!first || typeof first !== 'object') {
    return null
  }
  const rec = first as Record<string, unknown>
  const to = rec.to
  /** viem 2.x JSON-RPC `eth_call` 使用 `input` 承载 calldata（见 `RpcTransactionRequest`）；旧路径为 `data`。 */
  const data = (rec.input ?? rec.data) as unknown
  if (typeof to !== 'string' || typeof data !== 'string') {
    return null
  }
  if (!to.startsWith('0x') || !data.startsWith('0x')) {
    return null
  }
  return { to: to as Hex, data: data as Hex }
}

/**
 * 按主网 Multicall3 `aggregate3` 返回值 ABI 动态编码（与主网节点返回格式一致）。
 *
 * **主网录样（单个子调用 `balanceOf`、余额 0）**，`eth.llamarpc.com` `eth_call` 与 viem 编码一致，可用于 diff：
 * `0x0000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000`
 *
 * - 子调用为 `ERC20.balanceOf` 时：`success: true`，`returnData` 为 `balanceOf` 对 **0** 的 `encodeFunctionResult`。
 * - 其余子调用：`success: false`，`returnData` 为 `0x`（与链上 revert/失败时 viem 路径一致）。
 */
function encodeAggregate3EthCallReturn(data: Hex, chainId: number): Hex {
  const decoded = decodeFunctionData({
    abi: multicall3Abi,
    data,
  })
  if (decoded.functionName !== 'aggregate3') {
    return '0x'
  }
  const calls = decoded.args[0] as Array<{
    target: Address
    allowFailure: boolean
    callData: Hex
  }>
  const zeroBalanceReturnData = encodeFunctionResult({
    abi: erc20Abi,
    functionName: 'balanceOf',
    result: 0n,
  })
  const returnTuples = calls.map((call) => {
    const innerMcReturn = tryEncodeInterfaceMulticallGetCurrentBlockTimestampReturn(
      call.target,
      call.callData,
      chainId,
    )
    if (innerMcReturn !== undefined) {
      return { success: true as const, returnData: innerMcReturn }
    }
    try {
      const inner = decodeFunctionData({
        abi: erc20Abi,
        data: call.callData,
      })
      if (inner.functionName === 'balanceOf') {
        return { success: true as const, returnData: zeroBalanceReturnData }
      }
      if (inner.functionName === 'symbol') {
        const sym = getJestErc20SymbolReadFixture(chainId, call.target)
        if (sym !== undefined) {
          return {
            success: true as const,
            returnData: encodeFunctionResult({
              abi: erc20Abi,
              functionName: 'symbol',
              result: sym,
            }),
          }
        }
      }
    } catch {
      // 非 ERC20 balanceOf 子调用
    }
    return { success: false as const, returnData: '0x' as Hex }
  })
  return encodeFunctionResult({
    abi: multicall3Abi,
    functionName: 'aggregate3',
    // viem 对 `aggregate3` 的 ReturnType 推断过窄；占位元组与主网 ABI 一致。
    result: [returnTuples] as never,
  })
}

export function encodeJestEthCallReturn(to: Hex, data: Hex, chainId: number): Hex {
  const multicall3 = resolveMulticall3Address(chainId)
  const toLower = to.toLowerCase()
  if (toLower === multicall3.toLowerCase()) {
    return encodeAggregate3EthCallReturn(data, chainId)
  }
  const directMc = tryEncodeInterfaceMulticallGetCurrentBlockTimestampReturn(to, data, chainId)
  if (directMc !== undefined) {
    return directMc
  }
  const npmOrInterfaceMulticall = tryEncodeNpmOrInterfaceMulticallEthCallReturn(to, data, chainId)
  if (npmOrInterfaceMulticall !== undefined) {
    return npmOrInterfaceMulticall
  }
  try {
    const decoded = decodeFunctionData({
      abi: erc20Abi,
      data,
    })
    if (decoded.functionName === 'balanceOf') {
      return encodeFunctionResult({
        abi: erc20Abi,
        functionName: 'balanceOf',
        result: 0n,
      })
    }
    if (decoded.functionName === 'symbol') {
      const sym = getJestErc20SymbolReadFixture(chainId, to)
      if (sym !== undefined) {
        return encodeFunctionResult({
          abi: erc20Abi,
          functionName: 'symbol',
          result: sym,
        })
      }
    }
  } catch {
    /* 非 balanceOf 直连调用 */
  }
  return '0x'
}

/** 1×1 透明 PNG，供禁网环境下 img / XHR 占位。 */
const JEST_MINIMAL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const PNG_HEADERS = { 'Content-Type': 'image/png' } as const

function installPersistentExternalAssetOriginNocks(): void {
  nock('https://raw.githubusercontent.com')
    .persist()
    .get(/.*/)
    .reply(200, JEST_MINIMAL_PNG, PNG_HEADERS)

  nock('https://example.com')
    .persist()
    .get(/.*/)
    .reply(200, JEST_MINIMAL_PNG, PNG_HEADERS)
}

/**
 * `wagmi` + `REACT_APP_RPC_USE_BACKEND_PROXY` 时 viem transport 会 POST `http://localhost/api/rpc?chainId=…`。
 * Nock `.reply` 对 JSON 体会先 **parse**，故 `jsonRpcProxyWireReply` 需同时接受 **string 与 object**；
 * `chainId` 从 **`ClientRequest.path`**（含 `?chainId=`）解析；勿仅用回调首参 pathname（常无 query，会误落主网默认）。
 * 拦截器从 URI 解析 `chainId`：`eth_chainId` 返回 `numberToHex(chainId)`；`eth_call` 命中 Multicall3 时
 * 用 `viem/chains` 中对应链 + `getChainContractAddress(..., 'multicall3')`（未收录的 id 回退主网 Multicall3）。
 * `setupTests.core` 里 `nock.restore()` 每个用例后会卸掉拦截，后续用例若仍走 nock，则必须有匹配桩，否则会
 * `Nock: No match`；若未走 nock，则真实 TCP 失败 → jsdom `AggregateError`。此处用 **Node 层 JSON-RPC 线格式**
 * 应答（非 `jest.mock('wagmi')`）。
 */
type JsonRpcWireRequest = { id?: number | string; method?: string; params?: unknown[] }

function parseJsonRpcWireEnvelope(
  raw: string | JsonRpcWireRequest | JsonRpcWireRequest[],
): JsonRpcWireRequest | JsonRpcWireRequest[] | null {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as JsonRpcWireRequest | JsonRpcWireRequest[]
    } catch {
      return null
    }
  }
  return raw
}

function jsonRpcProxyWireReply(requestBody: string | JsonRpcWireRequest | JsonRpcWireRequest[], chainId: number): string {
  type RpcReq = JsonRpcWireRequest
  const one = (r: RpcReq): string => {
    const id = r.id ?? 0
    const method = r.method ?? ''
    if (method === 'eth_chainId') {
      return JSON.stringify({ jsonrpc: '2.0', id, result: numberToHex(chainId) })
    }
    if (method === 'eth_blockNumber') {
      return JSON.stringify({ jsonrpc: '2.0', id, result: '0x3b9aca00' })
    }
    if (method === 'eth_call') {
      const call = parseEthCallRpcParams(r.params)
      if (call) {
        try {
          const resultHex = encodeJestEthCallReturn(call.to, call.data, chainId)
          return JSON.stringify({ jsonrpc: '2.0', id, result: resultHex })
        } catch {
          return JSON.stringify({ jsonrpc: '2.0', id, result: '0x' })
        }
      }
      return JSON.stringify({ jsonrpc: '2.0', id, result: '0x' })
    }
    // viem 会发 eth_getBlockByNumber / eth_getBalance / eth_estimateGas 等；`null` 易触发客户端再试或报错刷 console
    if (method.startsWith('eth_')) {
      return JSON.stringify({ jsonrpc: '2.0', id, result: '0x' })
    }
    return JSON.stringify({ jsonrpc: '2.0', id, result: null })
  }
  const j = parseJsonRpcWireEnvelope(requestBody)
  if (!j) {
    return JSON.stringify({ jsonrpc: '2.0', id: 0, result: null })
  }
  if (Array.isArray(j)) {
    return `[${j.map((x) => one(x)).join(',')}]`
  }
  return one(j)
}

/** jsdom XHR 跨域（如页面 `http://localhost` → `http://localhost:8545` 或 HTTPS RPC）需 ACAO，见 `statsigTestNetwork.ts`。 */
const JSON_RPC_REPLY_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
} as const

const JSON_RPC_PREFLIGHT_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': '*',
} as const

function registerJsonRpcOptionsPreflight(origin: string): void {
  nock(origin).persist().options(/.*/).reply(204, '', JSON_RPC_PREFLIGHT_HEADERS)
}

function installPersistentLocalhostJsonRpcProxyNocks(): void {
  const hosts = ['http://localhost', 'http://localhost:80', 'http://127.0.0.1', 'http://127.0.0.1:80'] as const
  for (const origin of hosts) {
    registerJsonRpcOptionsPreflight(origin)
    nock(origin)
      .persist()
      .post('/api/rpc')
      .query(true)
      .reply(
        200,
        function jsonRpcNockReply(this: { req?: { path?: string } }, uri: string, requestBody: unknown) {
          /** nock 传入的 `uri` 常为 pathname；`req.path` 含 `?chainId=`（与 viem 请求一致）。 */
          const pathOrUri = this.req?.path ?? uri
          return jsonRpcProxyWireReply(
            requestBody as string | JsonRpcWireRequest | JsonRpcWireRequest[],
            parseChainIdFromRpcRequestUri(pathOrUri),
          )
        },
        { ...JSON_RPC_REPLY_HEADERS },
      )
  }
}

/**
 * `packages/uniswap/.../chainInfo` 里主网默认 RPC（mevblocker / ankr / blastapi / infura / QuickNode 等）在 Jest+jsdom 中
 * 仍会被 wagmi/viem 直接 POST；`disableNetConnect()` 下无桩则 `NetConnectNotAllowedError` → VirtualConsole →
 * `jest-fail-on-console`。此处用与 `/api/rpc` 相同的线格式应答（真实 HTTP 栈 + Nock，非 `jest.mock('wagmi')`）。
 */
function installPersistentPublicMainnetRpcNocks(): void {
  const mainnetChainId = 1
  const wire = (body: string) => jsonRpcProxyWireReply(body, mainnetChainId)

  registerJsonRpcOptionsPreflight('https://rpc.mevblocker.io')
  nock('https://rpc.mevblocker.io')
    .persist()
    .post('/')
    .query(true)
    .reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)

  registerJsonRpcOptionsPreflight('https://eth-mainnet.public.blastapi.io')
  nock('https://eth-mainnet.public.blastapi.io')
    .persist()
    .post('/')
    .query(true)
    .reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)

  registerJsonRpcOptionsPreflight('https://rpc.ankr.com')
  nock('https://rpc.ankr.com').persist().post('/eth').query(true).reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)

  registerJsonRpcOptionsPreflight('https://mainnet.infura.io')
  nock('https://mainnet.infura.io')
    .persist()
    .post(/\/v3\/.*/)
    .reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)

  const qnUrl = getQuicknodeEndpointUrl(UniverseChainId.Mainnet)
  if (qnUrl) {
    const u = new URL(qnUrl)
    const origin = `${u.protocol}//${u.host}`
    registerJsonRpcOptionsPreflight(origin)
    const path = u.pathname || '/'
    nock(origin)
      .persist()
      .post(path)
      .query(true)
      .reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)
  }
}

/**
 * 本地 Anvil / `anvil:mainnet` 等默认 `http://127.0.0.1:8545`（或 `localhost:8545`）。
 * wagmi 测试配置若指向该 RPC，`disableNetConnect()` 下需与公链桩同级的 POST `/` JSON-RPC 应答。
 */
function installPersistentLocalhost8545RpcNocks(): void {
  const mainnetChainId = 1
  const wire = (body: string) => jsonRpcProxyWireReply(body, mainnetChainId)
  const origins = ['http://127.0.0.1:8545', 'http://localhost:8545'] as const
  for (const origin of origins) {
    registerJsonRpcOptionsPreflight(origin)
    nock(origin)
      .persist()
      .post('/')
      .reply(200, (_uri: string, body: string) => wire(body), JSON_RPC_REPLY_HEADERS)
  }
}

function isJestStubbedGraphqlBody(body: unknown): boolean {
  return isJestStubbedGraphqlOperationBody(body)
}

/** 与 {@link installPersistentLocalhostApiNocks} 一起在 setupTests 中安装。 */
function installPersistentCloudflareGatewayNocks(): void {
  const unitagsOrigins = [
    'https://unitags.interface.gateway.uniswap.org',
    'https://unitags.wallet.gateway.uniswap.org',
  ] as const
  for (const origin of unitagsOrigins) {
    // Axios：`baseURL` …/v2/unitags + `get('/address')` 常合成到 host 根路径 `/address`。
    nock(origin).persist().get('/address').query(true).reply(200, {})
    nock(origin).persist().get('/username').query(true).reply(200, {})
    nock(origin).persist().get('/addresses').query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/address$/).query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/username$/).query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/addresses$/).query(true).reply(200, {})
  }

  nock('https://graphql.interface.gateway.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isJestStubbedGraphqlBody(body))
    .reply(200, (_uri: string, requestBody: string) => resolveJestGraphqlReplyBody(requestBody))
  nock('https://graphql.wallet.gateway.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isJestStubbedGraphqlBody(body))
    .reply(200, (_uri: string, requestBody: string) => resolveJestGraphqlReplyBody(requestBody))

  // `globalThis.origin` / 部分环境下相对 `/api/...` 会解析到生产 host。
  nock('https://app.uniswap.org').persist().get('/api/unitags/address').query(true).reply(200, {})
  nock('https://app.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isJestStubbedGraphqlBody(body))
    .reply(200, (_uri: string, requestBody: string) => resolveJestGraphqlReplyBody(requestBody))
}

/**
 * `.env.defaults` 常设 `REACT_APP_BACKEND_BASE_URL=http://127.0.0.1:4000`；`config.graphqlUrlOverride` 在
 * `getDocumentHostname()` 未就绪或非同源回退时会得到 `http://127.0.0.1:4000/v1/graphql`，与 localhost:80 桩分离。
 * 此处复用同一 `Token` 解析器，供 `apolloClient.query(TokenDocument)` 等禁网路径命中。
 */
function installPersistentLoopbackBackendGraphqlTokenNocks(): void {
  const origins = ['http://127.0.0.1:4000', 'http://localhost:4000'] as const
  for (const origin of origins) {
    registerJsonRpcOptionsPreflight(origin)
    nock(origin)
      .persist()
      .post('/v1/graphql', (body) => isJestStubbedGraphqlBody(body))
      .reply(200, (_uri: string, requestBody: string) => resolveJestGraphqlReplyBody(requestBody), {
        ...JSON_RPC_REPLY_HEADERS,
      })
  }
}

export function installPersistentLocalhostApiNocks(): void {
  const hosts = ['http://localhost', 'http://localhost:80', 'http://127.0.0.1', 'http://127.0.0.1:80'] as const
  for (const origin of hosts) {
    nock(origin)
      .persist()
      .get(/^\/api\/aggregator\/.+\/quote$/)
      .query(true)
      .reply(200, { error: 'jest-nock-stub' })
    nock(origin)
      .persist()
      .get(/^\/api\/trading\/v1\/quote$/)
      .query(true)
      .reply(200, { error: 'jest-nock-stub' })
    nock(origin)
      .persist()
      .post(/^\/api\/trading\/v1\/quote$/)
      .reply(200, { errorCode: 'NO_ROUTE', detail: 'jest nock stub' })
    nock(origin)
      .persist()
      .get(/^\/api\/trading\/v1\/swappable_tokens$/)
      .query(true)
      .reply(200, { requestId: 'jest-localhost-nock', tokens: [] })
    nock(origin).persist().get('/api/csrf-token').reply(200, { token: 'jest-csrf-stub' })
    nock(origin).persist().get('/api/trading/csrf-token').reply(200, { token: 'jest-csrf-stub' })

    // Permit2: `ConnectionProvider` + `autoStartPermitFlow` → `usePermitAfterConnect` → `safeSubmitPermit2`
    // → `api.post('/permit2/submit')`. Backend returns `{ ok: true }` (see `backend/src/routes/permit2.ts`).
    nock(origin).persist().post('/api/permit2/submit').reply(200, { ok: true })
    nock(origin)
      .persist()
      .get('/api/permit2/status')
      .query(true)
      .reply(200, { hasPermit: false, nonce: '0' })

    // FOR: `useFiatOnRampAggregatorTransferServiceProvidersQuery` POSTs here when AccountDrawer shows `EmptyWallet`.
    // Body matches backend `getTransferServiceProvidersLocalStub` (see transferServiceProvidersLocalStubResponse.ts).
    nock(origin)
      .persist()
      .post('/api/for/TransferServiceProviders')
      .reply(200, () => getTransferServiceProvidersLocalStubResponse())

    // Unitags: `Identicon` / send flows / modals call `useUnitagsAddressQuery` → GET `/api/unitags/address`.
    nock(origin).persist().get('/api/unitags/address').query(true).reply(200, {})

    // Connect REST explore fixtures: when env enables fixture mode, index is fetched from same origin.
    nock(origin)
      .persist()
      .get('/connect-rest-fixtures/_fixture-index.json')
      .reply(200, { files: [] })

    // `apolloClient.query(TokenDocument)` (e.g. `useFilterPossiblyMaliciousPositions`) bypasses MockedProvider.
    nock(origin)
      .persist()
      .post('/v1/graphql', (body) => isJestStubbedGraphqlBody(body))
      .reply(200, (_uri: string, requestBody: string) => resolveJestGraphqlReplyBody(requestBody))
  }

  installPersistentLocalhostJsonRpcProxyNocks()
  installPersistentPublicMainnetRpcNocks()
  installPersistentLocalhost8545RpcNocks()
  installPersistentLoopbackBackendGraphqlTokenNocks()
  installPersistentCloudflareGatewayNocks()
  installPersistentExternalAssetOriginNocks()
}
