import {
  findRouteByPath,
  getCloudflareRoutePatterns,
  isNFTRoutesEnabled,
  routes,
  type RouteDefinition,
  type RouterConfig,
} from 'pages/RouteDefinitions'
import { paths } from 'pages/paths'
import type { ReactElement } from 'react'
import { EXTENSION_PASSKEY_AUTH_PATH } from 'uniswap/src/features/passkey/constants'
import { isPlaywrightEnv } from 'utilities/src/environment'
import { mocked } from 'test-utils/mocked'
import { Navigate } from 'react-router-dom'

jest.mock('utilities/src/environment', () => {
  const actual = jest.requireActual<typeof import('utilities/src/environment')>('utilities/src/environment')
  return {
    ...actual,
    isPlaywrightEnv: jest.fn(actual.isPlaywrightEnv),
  }
})

function routeByPath(path: string): RouteDefinition | undefined {
  return routes.find((route) => route.path === path)
}

describe('getCloudflareRoutePatterns', () => {
  it('should match paths.ts exactly', () => {
    expect([...paths].sort()).toEqual([...getCloudflareRoutePatterns()].sort())
  })

  it('should exclude SPA fallbacks and Playwright-only routes', () => {
    const patterns = getCloudflareRoutePatterns()
    expect(patterns).not.toContain('*')
    expect(patterns).not.toContain('/not-found')
    expect(patterns).not.toContain('/__playwright__/tooltip')
  })
})

describe('findRouteByPath', () => {
  const directPathCases: Array<{ pathname: string; expectedRoutePath: string }> = [
    { pathname: '/', expectedRoutePath: '/' },
    { pathname: '/swap', expectedRoutePath: '/swap' },
    { pathname: '/limit', expectedRoutePath: '/limit' },
    { pathname: '/buy', expectedRoutePath: '/buy' },
    { pathname: '/send', expectedRoutePath: '/send' },
    { pathname: '/limits', expectedRoutePath: '/limits' },
    { pathname: '/positions', expectedRoutePath: '/positions' },
    { pathname: '/positions/v3/ethereum/12345', expectedRoutePath: '/positions/v3/:chainName/:tokenId' },
    { pathname: '/positions/v4/ethereum/1', expectedRoutePath: '/positions/v4/:chainName/:tokenId' },
    {
      pathname: '/positions/v2/ethereum/0x004375Dff511095CC5A197A54140a24eFEF3A416',
      expectedRoutePath: '/positions/v2/:chainName/:pairAddress',
    },
    { pathname: '/explore/tokens/ethereum/0x0000000000000000000000000000000000000000', expectedRoutePath: '/explore/tokens/:chainName/:tokenAddress' },
    { pathname: '/explore/pools/ethereum/0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640', expectedRoutePath: '/explore/pools/:chainName/:poolAddress' },
    { pathname: '/tokens', expectedRoutePath: '/tokens' },
    { pathname: '/migrate/v2', expectedRoutePath: '/migrate/v2' },
    { pathname: '/migrate/v2/0xabc', expectedRoutePath: '/migrate/v2/:address' },
    { pathname: '/migrate/v3/ethereum/99', expectedRoutePath: '/migrate/v3/:chainName/:tokenId' },
    { pathname: '/remove/123', expectedRoutePath: '/remove/:tokenId' },
    { pathname: '/remove/v2/ETH/USDC', expectedRoutePath: '/remove/v2/:currencyIdA/:currencyIdB' },
    { pathname: '/pool', expectedRoutePath: '/pool' },
    { pathname: '/pool/v2/find', expectedRoutePath: '/pool/v2/find' },
    { pathname: '/pools', expectedRoutePath: '/pools' },
    { pathname: '/nfts', expectedRoutePath: '/nfts' },
    { pathname: '/nfts/profile', expectedRoutePath: '/nfts/profile' },
    { pathname: '/nfts/collection/0xabc', expectedRoutePath: '/nfts/collection/:contractAddress' },
    { pathname: '/nfts/collection/0xabc/activity', expectedRoutePath: '/nfts/collection/:contractAddress/activity' },
    { pathname: '/nfts/asset/0xabc/1', expectedRoutePath: '/nfts/asset/:contractAddress/:tokenId' },
    { pathname: EXTENSION_PASSKEY_AUTH_PATH, expectedRoutePath: EXTENSION_PASSKEY_AUTH_PATH },
    { pathname: '/manage/passkey/0xwallet', expectedRoutePath: '/manage/passkey/:walletAddress' },
    { pathname: '/not-found', expectedRoutePath: '/not-found' },
    { pathname: '/create-proposal', expectedRoutePath: '/create-proposal' },
    { pathname: '/vote/foo', expectedRoutePath: '/vote/*' },
  ]

  it.each(directPathCases)(
    'should resolve $pathname to route $expectedRoutePath',
    ({ pathname, expectedRoutePath }) => {
      expect(findRouteByPath(pathname)?.path).toBe(expectedRoutePath)
    },
  )

  const nestedExploreCases = [
    '/explore/tokens',
    '/explore/pools',
    '/explore/transactions',
    '/explore/ethereum',
    '/explore/tokens/ethereum',
    '/explore/pools/ethereum',
  ]

  it.each(nestedExploreCases)('should resolve nested explore path %s', (pathname) => {
    expect(findRouteByPath(pathname)?.path).toBe('/explore')
  })

  const nestedAddCases = [
    '/add',
    '/add/ETH',
    '/add/ETH/USDC',
    '/add/ETH/USDC/3000',
    '/add/ETH/USDC/3000/42',
    '/add/v2',
    '/add/v2/ETH',
    '/add/v2/ETH/USDC',
  ]

  it.each(nestedAddCases)('should resolve nested add-liquidity path %s', (pathname) => {
    const route = findRouteByPath(pathname)
    expect(route?.path).toMatch(/^\/add/)
  })

  it('should resolve /positions/create/v4 to positions create route', () => {
    expect(findRouteByPath('/positions/create/v4')?.path).toBe('/positions/create')
  })

  it('should resolve legacy token redirects to redirect explore route', () => {
    expect(findRouteByPath('/tokens/ethereum')?.path).toBe('/tokens/:chainName')
    expect(findRouteByPath('/tokens/ethereum/0x0')?.path).toBe('/tokens/:chainName/:tokenAddress')
  })

  it('should resolve unknown paths to catch-all route for SPA redirect', () => {
    expect(findRouteByPath('/this-route-does-not-exist')?.path).toBe('*')
    expect(findRouteByPath('/completely-unknown/deep/path')?.path).toBe('*')
  })
})

