import { describe, expect, it } from '@jest/globals'
import { QueryClient } from '@tanstack/react-query'
import { getIsPermissionedTokenFromCache } from 'uniswap/src/data/apiClients/tradingApi/getIsPermissionedTokenFromCache'
import { seedKnownPermissionedTokens } from 'uniswap/src/data/apiClients/tradingApi/permissionedTokenStatusCache'
import { resolveUniversalRouterVersionHeader } from 'uniswap/src/data/apiClients/tradingApi/universalRouterVersionHeader'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { UNIVERSAL_ROUTER_VERSION_PERMISSIONED } from 'uniswap/src/data/tradingApi/types/checkPermissions'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

describe('resolveUniversalRouterVersionHeader', () => {
  it('should return 2.2.0 when isPermissionedToken is true', () => {
    expect(
      resolveUniversalRouterVersionHeader({ v4Enabled: true, isPermissionedToken: true }),
    ).toBe(UNIVERSAL_ROUTER_VERSION_PERMISSIONED)
  })

  it('should return 2.0 when v4Enabled and not permissioned', () => {
    expect(resolveUniversalRouterVersionHeader({ v4Enabled: true })).toBe('2.0')
  })

  it('should return 1.2 when v4 is disabled and not permissioned', () => {
    expect(resolveUniversalRouterVersionHeader({ v4Enabled: false })).toBe('1.2')
  })
})

describe('getIsPermissionedTokenFromCache', () => {
  it('should read from persistent permissioned-token status cache', () => {
    const queryClient = new QueryClient()
    seedKnownPermissionedTokens({
      queryClient,
      chainId: 1,
      results: [
        {
          token: '0x7712c34205737192402172409a8F7ccef8aA2AEc',
          isPermissioned: true,
        },
      ],
    })

    expect(
      getIsPermissionedTokenFromCache({
        queryClient,
        chainId: 1,
        tokenAddresses: ['0x7712c34205737192402172409a8F7ccef8aA2AEc'],
      }),
    ).toBe(true)
  })

  it('should read from live checkPermissions query cache', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(
      [
        ReactQueryCacheKey.TradingApi,
        uniswapUrls.tradingApiPaths.permissions,
        { chainId: 1, walletAddress: '0x1', tokens: ['0x7712c34205737192402172409a8F7ccef8aA2AEc'] },
      ],
      {
        requestId: 'req',
        results: [
          {
            token: '0x7712c34205737192402172409a8F7ccef8aA2AEc',
            isPermissioned: true,
          },
        ],
      },
    )

    expect(
      getIsPermissionedTokenFromCache({
        queryClient,
        chainId: 1,
        tokenAddresses: ['0x7712c34205737192402172409a8F7ccef8aA2AEc'],
      }),
    ).toBe(true)
  })

  it('should fail closed when cache is empty', () => {
    const queryClient = new QueryClient()
    expect(
      getIsPermissionedTokenFromCache({
        queryClient,
        chainId: 1,
        tokenAddresses: ['0x7712c34205737192402172409a8F7ccef8aA2AEc'],
      }),
    ).toBe(false)
  })
})
