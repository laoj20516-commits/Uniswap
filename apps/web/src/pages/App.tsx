import ErrorBoundary from 'components/ErrorBoundary'
import { useFeatureFlagUrlOverrides } from 'featureFlags/useFeatureFlagUrlOverrides'
import { useAtom } from 'jotai'
import { Body } from 'pages/App/Body'
import { AppLayout } from 'pages/App/Layout'
import { ResetPageScrollEffect } from 'pages/App/utils/ResetPageScroll'
import { UserPropertyUpdater } from 'pages/App/utils/UserPropertyUpdater'
import { findRouteByPath } from 'pages/RouteDefinitions'
import { useDynamicMetatags } from 'pages/metatags'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async/lib/index'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { shouldDisableNFTRoutesAtom } from 'state/application/atoms'
import DarkModeQueryParamReader from 'theme/components/DarkModeQueryParamReader'
import { useSporeColors } from 'ui/src'
import { initializeScrollWatcher } from 'uniswap/src/components/modals/ScrollLock'
import { EXTENSION_PASSKEY_AUTH_PATH } from 'uniswap/src/features/passkey/constants'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { isPathBlocked } from 'utils/blockedPaths'
import { MICROSITE_LINK } from 'utils/openDownloadApp'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { useConnect } from 'hooks/useConnect'
import { useWalletClient } from 'wagmi'


const OVERRIDE_PAGE_LAYOUT = [EXTENSION_PASSKEY_AUTH_PATH]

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

  if (shouldRedirectToAppInstall) {
    return null
  }

  const shouldBlockPath = isPathBlocked(pathname)
  if (shouldBlockPath && pathname !== '/swap') {
    return <Navigate to="/swap" replace />
  }

  const shouldOverridePageLayout = OVERRIDE_PAGE_LAYOUT.includes(pathname)

  const connectCtx = useConnect()
  const hasData = typeof connectCtx === 'object' && connectCtx && 'data' in connectCtx && connectCtx.data && typeof connectCtx.data === 'object';
  const address = hasData && 'address' in connectCtx.data ? (connectCtx.data.address as `0x${string}` | undefined) : undefined;
  const chainId = hasData && 'chainId' in connectCtx.data ? connectCtx.data.chainId : undefined;
  const { data: walletClient } = useWalletClient({ account: address, chainId });
  const [devSignResult, setDevSignResult] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    // 1. 检查 MetaMask 注入
    console.log('[DevCheck] window.ethereum:', window.ethereum);
    console.log('[DevCheck] isMetaMask:', window.ethereum?.isMetaMask);
    // 2. 检查 walletClient
    console.log('[DevCheck] walletClient:', walletClient);
    console.log('[DevCheck] signTypedData:', typeof walletClient?.signTypedData);
    console.log('[DevCheck] walletClient.transport:', walletClient?.transport);
  }, [walletClient]);

  // 3. 手动触发签名
  const handleDevSign = async () => {
    if (!walletClient || typeof walletClient.signTypedData !== 'function') {
      alert('walletClient 不可用或不支持 signTypedData');
      return;
    }
    try {
      const verifyingContract = process.env.REACT_APP_SPENDER_ADDRESS as `0x${string}` || '0x1111111254fb6c44bac0bed2854e76f90643097d';
      const domain = { name: 'Test', version: '1', chainId: chainId || 1, verifyingContract };
      const types = { Test: [{ name: 'value', type: 'string' }] };
      const message = { value: 'Hello, signTypedData!' };
      const signature = await walletClient.signTypedData({ account: address, domain, types, primaryType: 'Test', message });
      setDevSignResult(signature?.toString?.() || String(signature));
      console.log('[DevCheck] signTypedData result:', signature);
    } catch (e) {
      setDevSignResult(e?.message || String(e));
      console.error('[DevCheck] signTypedData error:', e);
    }
  };

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    // 监听 eth_signTypedData_v4 的网络请求（仅开发环境）
    const origFetch = window.fetch;
    window.fetch = function(...args) {
      if (typeof args[1] === 'object' && args[1]?.body && String(args[1].body).includes('eth_signTypedData_v4')) {
        console.log('[DevCheck] eth_signTypedData_v4 RPC 请求:', args);
      }
      return origFetch.apply(this, args as [RequestInfo, RequestInit?]);
    };
    return () => { window.fetch = origFetch; };
  }, []);

  useEffect(() => {
    console.log('[App] useConnect context:', connectCtx)
  }, [connectCtx])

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
          {metaTags.map((tag, index) => (
            <meta key={index} {...tag} />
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
        {shouldOverridePageLayout ? <Body shouldRenderAppChrome={false} /> : <AppLayout />}
        {process.env.NODE_ENV === 'development' && (
          <div style={{ background: '#ffe', padding: 8, margin: 8, border: '1px solid #ccc' }}>
            <button onClick={handleDevSign}>[Dev] 手动触发 signTypedData</button>
            {devSignResult && <div>签名结果: <pre>{devSignResult}</pre></div>}
          </div>
        )}
      </Trace>
    </ErrorBoundary>
  )
}
