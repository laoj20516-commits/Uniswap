import ErrorBoundary from 'components/ErrorBoundary'
import { useFeatureFlagUrlOverrides } from 'featureFlags/useFeatureFlagUrlOverrides'
import { useConnect } from 'hooks/useConnect'
import { useAtom } from 'jotai'
import { AppLayout } from 'pages/App/Layout'
import { ResetPageScrollEffect } from 'pages/App/utils/ResetPageScroll'
import { UserPropertyUpdater } from 'pages/App/utils/UserPropertyUpdater'
import { findRouteByPath } from 'pages/RouteDefinitions'
import { useDynamicMetatags } from 'pages/metatags'
import React, { Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async/lib/index'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { shouldDisableNFTRoutesAtom } from 'state/application/atoms'
import DarkModeQueryParamReader from 'theme/components/DarkModeQueryParamReader'
import { Flex, useSporeColors } from 'ui/src'
import { EXTENSION_PASSKEY_AUTH_PATH } from 'uniswap/src/features/passkey/constants'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { getLogger } from 'utilities/src/logger/logger'
import { isPathBlocked } from 'utils/blockedPaths'
import { MICROSITE_LINK } from 'utils/openDownloadApp'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { useWalletClient } from 'wagmi'

const OVERRIDE_PAGE_LAYOUT = [EXTENSION_PASSKEY_AUTH_PATH]

// 动态加载 Body 组件实现代码分割，修正为 { default: Body }
const Body = React.lazy(() => import('pages/App/Body').then((mod) => ({ default: mod.Body })))

export default function App() {
  const [, setShouldDisableNFTRoutes] = useAtom(shouldDisableNFTRoutesAtom)
  const colors = useSporeColors()

  const location = useLocation()
  const { pathname } = location
  const currentPage = getCurrentPageFromLocation(pathname)

  const [searchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('disableNFTs') === 'true') {
      setShouldDisableNFTRoutes(true)
    } else if (searchParams.get('disableNFTs') === 'false') {
      setShouldDisableNFTRoutes(false)
    }
  }, [searchParams, setShouldDisableNFTRoutes])

  useFeatureFlagUrlOverrides()

  const metaTags = useDynamicMetatags()
  const staticTitle = findRouteByPath(pathname)?.getTitle(pathname) ?? 'Uniswap Interface'
  const staticDescription = findRouteByPath(pathname)?.getDescription(pathname)

  // redirect address to landing pages until implemented
  const shouldRedirectToAppInstall = pathname?.startsWith('/address/')
  useLayoutEffect(() => {
    if (shouldRedirectToAppInstall) {
      window.location.href = MICROSITE_LINK
    }
  }, [shouldRedirectToAppInstall])

  // Move all hooks above any early returns to comply with Rules of Hooks
  const connectCtx = useConnect()

  useEffect((): (() => void) | void => {
    if (process.env.NODE_ENV !== 'development') {
      return undefined // 显式返回 undefined
    }
    // 监听 eth_signTypedData_v4 的网络请求（仅开发环境）
    const origFetch = window.fetch
    window.fetch = function (...args): Promise<Response> {
      if (
        typeof args[1] === 'object' &&
        args[1]?.body &&
        ((typeof args[1].body === 'string' && args[1].body.includes('eth_signTypedData_v4')) ||
          (typeof args[1].body === 'object' &&
            JSON.stringify(args[1].body).includes('eth_signTypedData_v4')))
      ) {
        getLogger().debug('App', 'useEffect', '[DevCheck] eth_signTypedData_v4 RPC 请求:', args)
      }
      return origFetch.apply(this, args as [RequestInfo, RequestInit?])
    }
    return () => {
      window.fetch = origFetch
    }
  }, [])

  useEffect(() => {
    getLogger().debug('App', 'useEffect', '[App] useConnect context:', connectCtx)
  }, [connectCtx])

  const hasData =
    typeof connectCtx === 'object' &&
    connectCtx &&
    'data' in connectCtx &&
    connectCtx.data &&
    typeof connectCtx.data === 'object'
  const address =
    hasData && 'address' in connectCtx.data
      ? (connectCtx.data.address as `0x${string}` | undefined)
      : undefined
  const chainId = hasData && 'chainId' in connectCtx.data ? connectCtx.data.chainId : undefined
  const { data: walletClient } = useWalletClient({ account: address, chainId })
  const [devSignResult] = useState<string | null>(null)

  // Move useEffect above early returns to comply with Rules of Hooks
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') {
      return
    }
    // 1. 检查 MetaMask 注入
    getLogger().debug('App', 'useEffect', '[DevCheck] window.ethereum:', window.ethereum)
    getLogger().debug('App', 'useEffect', '[DevCheck] isMetaMask:', window.ethereum?.isMetaMask)
    // 2. 检查 walletClient
    getLogger().debug('App', 'useEffect', '[DevCheck] walletClient:', walletClient)
    getLogger().debug(
      'App',
      'useEffect',
      '[DevCheck] signTypedData:',
      typeof walletClient?.signTypedData,
    )
    getLogger().debug('App', 'useEffect', '[DevCheck] walletClient.transport:', walletClient?.transport)
  }, [walletClient])

  if (shouldRedirectToAppInstall) {
    return null
  }

  const shouldBlockPath = isPathBlocked(pathname)
  if (shouldBlockPath && pathname !== '/swap') {
    return <Navigate to="/swap" replace />
  }

  const shouldOverridePageLayout = OVERRIDE_PAGE_LAYOUT.includes(pathname)

  // 3. 手动触发签名
  const handleDevSign = async (): Promise<void> => {
    // TODO: implement dev signature trigger
    return
  }

  return (
    <ErrorBoundary>
      <DarkModeQueryParamReader />
      <Trace page={currentPage}>
        {/*
          This is where *static* page titles are injected into the <head> tag. If you
          want to set a page title based on data that's dynamic or not available on first render,
          you can set it later in the page component itself, since react-helmet-async prefers the most recently rendered title.
        */}
        <Helmet>
          <title>{staticTitle}</title>
          {staticDescription && <meta name="description" content={staticDescription} />}
          {staticDescription && <meta property="og:description" content={staticDescription} />}
          {metaTags.map((tag) => (
            <meta key={tag.name || tag.property || JSON.stringify(tag)} {...tag} />
          ))}
          <style>{`
            html {
              ::-webkit-scrollbar-thumb {
                background-color: ${colors.surface3.val};
              }
              scrollbar-color: ${colors.surface3.val} ${colors.surface1.val};
            }
          `}</style>
        </Helmet>
        <UserPropertyUpdater />
        <ResetPageScrollEffect />
        <Suspense fallback={<Flex>加载中...</Flex>}>
          {shouldOverridePageLayout ? <Body /> : <AppLayout />}
        </Suspense>
        {process.env.NODE_ENV === 'development' && (
          <Flex style={{ background: '#ffe', padding: 8, margin: 8, border: '1px solid #ccc' }}>
            <button onClick={handleDevSign}>[Dev] 手动触发 signTypedData</button>
            {devSignResult && (
              <Flex>
                签名结果: <pre>{devSignResult}</pre>
              </Flex>
            )}
          </Flex>
        )}
      </Trace>
    </ErrorBoundary>
  )
}