describe('legacy bookmark redirects', () => {
  const legacyPathCases = [
    { pathname: '/pool/new', routePath: '/pool/new', redirectTo: '/positions/create' },
    { pathname: '/pools/new', routePath: '/pools/new', redirectTo: '/positions/create' },
    { pathname: '/pools/v2', routePath: '/pools/v2', redirectTo: '/pool/v2' },
    { pathname: '/increase', routePath: '/increase', redirectTo: '/positions' },
  ] as const

  it.each(legacyPathCases)(
    'should resolve legacy bookmark $pathname',
    ({ pathname, routePath }) => {
      expect(findRouteByPath(pathname)?.path).toBe(routePath)
    },
  )

  it.each(legacyPathCases)(
    'should Navigate from $pathname to $redirectTo',
    ({ routePath, redirectTo }) => {
      const element = routeByPath(routePath)?.getElement({}) as ReactElement
      expect(element.type).toBe(Navigate)
      expect(element.props).toMatchObject({ to: redirectTo, replace: true })
    },
  )

  it('should resolve /increase/:tokenId via legacy position redirect helper', () => {
    expect(findRouteByPath('/increase/12345')?.path).toBe('/increase/:tokenId')
  })

  it('should include legacy bookmarks in Cloudflare route patterns', () => {
    const patterns = getCloudflareRoutePatterns()
    expect(patterns).toEqual(
      expect.arrayContaining([
        '/pool/new',
        '/pools/new',
        '/pools/v2',
        '/increase',
        '/increase/:tokenId',
      ]),
    )
  })
})

describe('route enabled gates', () => {
  const defaultConfig: RouterConfig = {}

  beforeEach(() => {
    sessionStorage.clear()
    mocked(isPlaywrightEnv).mockReset()
  })

  it('should enable NFT routes by default', () => {
    expect(isNFTRoutesEnabled()).toBe(true)
    expect(routeByPath('/nfts')?.enabled(defaultConfig)).toBe(true)
  })

  it('should disable NFT routes when sessionStorage flag is set', () => {
    sessionStorage.setItem('shouldDisableNFTRoutes', JSON.stringify(true))
    expect(isNFTRoutesEnabled()).toBe(false)
    expect(routeByPath('/nfts')?.enabled(defaultConfig)).toBe(false)
  })

  it('should enable passkey management only when embedded wallet flag is on', () => {
    const passkeyRoute = routeByPath('/manage/passkey/:walletAddress')
    expect(passkeyRoute?.enabled({ isEmbeddedWalletEnabled: false })).toBe(false)
    expect(passkeyRoute?.enabled({ isEmbeddedWalletEnabled: true })).toBe(true)
  })

  it('should enable Playwright tooltip harness only in Playwright env', () => {
    const playwrightRoute = routeByPath('/__playwright__/tooltip')

    mocked(isPlaywrightEnv).mockReturnValue(false)
    expect(playwrightRoute?.enabled(defaultConfig)).toBe(false)

    mocked(isPlaywrightEnv).mockReturnValue(true)
    expect(playwrightRoute?.enabled(defaultConfig)).toBe(true)
  })
})

describe('route metadata', () => {
  it('should return non-empty titles and descriptions for primary trading routes', () => {
    const swapRoute = routeByPath('/swap')
    expect(swapRoute?.getTitle('/swap').length).toBeGreaterThan(0)
    expect(swapRoute?.getDescription('/swap').length).toBeGreaterThan(0)
  })

  it('should navigate home with hash when browser router hash is present', () => {
    const homeRoute = routeByPath('/')
    const element = homeRoute?.getElement({
      browserRouterEnabled: true,
      hash: '#/swap',
    })
    expect(element).toBeTruthy()
  })
})
