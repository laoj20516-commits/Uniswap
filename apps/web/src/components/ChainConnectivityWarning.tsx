import { useCurrentBlockTimestampQuery } from 'hooks/useCurrentBlockTimestamp'
import { PageType, useIsPage } from 'hooks/useIsPage'
import useMachineTimeMs from 'hooks/useMachineTime'
import styled from 'lib/styled-components'
import ms from 'ms'
import { useMemo, useState } from 'react'
import { X } from 'react-feather'
import { Trans } from 'react-i18next'
import { ExternalLink } from 'theme/components/Links'
import { CautionTriangle } from 'theme/components/icons/CautionTriangle'
import { ClickableTamaguiStyle } from 'theme/components/styles'
import { Flex, styled as tamaguiStyled } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { DEFAULT_MS_BEFORE_WARNING, getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { AVERAGE_L1_BLOCK_TIME_MS } from 'uniswap/src/features/transactions/hooks/usePollingIntervalByChain'
import { isDevEnv, isPlaywrightEnv, readReactAppEnvVar } from 'utilities/src/environment/env'

const BodyRow = styled.div`
  color: ${({ theme }) => theme.neutral1};
  font-weight: 485;
  font-size: 14px;
  line-height: 20px;
`
const Link = styled(ExternalLink)`
  color: ${({ theme }) => theme.black};
  text-decoration: underline;
`
const TitleRow = styled.div`
  align-items: center;
  display: flex;
  justify-content: flex-start;
`
const TitleText = styled.div`
  color: ${({ theme }) => theme.neutral1};
  font-weight: 535;
  font-size: 16px;
  line-height: 24px;
  margin: 0px 12px;
`
const Wrapper = styled.div`
  background-color: ${({ theme }) => theme.surface1};
  border-radius: 12px;
  border: 1px solid ${({ theme }) => theme.surface3};
  z-index: 2;
  display: block;
  max-width: 348px;
  padding: 16px 20px;
  position: fixed;
  bottom: 16px;
  right: 16px;
`
const CloseButton = tamaguiStyled(X, {
  ...ClickableTamaguiStyle,
  size: iconSizes.icon20,
})

/**
 * Local Interface / Playwright: quote + `/api/rpc` can be healthy while Multicall
 * `getCurrentBlockTimestamp` still reflects a pinned Anvil fork tip (wall-clock skew).
 * Keyed on the dev server, not `window.location.hostname`: LAN / Tailscale Funnel origins
 * reach the same dev backend and pinned fork as `localhost`.
 * Do **not** gate on `isTestEnv()` — Playwright sets that true and would disable suppress,
 * false-positiving “network down” and blocking swap E2E.
 */
function isLocalInterfaceDevServer(): boolean {
  return isDevEnv() || isPlaywrightEnv()
}

/**
 * Production build served for the local lab (e.g. over Tailscale Funnel) routes RPC through the
 * backend `/api/rpc` proxy, which fronts a pinned Anvil fork whose block timestamp is frozen in
 * the past. `isDevEnv()` is `false` in that build, so {@link isLocalInterfaceDevServer} no longer
 * suppresses the stale-fork false-positive and "Ethereum might be down" shows even though the
 * network is healthy. Gate on the same flag the wagmi transport uses so real deployments
 * (flag unset / `'false'`) still surface genuine outages.
 */
function usesLocalBackendRpcProxy(): boolean {
  return readReactAppEnvVar('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true'
}

export function ChainConnectivityWarning() {
  const { defaultChainId } = useEnabledChains()
  const [hide, setHide] = useState(false)
  const isMonadDownFlag = useFeatureFlag(FeatureFlags.MonadDown)
  const { swapInputChainId: chainId } = useUniswapContext()
  const info = getChainInfo(chainId ?? defaultChainId)
  const label = info.label

  const isLandingPage = useIsPage(PageType.LANDING)
  /** Buy/Swap 报价可走本地 `/api/rpc`，而此处读块时间走 wagmi 默认 RPC，易误报「网络断开」。 */
  const suppressRpcMismatchFalsePositive = isLocalInterfaceDevServer() || usesLocalBackendRpcProxy()

  const waitMsBeforeWarning = useMemo(
    () =>
      (chainId ? getChainInfo(chainId)?.blockWaitMsBeforeWarning : undefined) ??
      DEFAULT_MS_BEFORE_WARNING,
    [chainId],
  )
  const machineTime = useMachineTimeMs(AVERAGE_L1_BLOCK_TIME_MS)
  const { data: blockTime, isError: blockTimestampRpcError } = useCurrentBlockTimestampQuery({
    refetchInterval: ms('5min'),
  })

  const warning = Boolean(
    !blockTimestampRpcError &&
      !!blockTime &&
      machineTime - Number(blockTime) * 1000 > waitMsBeforeWarning,
  )
  const isMonadDown = chainId === UniverseChainId.Monad && isMonadDownFlag

  if (hide || (!isMonadDown && (!warning || isLandingPage || suppressRpcMismatchFalsePositive))) {
    return null
  }

  return (
    <Wrapper>
      <Flex row justifyContent="space-between" alignItems="center" mb="$spacing8">
        <TitleRow>
          <CautionTriangle />
          <TitleText>
            <Trans i18nKey="network.warning" />
          </TitleText>
        </TitleRow>
        <CloseButton onClick={() => setHide(true)} />
      </Flex>
      <BodyRow>
        {chainId === UniverseChainId.Mainnet ? (
          <Trans i18nKey="network.lostConnection" />
        ) : (
          <Trans i18nKey="network.mightBeDown" values={{ network: label }} />
        )}{' '}
        {info.statusPage !== undefined && (
          <span>
            <Trans
              i18nKey="common.checkNetwork"
              components={{ link: <Link href={info.statusPage || ''} /> }}
            />
          </span>
        )}
      </BodyRow>
    </Wrapper>
  )
}
