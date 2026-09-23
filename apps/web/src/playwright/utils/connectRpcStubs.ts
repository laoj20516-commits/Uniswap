import fs from 'node:fs/promises'
import path from 'node:path'
import type { Page, Route } from '@playwright/test'

const cypressFixturesDir = path.resolve(__dirname, '../../../cypress/fixtures')
const playwrightGetPositionFixture = path.resolve(__dirname, '../mocks/rest/positions/get_position.json')

function isClosedListPositionsRequest(body: unknown): boolean {
  if (!body || typeof body !== 'object') {
    return false
  }
  const statuses = (body as { positionStatuses?: unknown }).positionStatuses
  if (!Array.isArray(statuses)) {
    return false
  }
  return statuses.some((status) => String(status).includes('CLOSED'))
}

async function readListPositionsOpenBody(openFixturePath?: string): Promise<string> {
  if (openFixturePath) {
    return fs.readFile(openFixturePath, 'utf8')
  }
  const getPositionRaw = await fs.readFile(playwrightGetPositionFixture, 'utf8')
  const getPositionJson = JSON.parse(getPositionRaw) as { position?: unknown }
  if (!getPositionJson.position) {
    throw new Error(`Expected { position } in ${playwrightGetPositionFixture}`)
  }
  return JSON.stringify({ positions: [getPositionJson.position] })
}

/** Playwright equivalent of Cypress `cy.interceptListPositions`. */
export async function stubListPositions(
  page: Page,
  options: { openFixture?: string; closedFixture?: string } = {},
): Promise<void> {
  const openFixturePath = options.openFixture
    ? path.join(cypressFixturesDir, options.openFixture)
    : undefined
  const openBody = await readListPositionsOpenBody(openFixturePath)
  const closedPath = path.join(
    cypressFixturesDir,
    options.closedFixture ?? 'mini-portfolio/list_positions_empty.json',
  )

  await page.route('**/v2/pools.v1.PoolsService/ListPositions', async (route) => {
    const body = route.request().postDataJSON()
    if (isClosedListPositionsRequest(body)) {
      await route.fulfill({ path: closedPath })
      return
    }
    await route.fulfill({
      contentType: 'application/json',
      body: openBody,
    })
  })
}

/**
 * Stub GetPosition for position detail E2E.
 * When REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true, the app loads pools REST from
 * `/connect-rest-fixtures/*.json` — routeApiPath on `/v2/.../GetPosition` alone is not enough.
 *
 * Pass `tokenId`/`owner` to align the stub with an Anvil-minted V4 NFT (mutate flows).
 */
export async function stubGetPosition(
  page: Page,
  options: {
    fixturePath?: string
    tokenId?: string
    owner?: string
    feeTier?: string
    tickSpacing?: string
    tickLower?: string
    tickUpper?: string
    /** Live pool sqrtPriceX96 — must match Anvil/StateView or increase deposit math drifts. */
    currentPrice?: string
    currentTick?: string
  } = {},
): Promise<void> {
  const fixturePath = options.fixturePath ?? playwrightGetPositionFixture
  const rawText = await fs.readFile(fixturePath, 'utf8')
  const rawJson = JSON.parse(rawText) as Record<string, unknown>
  const patched = patchGetPositionFixture(rawJson, options)
  const connectRpcBody = JSON.stringify(patched)
  const connectRestFixtureBody = JSON.stringify(
    patched.data != null ? patched : { data: patched },
  )

  const fulfillConnectRestFixture = async (route: Route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: connectRestFixtureBody,
    })
  }
  const fulfillConnectRpc = async (route: Route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: connectRpcBody,
    })
  }

  await page.route('**/v2/pools.v1.PoolsService/GetPosition', fulfillConnectRpc)
  await page.route('**/connect-rest-fixtures/GetPosition*.json', fulfillConnectRestFixture)
}

function patchGetPositionFixture(
  raw: Record<string, unknown>,
  options: {
    tokenId?: string
    owner?: string
    feeTier?: string
    tickSpacing?: string
    tickLower?: string
    tickUpper?: string
    currentPrice?: string
    currentTick?: string
  },
): Record<string, unknown> {
  const hasPatch =
    options.tokenId != null ||
    options.owner != null ||
    options.feeTier != null ||
    options.tickSpacing != null ||
    options.tickLower != null ||
    options.tickUpper != null ||
    options.currentPrice != null ||
    options.currentTick != null
  if (!hasPatch) {
    return raw
  }
  const clone = structuredClone(raw) as {
    data?: { position?: Record<string, unknown> }
    position?: Record<string, unknown>
  }
  const position = clone.data?.position ?? clone.position
  if (!position || typeof position !== 'object') {
    return raw
  }
  const v4 = position.v4Position as { poolPosition?: Record<string, unknown> } | undefined
  const pool = v4?.poolPosition
  if (pool && typeof pool === 'object') {
    if (options.tokenId != null) {
      pool.tokenId = options.tokenId
    }
    if (options.owner != null) {
      pool.owner = options.owner
    }
    if (options.feeTier != null) {
      pool.feeTier = options.feeTier
    }
    if (options.tickSpacing != null) {
      pool.tickSpacing = options.tickSpacing
    }
    if (options.tickLower != null) {
      pool.tickLower = options.tickLower
    }
    if (options.tickUpper != null) {
      pool.tickUpper = options.tickUpper
    }
    if (options.currentPrice != null) {
      pool.currentPrice = options.currentPrice
    }
    if (options.currentTick != null) {
      pool.currentTick = options.currentTick
    }
  }
  return clone as Record<string, unknown>
}

/** Match same-origin `/v2/.../HookList` and legacy `/api/v2/.../HookList` (absolute or relative). */
export const HOOK_LIST_CONNECT_RPC_PATH = '**/uniswap.liquidity.v2.LiquidityService/HookList**'

export type HookListE2eHook = {
  address: string
  chain?: string
  chainId: number
  name: string
  description?: string
  verifiedSource?: boolean
  flags?: Record<string, boolean>
}

/** Stub ConnectRPC HookList for create-position registry E2E. */
export async function stubHookList(page: Page, hooks: HookListE2eHook[] = []): Promise<void> {
  const body = JSON.stringify({ hooks })
  // Same glob style as ListPositions / GetPosition — matches `/v2` and `/api/v2` path prefixes.
  await page.route(HOOK_LIST_CONNECT_RPC_PATH, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
      },
      body,
    })
  })
}
