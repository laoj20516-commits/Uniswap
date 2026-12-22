/**
 * Live verification: Playwright E2E fork probe at pinned mainnet block.
 * Run: node --test scripts/playwrightE2eForkProbe.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { isRejectedPlaywrightE2eForkUrl, resolveAnvilForkUrlCandidates } from './anvilForkUrlCandidates.mjs'
import { isFlakyPublicForkRpcUrl, reorderForkUrlsByProbe } from './probeRpcUrl.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

test('Playwright E2E fork probe selects stable archive RPC at pinned block', async () => {
  const repoRoot = getRepoRootDir()
  const pinnedPath = join(repoRoot, 'apps/web/src/test-fixtures/chain/pinned-blocks.json')
  const pinned = JSON.parse(readFileSync(pinnedPath, 'utf8'))
  const blockDec = pinned?.mainnet?.forkBlockNumber
  assert.ok(blockDec, 'pinned mainnet forkBlockNumber required')
  const blockNumberHex = `0x${Number.parseInt(String(blockDec), 10).toString(16)}`

  const candidates = resolveAnvilForkUrlCandidates({
    mode: 'mainnet',
    env: {},
    preferEnvRpc: false,
    quickNodeUrl: null,
    playwrightE2e: true,
    repoRoot,
  })

  assert.ok(candidates.length > 0)
  assert.ok(candidates.every((url) => !isRejectedPlaywrightE2eForkUrl(url)))
  assert.equal(candidates.includes('https://ethereum-public.nodies.app'), false)

  const ordered = await reorderForkUrlsByProbe(candidates, {
    expectedChainIdHex: '0x1',
    blockNumberHex,
    maxProbes: 16,
    preserveCandidateOrder: true,
    requireForkBootstrap: true,
  })

  const first = ordered[0]
  assert.ok(first, 'expected a working fork URL after probe')
  assert.equal(isFlakyPublicForkRpcUrl(first), false)
  assert.notEqual(first, 'https://ethereum-public.nodies.app')
  assert.notEqual(first, 'https://rpc.eth.gateway.fm')
  assert.equal(
    first,
    'https://rpc.mevblocker.io',
    `expected Anvil-safe archive fork first, got ${first}`,
  )
})
