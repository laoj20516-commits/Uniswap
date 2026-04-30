import type { Response } from '@playwright/test'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * 与 monorepo 根 `.env.defaults` 中主网浏览器 RPC 变量一致；Playwright 在本地由 `playwright.config` 加载 dotenv。
 * 用于收窄 `waitForResponse`，避免把其它域上的 POST 误判为 ENS/eth_call。
 */
const ETHEREUM_RPC_URL_ENV_KEYS = [
  'REACT_APP_MAINNET_RPC_URL',
  'REACT_APP_RPC_URL_1',
  'REACT_APP_RPC_URL',
  'REACT_APP_PUBLIC_RPC_URL',
  'REACT_APP_INFURA_URL',
  'REACT_APP_ALCHEMY_ETHEREUM_RPC',
  'REACT_APP_QUICKNODE_URL',
  'REACT_APP_ETHEREUM_RPC',
  'MAINNET_RPC_URL',
  'RPC_URL_1',
] as const

/** 与 `packages/uniswap/.../chainInfo.getQuicknodeEndpointUrl` 主网形态一致（Mainnet 无链中缀）。 */
function addQuicknodeMainnetHostFromEndpointParts(hosts: Set<string>): void {
  const name =
    readReactAppEnvVar('REACT_APP_QUICKNODE_ENDPOINT_NAME')?.trim() ||
    process.env.QUICKNODE_ENDPOINT_NAME?.trim()
  const token =
    readReactAppEnvVar('REACT_APP_QUICKNODE_ENDPOINT_TOKEN')?.trim() ||
    process.env.QUICKNODE_ENDPOINT_TOKEN?.trim()
  if (!name || !token) {
    return
  }
  try {
    hosts.add(new URL(`https://${name}.quiknode.pro/${token}`).hostname.toLowerCase())
  } catch {
    // ignore
  }
}

function ethereumMainnetRpcHostsFromEnv(): string[] {
  const hosts = new Set<string>()
  for (const key of ETHEREUM_RPC_URL_ENV_KEYS) {
    const raw = (key.startsWith('REACT_APP_') ? readReactAppEnvVar(key) : process.env[key])?.trim()
    if (!raw) {
      continue
    }
    try {
      hosts.add(new URL(raw).hostname.toLowerCase())
    } catch {
      // 非 URL 则跳过
    }
  }
  addQuicknodeMainnetHostFromEndpointParts(hosts)
  // CI / 极简 env 未注入时：与 `.env.defaults` 默认 Infura + Alchemy 主机一致
  if (hosts.size === 0) {
    hosts.add('mainnet.infura.io')
    hosts.add('eth-mainnet.g.alchemy.com')
  }
  // `REACT_APP_RPC_USE_BACKEND_PROXY=true` 时浏览器走同源 `/api/rpc`，主机为 dev server（见 `constants/rpcProxy.ts`）
  if (readReactAppEnvVar('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true') {
    hosts.add('localhost')
    hosts.add('127.0.0.1')
    const origin = readReactAppEnvVar('REACT_APP_DOMAIN') ?? process.env.DOMAIN
    if (origin) {
      try {
        hosts.add(new URL(origin).hostname.toLowerCase())
      } catch {
        // ignore
      }
    }
  }
  return [...hosts]
}

/** 仅 swap + 关 EmbeddedWallet，避免多余落地页/路由。 */
function identiconSwapUrl(): string {
  const q = new URLSearchParams({
    featureFlagOverrideOff: getFeatureFlagName(FeatureFlags.EmbeddedWallet),
  })
  return `/swap?${q.toString()}`
}

/**
 * `useUnitagsAddressQuery` → GET，URL 含 unitags 且含 address（path 或 query）。
 * 在 `goto` 前挂上 waiter，避免竞态（响应早于断言注册）。
 */
function isUnitagsAddressLookupResponse(response: Response): boolean {
  if (response.request().method() !== 'GET') {
    return false
  }
  let url: string
  try {
    url = response.url().toLowerCase()
  } catch {
    return false
  }
  if (!url.includes('unitag')) {
    return false
  }
  if (!url.includes('address')) {
    return false
  }
  return response.status() > 0 && response.status() < 500
}

function createIsEthereumJsonRpcEthCallResponse(allowedHosts: string[]) {
  const hostSet = new Set(allowedHosts.map((h) => h.toLowerCase()))
  return function isEthereumJsonRpcEthCallResponse(response: Response): boolean {
    const req = response.request()
    if (req.method() !== 'POST') {
      return false
    }
    let host: string
    try {
      host = new URL(response.url()).hostname.toLowerCase()
    } catch {
      return false
    }
    if (!hostSet.has(host)) {
      return false
    }
    const body = req.postData()
    if (!body || !body.includes('jsonrpc') || !body.includes('eth_call')) {
      return false
    }
    return response.status() > 0 && response.status() < 500
  }
}

/**
 * Minimal browser check: navbar `StatusIcon` mounts `Identicon`; after unitags/ENS settle,
 * the loading spinner gives way to the generated avatar (Unicon) SVG.
 */
test.describe('Identicon', () => {
  test('navbar identicon leaves loading state and shows SVG', async ({ page, anvil: _anvil }) => {
    const url = identiconSwapUrl()
    const rpcHosts = ethereumMainnetRpcHostsFromEnv()
    const isEthCallOnConfiguredRpc = createIsEthereumJsonRpcEthCallResponse(rpcHosts)

    const unitagsAddressDone = page.waitForResponse(isUnitagsAddressLookupResponse, { timeout: 45_000 })
    const ensEthCallDone = page.waitForResponse(isEthCallOnConfiguredRpc, { timeout: 60_000 })

    await page.goto(url, { waitUntil: 'domcontentloaded' })

    const [unitagsResponse, ethCallResponse] = await Promise.all([unitagsAddressDone, ensEthCallDone])
    if (!unitagsResponse.ok()) {
      throw new Error(
        `unitags address lookup should succeed (got HTTP ${unitagsResponse.status()} ${unitagsResponse.url()})`,
      )
    }
    if (!ethCallResponse.ok()) {
      throw new Error(
        `ENS/eth_call RPC should succeed (got HTTP ${ethCallResponse.status()} ${ethCallResponse.url()})`,
      )
    }

    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({ timeout: 25_000 })

    const statusIcon = page.getByTestId(TestID.StatusIconRoot)
    await expect(statusIcon).toBeVisible({ timeout: 10_000 })

    // 网络已 settle；此处主要消化布局与 paint
    await expect(statusIcon.getByTestId(TestID.IdenticonLoader)).toBeHidden({ timeout: 45_000 })
    await expect(statusIcon.locator('svg').first()).toBeVisible({ timeout: 15_000 })
  })
})
