import { installWalletConnectLifecycleGuard } from 'connection/walletConnectLifecycleCleanup'
import { installWalletConnectRelayFailureGuard } from 'connection/walletConnectRelayFailureGuard'
import { getLogger } from 'utilities/src/logger/logger'
import { installWalletConnectPulseRequestRewrite } from 'sideEffects.walletConnectPulseRewrite'
import { installStatsigCloudRequestRewrite } from 'sideEffects.statsigLocalProxyRewrite'

installWalletConnectLifecycleGuard()
installWalletConnectRelayFailureGuard()

// Pulse 重写可测逻辑见 `sideEffects.walletConnectPulseRewrite.ts`（`sideEffects.test.ts`）。勿在 Jest 中 import 本入口，以免重复执行 i18n/CSS/WalletConnect 副作用。

// Webpack production entry for side effects (WalletConnect chunk, i18n, CSS). Jest uses `setupTests.ts` instead — do not
// expect test fixes here; keep harness/mocks centralized there.
// note the reason for the setupi18n function is to avoid webpack tree shaking the file out
// prettier-ignore
import { setupi18n } from 'uniswap/src/i18n/i18n-setup-interface';
// prettier-ignore
import '@reach/dialog/styles.css';
import 'global.css'
// prettier-ignore
import 'polyfills';
// prettier-ignore
import 'tracing';

// We intentionally import this to ensure that the WalletConnect provider is bundled as an entrypoint chunk,
// because it will always be requested anyway and we don't want to have a waterfall request pattern.
// eslint-disable-next-line @typescript-eslint/no-unused-vars, unused-imports/no-unused-imports
import * as WalletConnect from '@walletconnect/ethereum-provider'
if (WalletConnect) {
  // eslint-disable-next-line no-console
  getLogger().debug('sideEffects', 'sideEffects', 'WalletConnect is defined')
}

// Keep WalletConnect pulse telemetry on local backend proxy path to avoid direct external DNS dependency.
installWalletConnectPulseRequestRewrite()

// Dev local gating: redirect stray Statsig cloud hosts to `/v1/statsig-proxy` (setupProxy → backend).
installStatsigCloudRequestRewrite()

// adding this so webpack won't tree shake this away, sideEffects was giving trouble
setupi18n()
