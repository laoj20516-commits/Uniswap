/**
 * Anvil fork URL resolution unit tests.
 * Run: `yarn test:anvil-fork-scripts` or `node --test scripts/anvilForkUrlCandidates.test.mjs`
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildMainnetForkPublicFallbackUrlsE2e,
  expandAnvilForkUrlCandidatesForPinnedRefresh,
  filterArchiveForkCandidates,
  isInfuraRpcUrl,
  isRejectedPlaywrightE2eForkUrl,
  resolveAnvilForkUrlCandidates,
  uniqNonEmptyUrls,
} from './anvilForkUrlCandidates.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

describe('anvilForkUrlCandidates', () => {
  it('should exclude Infura when archive alternatives exist', () => {
    const ordered = filterArchiveForkCandidates([
      'https://mainnet.infura.io/v3/key',
      'https://thrumming.example.quiknode.pro/token',
      'https://eth-mainnet.g.alchemy.com/v2/key',
    ])
    assert.deepEqual(ordered, [
      'https://thrumming.example.quiknode.pro/token',
      'https://eth-mainnet.g.alchemy.com/v2/key',
    ])
  })

  it('should append preserved Infura after non-Infura candidates by default', () => {
    const infura = 'https://mainnet.infura.io/v3/archive'
    assert.deepEqual(
      filterArchiveForkCandidates(
        [
          'https://name.quiknode.pro/token',
          'https://eth-mainnet.g.alchemy.com/v2/key',
          infura,
        ],
        { preserve: [infura] },
      ),
      [
        'https://name.quiknode.pro/token',
        'https://eth-mainnet.g.alchemy.com/v2/key',
        infura,
      ],
    )
  })

  it('should try preserved Infura first when preferPreservedFirst is set', () => {
    const infura = 'https://mainnet.infura.io/v3/archive'
    assert.deepEqual(
      filterArchiveForkCandidates(
        [
          'https://name.quiknode.pro/token',
          'https://eth-mainnet.g.alchemy.com/v2/key',
          infura,
        ],
        { preserve: [infura], preferPreservedFirst: true },
      ),
      [
        infura,
        'https://name.quiknode.pro/token',
        'https://eth-mainnet.g.alchemy.com/v2/key',
      ],
    )
  })

  it('should keep Infura only when it is the sole configured fork URL', () => {
    assert.deepEqual(filterArchiveForkCandidates(['https://mainnet.infura.io/v3/key']), [
      'https://mainnet.infura.io/v3/key',
    ])
  })

  it('should prefer QuickNode then Alchemy for mainnet when ANVIL_FORK_URL is unset', () => {
    const infura = 'https://mainnet.infura.io/v3/key'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {
        MAINNET_RPC_URL: infura,
        REACT_APP_ALCHEMY_ETHEREUM_RPC: 'https://eth-mainnet.g.alchemy.com/v2/key',
      },
      preferEnvRpc: false,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.ok(urls[0].includes('quiknode.pro'))
    const infuraIdx = urls.indexOf(infura)
    const alchemyIdx = urls.indexOf('https://eth-mainnet.g.alchemy.com/v2/key')
    assert.ok(infuraIdx >= 0)
    assert.ok(alchemyIdx >= 0)
    // Infura demoted behind non-Infura archive + public fallbacks (Anvil fork volume / 429).
    assert.ok(infuraIdx > alchemyIdx)
    // Tenderly public is Anvil-unsafe (TLS eof) — never auto-selected.
    assert.equal(urls.includes('https://gateway.tenderly.co/public/mainnet'), false)
    assert.equal(isInfuraRpcUrl(urls[0]), false)
  })

  it('should demote Infura MAINNET_RPC_URL behind Alchemy when preferEnvRpc (Anvil fork volume)', () => {
    const infura = 'https://mainnet.infura.io/v3/archive'
    const alchemy = 'https://eth-mainnet.g.alchemy.com/v2/key'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {
        MAINNET_RPC_URL: infura,
        REACT_APP_ALCHEMY_ETHEREUM_RPC: alchemy,
      },
      preferEnvRpc: true,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], alchemy)
    assert.ok(urls.includes(infura))
    assert.ok(urls.indexOf(infura) > urls.indexOf(alchemy))
    assert.ok(urls.includes('https://name.quiknode.pro/token'))
  })

  it('should prefer non-Infura MAINNET_RPC_URL first when ANVIL_PREFER_ENV_RPC_FOR_FORK is enabled', () => {
    const alchemy = 'https://eth-mainnet.g.alchemy.com/v2/archive'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {
        MAINNET_RPC_URL: alchemy,
      },
      preferEnvRpc: true,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], alchemy)
    assert.ok(urls.includes('https://name.quiknode.pro/token'))
  })

  it('should demote Infura BASE_RPC_URL behind QuickNode when preferEnvRpc', () => {
    const infura = 'https://base-mainnet.infura.io/v3/archive'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'base',
      env: {
        BASE_RPC_URL: infura,
        REACT_APP_RPC_URL_8453: 'https://base-rpc.publicnode.com',
        GRAPH_NODE_BASE_RPC_URL: 'https://base-mainnet.infura.io/v3/graph-only',
      },
      preferEnvRpc: true,
      quickNodeUrl: 'https://name.base-mainnet.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], 'https://name.base-mainnet.quiknode.pro/token')
    assert.ok(urls.includes(infura))
    assert.ok(urls.includes('https://base-rpc.publicnode.com'))
    assert.equal(urls.some((u) => u.includes('graph-only')), false)
  })

  it('should append Base public fallbacks after env fork URLs', () => {
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'base',
      env: {
        BASE_RPC_URL: 'https://base-mainnet.infura.io/v3/archive',
        REACT_APP_RPC_URL_8453: 'https://base-rpc.publicnode.com',
      },
      preferEnvRpc: true,
      quickNodeUrl: 'https://name.base-mainnet.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], 'https://name.base-mainnet.quiknode.pro/token')
    assert.ok(urls.includes('https://base-mainnet.infura.io/v3/archive'))
    assert.ok(urls.includes('https://mainnet.base.org'))
    assert.ok(urls.includes('https://1rpc.io/base'))
  })

  it('should append mainnet public fallbacks after env fork URLs', () => {
    const infura = 'https://mainnet.infura.io/v3/archive'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {
        MAINNET_RPC_URL: infura,
        REACT_APP_ALCHEMY_ETHEREUM_RPC: 'https://eth-mainnet.g.alchemy.com/v2/key',
      },
      preferEnvRpc: true,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], 'https://eth-mainnet.g.alchemy.com/v2/key')
    assert.ok(urls.includes(infura))
    assert.ok(urls.indexOf(infura) > 0)
    assert.equal(urls.includes('https://gateway.tenderly.co/public/mainnet'), false)
    assert.ok(urls.includes('https://rpc.ankr.com/eth'))
    assert.ok(urls.includes('https://1rpc.io/eth'))
    assert.ok(urls.length >= 10)
  })

  it('should prefer explicit ANVIL_FORK_URL then keep archive fallbacks (not sole URL)', () => {
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: { ANVIL_FORK_URL: 'https://mainnet.infura.io/v3/explicit' },
      preferEnvRpc: false,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: false,
    })
    assert.equal(urls[0], 'https://mainnet.infura.io/v3/explicit')
    assert.ok(urls.length > 1)
    assert.ok(urls.includes('https://name.quiknode.pro/token'))
  })

  it('should append public fallbacks for pinned refresh when ANVIL_FORK_URL is preferred spawn candidate', () => {
    const primary = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: { ANVIL_FORK_URL: 'https://eth-mainnet.g.alchemy.com/v2/key' },
      preferEnvRpc: true,
      quickNodeUrl: null,
      playwrightE2e: false,
    })
    assert.equal(primary[0], 'https://eth-mainnet.g.alchemy.com/v2/key')
    assert.ok(primary.length > 1)
    const expanded = expandAnvilForkUrlCandidatesForPinnedRefresh('mainnet', primary)
    assert.equal(expanded[0], 'https://eth-mainnet.g.alchemy.com/v2/key')
    assert.ok(expanded.length > 1)
    assert.ok(expanded.includes('https://cloudflare-eth.com'))
    assert.ok(expanded.includes('https://1rpc.io/eth'))
    assert.equal(expanded.includes('https://gateway.tenderly.co/public/mainnet'), false)
  })

  it('should ignore explicit Infura ANVIL_FORK_URL under Playwright E2E and use stable fallbacks', () => {
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: { ANVIL_FORK_URL: 'https://mainnet.infura.io/v3/explicit' },
      preferEnvRpc: true,
      quickNodeUrl: null,
      playwrightE2e: true,
    })
    assert.ok(!urls[0].includes('infura.io'))
    assert.equal(urls[0], 'https://rpc.mevblocker.io')
  })

  it('should ignore .env.local QuikNode ANVIL_FORK_URL under Playwright E2E so public fallbacks can run', () => {
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: { ANVIL_FORK_URL: 'https://solitary-hidden-voice.quiknode.pro/token' },
      preferEnvRpc: false,
      quickNodeUrl: null,
      playwrightE2e: true,
    })
    assert.equal(urls[0], 'https://rpc.mevblocker.io')
    assert.ok(urls.length > 1)
    assert.equal(urls.includes('https://solitary-hidden-voice.quiknode.pro/token'), false)
  })

  it('should honor PLAYWRIGHT_ANVIL_FORK_URL under E2E and keep public fallbacks', () => {
    const preferred = 'https://cloudflare-eth.com'
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {
        ANVIL_FORK_URL: 'https://name.quiknode.pro/token',
        PLAYWRIGHT_ANVIL_FORK_URL: preferred,
      },
      preferEnvRpc: false,
      quickNodeUrl: null,
      playwrightE2e: true,
    })
    assert.equal(urls[0], preferred)
    assert.ok(urls.includes('https://rpc.mevblocker.io'))
  })

  it('should exclude flaky and Infura fork URLs from Playwright E2E candidates', () => {
    assert.equal(isRejectedPlaywrightE2eForkUrl('https://ethereum-public.nodies.app'), true)
    assert.equal(isRejectedPlaywrightE2eForkUrl('https://mainnet.infura.io/v3/key'), true)
    assert.equal(isRejectedPlaywrightE2eForkUrl('https://1rpc.io/eth'), true)
    assert.equal(isRejectedPlaywrightE2eForkUrl('https://ethereum.publicnode.com'), true)

    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {},
      preferEnvRpc: false,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: true,
    })
    assert.ok(urls.every((url) => !isRejectedPlaywrightE2eForkUrl(url)))
    assert.equal(urls.includes('https://ethereum-public.nodies.app'), false)
    assert.equal(urls.includes('https://ethereum-rpc.publicnode.com'), false)
    assert.equal(urls.includes('https://ethereum.publicnode.com'), false)
    assert.equal(urls.includes('https://1rpc.io/eth'), false)
    assert.equal(urls.includes('https://rpc.eth.gateway.fm'), false)
  })

  it('should prefer E2E public fallbacks before QuickNode when playwrightE2e is true', () => {
    const urls = resolveAnvilForkUrlCandidates({
      mode: 'mainnet',
      env: {},
      preferEnvRpc: false,
      quickNodeUrl: 'https://name.quiknode.pro/token',
      playwrightE2e: true,
    })
    assert.equal(urls[0], 'https://rpc.mevblocker.io')
    assert.ok(urls.indexOf('https://name.quiknode.pro/token') > urls.indexOf('https://rpc.mevblocker.io'))
  })

  it('should build E2E fallbacks from chainlist with drpc demoted after stable URLs', () => {
    const urls = buildMainnetForkPublicFallbackUrlsE2e(getRepoRootDir())
    assert.equal(urls[0], 'https://rpc.mevblocker.io')
    assert.ok(urls.includes('https://cloudflare-eth.com'))
    assert.ok(urls.includes('https://eth-mainnet.g.alchemy.com/v2/demo'))
    assert.equal(urls.includes('https://rpc.payload.de'), false)
    assert.equal(urls.includes('https://ethereum-public.nodies.app'), false)
    assert.equal(urls.includes('https://rpc.eth.gateway.fm'), false)
    const drpcIdx = urls.indexOf('https://eth.drpc.org')
    const alchemyIdx = urls.indexOf('https://eth-mainnet.g.alchemy.com/v2/demo')
    if (drpcIdx >= 0) {
      assert.ok(drpcIdx > alchemyIdx)
    }
  })

  it('should dedupe fork URL candidates', () => {
    assert.deepEqual(uniqNonEmptyUrls(['https://a.example', 'https://a.example', '']), [
      'https://a.example',
    ])
  })
})
