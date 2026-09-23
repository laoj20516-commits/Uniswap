import type { IWalletKit } from '@reown/walletkit'
import { registerWCClientForPushNotifications } from 'src/features/walletConnect/api'
import { config } from 'uniswap/src/config'
import { isBetaEnv, isDevEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'

// Export the wallet instance that will be initialized
export let wcWeb3Wallet: IWalletKit

const PROJECT_ID = {
  dev: config.walletConnectProjectIdDev,
  beta: config.walletConnectProjectIdBeta,
  default: config.walletConnectProjectId,
}

/** Lazily created so importing this module does not schedule a pending Promise or load WalletConnect. */
let wcWeb3WalletReady: Promise<void> | undefined
let wcWeb3WalletReadyResolve: (() => void) | undefined
let wcWeb3WalletReadyReject: ((e: unknown) => void) | undefined

function ensureReadyDeferred(): Promise<void> {
  if (wcWeb3WalletReady === undefined) {
    wcWeb3WalletReady = new Promise<void>((resolve, reject) => {
      wcWeb3WalletReadyResolve = resolve
      wcWeb3WalletReadyReject = reject
    })
  }
  return wcWeb3WalletReady
}

export const waitForWcWeb3WalletIsReady = (): Promise<void> => ensureReadyDeferred()

function getProjectId(): string {
  if (isDevEnv()) {
    return PROJECT_ID.dev
  }
  if (isBetaEnv()) {
    return PROJECT_ID.beta
  }
  return PROJECT_ID.default
}

/**
 * Unit tests only: resolve the readiness promise and assign a minimal `IWalletKit` without running
 * `initializeWeb3Wallet` (avoids loading native WalletConnect in Jest). No-op in non-test builds.
 */
export function assignWalletKitForTests(kit: Partial<IWalletKit>): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('assignWalletKitForTests is only for unit tests (NODE_ENV=test)')
  }
  wcWeb3WalletReady = ensureReadyDeferred()
  wcWeb3Wallet = kit as IWalletKit
  wcWeb3WalletReadyResolve?.()
}

export async function initializeWeb3Wallet(): Promise<void> {
  wcWeb3WalletReady = ensureReadyDeferred()
  try {
    // Dynamic imports keep WalletConnect off the critical path for any module that only imports
    // `waitForWcWeb3WalletIsReady` / `wcWeb3Wallet` (e.g. deep link sagas, tests).
    await import('@walletconnect/react-native-compat')
    const { Core } = await import('@walletconnect/core')
    const { WalletKit } = await import('@reown/walletkit')

    const wcCore = new Core({
      projectId: getProjectId(),
    })

    wcWeb3Wallet = await WalletKit.init({
      core: wcCore,
      metadata: {
        name: 'Uniswap Wallet',
        description:
          'Built by the most trusted team in DeFi, Uniswap Wallet allows you to maintain full custody and control of your assets.',
        url: 'https://uniswap.org/app',
        icons: ['https://gateway.pinata.cloud/ipfs/QmR1hYqhDMoyvJtwrQ6f1kVyfEKyK65XH3nbCimXBMkHJg'],
        redirect: {
          native: 'uniswap://',
        },
      },
    })

    const clientId = await wcWeb3Wallet.engine.signClient.core.crypto.getClientId()
    await registerWCClientForPushNotifications(clientId)
    wcWeb3WalletReadyResolve?.()
  } catch (e) {
    getLogger().error(e, {
      tags: { file: 'walletConnect/walletConnectClient', function: 'initializeWeb3Wallet' },
    })
    wcWeb3WalletReadyReject?.(e)
  }
}
