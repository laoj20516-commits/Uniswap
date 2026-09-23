/**
 * @see resolve-playwright-anvil-fork-url.mjs
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL,
  resolvePlaywrightAnvilForkUrl,
} from './resolve-playwright-anvil-fork-url.mjs'

describe('resolvePlaywrightAnvilForkUrl', () => {
  it('defaults to stable E2E public RPC (not dev .env Infura)', () => {
    assert.equal(
      resolvePlaywrightAnvilForkUrl({
        MAINNET_RPC_URL: 'https://mainnet.infura.io/v3/dev-key',
        ETH_RPC_URL: 'https://mainnet.infura.io/v3/other',
        ANVIL_FORK_URL: 'https://mainnet.infura.io/v3/explicit',
      }),
      DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL,
    )
    assert.equal(DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL, 'https://cloudflare-eth.com')
  })

  it('honors allowed PLAYWRIGHT_ANVIL_FORK_URL override', () => {
    assert.equal(
      resolvePlaywrightAnvilForkUrl({
        PLAYWRIGHT_ANVIL_FORK_URL: 'https://cloudflare-eth.com',
        MAINNET_RPC_URL: 'https://mainnet.infura.io/v3/ignored',
      }),
      'https://cloudflare-eth.com',
    )
  })

  it('rejects flaky PLAYWRIGHT_ANVIL_FORK_URL override (nodies)', () => {
    assert.equal(
      resolvePlaywrightAnvilForkUrl({
        PLAYWRIGHT_ANVIL_FORK_URL: 'https://ethereum-public.nodies.app',
      }),
      DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL,
    )
  })

  it('rejects pruned archive PLAYWRIGHT_ANVIL_FORK_URL override (1rpc)', () => {
    assert.equal(
      resolvePlaywrightAnvilForkUrl({
        PLAYWRIGHT_ANVIL_FORK_URL: 'https://1rpc.io/eth',
      }),
      DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL,
    )
  })
})
