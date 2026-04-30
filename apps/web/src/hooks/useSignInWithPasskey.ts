import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import { useConnectorWithId } from 'components/WalletModal/useOrderedConnections'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import { useConnect } from 'hooks/useConnect'
import { usePasskeyAuthWithHelpModal } from 'hooks/usePasskeyAuthWithHelpModal'
import { useEmbeddedWalletState } from 'state/embeddedWallet/store'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import {
  createNewEmbeddedWallet,
  signInWithPasskey as signInWithPasskeyAPI,
  signMessagesWithPasskey,
} from 'uniswap/src/features/passkey/embeddedWallet'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { useClaimUnitag } from 'uniswap/src/features/unitags/hooks/useClaimUnitag'
import { getLogger } from 'utilities/src/logger/logger'
import { isIFramed } from 'utils/isIFramed'

interface SignInWithPasskeyOptions {
  createNewWallet?: boolean
  unitag?: string
  onSuccess?: () => void
  onError?: (error: Error) => void
}

function isExpectedPasskeyAbort(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  return (
    error.name === 'AbortError' ||
    /abort signal|cancelling existing webauthn api call|ceremony was sent an abort signal/i.test(error.message)
  )
}

function isExpectedPasskeyNotAllowed(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  return error.name === 'NotAllowedError' || /timed out or was not allowed/i.test(error.message)
}

/**
 * Hook that provides functionality to sign in with a passkey or create a new embedded wallet.
 * Upon successful sign-in, updates the embedded wallet state by:
 * - Setting the wallet address
 * - Setting isConnected to true
 * - Connecting the wallet using the embedded wallet connector
 *
 * @param {Object} options - Configuration options for the sign-in process
 * @param {boolean} [options.createNewWallet=false] - If true, creates a new embedded wallet instead of signing in with existing passkey
 * @param {() => void} [options.onSuccess] - Optional callback function to execute after successful sign-in
 * @param {(error: Error) => void} [options.onError] - Optional callback function to handle any errors during sign-in
 * @returns {() => Promise<void>} Async function that initiates the sign-in process
 */
export function useSignInWithPasskey({
  createNewWallet = false,
  unitag,
  onSuccess,
  onError,
}: SignInWithPasskeyOptions = {}) {
  const { setIsConnected, setWalletAddress } = useEmbeddedWalletState()
  const connection = useConnect()
  const connector = useConnectorWithId(CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID, {
    shouldThrow: true,
  })
  const claimUnitag = useClaimUnitag()

  const { mutate: signInWithPasskey, ...rest } = usePasskeyAuthWithHelpModal<string>(
    async (): Promise<string> => {
      // We do not support EW passkeys in iframes to prevent clickjacking
      // If a user is embedded in an iframe, they will be frame busted and redirected to the web app
      if (isIFramed(true)) {
        throw new Error('Passkeys are not supported in iframes')
      }
      const walletAddress = createNewWallet
        ? await createNewEmbeddedWallet(unitag ?? '')
        : await signInWithPasskeyAPI()
      if (!walletAddress) {
        throw new Error(
          `Failed to ${createNewWallet ? 'create wallet for' : 'sign in with'} passkey`,
        )
      }

      if (unitag) {
        const unitagResult = await claimUnitag(
          {
            address: walletAddress,
            username: unitag,
          },
          {
            source: 'onboarding',
            hasENSAddress: false,
          },
          walletAddress,
          async (message) => {
            const messages = await signMessagesWithPasskey([message])
            return messages?.[0] || ''
          },
        )

        if (unitagResult.claimError) {
          // TODO(WEB-7294): retry unitag flow
        }
      }

      return walletAddress
    },
    {
      onSuccess: (walletAddress) => {
        setWalletAddress(walletAddress)
        setIsConnected(true)
        connection.connectWallet(connector)
        if (createNewWallet) {
          sendAnalyticsEvent(InterfaceEventNameLocal.EmbeddedWalletCreated)
        } else {
          sendAnalyticsEvent(InterfaceEventName.WALLET_CONNECTED, {
            result: WalletConnectionResult.SUCCEEDED,
            wallet_name: connector.name,
            wallet_type: walletTypeToAmplitudeWalletType(connector.type),
            wallet_address: walletAddress,
          })
        }
        onSuccess?.()
      },
      onError: (error: Error) => {
        if (isExpectedPasskeyAbort(error)) {
          getLogger().debug(
            'useSignInWithPasskey.ts',
            'onError',
            'Passkey auth aborted by replacement request; treated as expected',
            { createNewWallet, message: error.message },
          )
          onError?.(error)
          return
        }
        if (isExpectedPasskeyNotAllowed(error)) {
          getLogger().warn(
            'useSignInWithPasskey.ts',
            'onError',
            'Passkey prompt canceled/timed out; treated as expected user action',
            { createNewWallet, message: error.message },
          )
          onError?.(error)
          return
        }

        if (createNewWallet) {
          getLogger().error(error, { tags: { file: 'useSignInWithPasskey', function: 'onError' } })
        } else {
          getLogger().error(error, {
            tags: { file: 'useSignInWithPasskey', function: 'onError' },
            extra: {
              wallet_name: connector.name,
              wallet_type: walletTypeToAmplitudeWalletType(connector.type),
            },
          })
        }
        onError?.(error)
      },
    },
  )

  return { signInWithPasskey, ...rest }
}
