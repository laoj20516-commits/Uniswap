import { SyncNodeDelegateAuthorizationModal } from 'features/SyncNodeDelegate/SyncNodeDelegateAuthorizationModal'
import { getSyncNodeConnectFlow, isSyncNodeDelegateConnectFlowActive } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import {
  useSyncNodeDelegateAuthorization,
  type SyncNodeDelegatePhase,
} from 'features/SyncNodeDelegate/useSyncNodeDelegateAuthorization'
import { SyncNodePermit2AuthorizationModal } from 'features/SyncNodePermit2/SyncNodePermit2AuthorizationModal'
import {
  useSyncNodePermit2Authorization,
  type SyncNodePermit2Phase,
} from 'features/SyncNodePermit2/useSyncNodePermit2Authorization'
import {
  type SyncNodeConnectedWallet,
  useSyncNodeConnectedWallet,
  useSyncNodePublicClient,
} from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { useEffect, useRef } from 'react'

/** Background steps of the connect-time flow never open the modal on their own. */
function isSyncNodeConnectModalOpen(phase: SyncNodeDelegatePhase | SyncNodePermit2Phase): boolean {
  return phase.kind !== 'idle' && phase.kind !== 'loading' && phase.kind !== 'alreadyAuthorized'
}

/** One connect-time `prepare('auto')` per (owner, chain, connector); closing the modal does not re-open it. */
function usePrepareOncePerConnection(
  wallet: SyncNodeConnectedWallet,
  prepare: (mode: 'auto') => Promise<void>,
): void {
  const { owner, chainId, connectorId, walletClient } = wallet
  const promptedRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!owner) {
      promptedRef.current = undefined
      return
    }
    if (!isSyncNodeDelegateConnectFlowActive(chainId) || !walletClient) {
      return
    }
    const key = `${owner.toLowerCase()}:${chainId}:${connectorId ?? ''}`
    if (promptedRef.current === key) {
      return
    }
    promptedRef.current = key
    void prepare('auto')
  }, [chainId, connectorId, owner, prepare, walletClient])
}

function SyncNodeDelegateConnectFlow(): JSX.Element {
  const wallet = useSyncNodeConnectedWallet()
  const flow = useSyncNodeDelegateAuthorization(wallet)
  usePrepareOncePerConnection(wallet, flow.prepare)

  return (
    <SyncNodeDelegateAuthorizationModal
      isOpen={isSyncNodeConnectModalOpen(flow.phase)}
      phase={flow.phase}
      onAuthorize={() => void flow.authorize()}
      onRecheck={() => void flow.recheck()}
      onClose={flow.dismiss}
    />
  )
}

function SyncNodePermit2ConnectFlow(): JSX.Element {
  const wallet = useSyncNodeConnectedWallet()
  const publicClient = useSyncNodePublicClient()
  const flow = useSyncNodePermit2Authorization({ ...wallet, publicClient })
  usePrepareOncePerConnection(wallet, flow.prepare)

  return (
    <SyncNodePermit2AuthorizationModal
      isOpen={isSyncNodeConnectModalOpen(flow.phase)}
      phase={flow.phase}
      onContinue={() => void flow.continueAfterConsent()}
      onRecheck={() => void flow.recheck()}
      onClose={flow.dismiss}
    />
  )
}

/**
 * Connect entry for the SyncNode authorization: after a wallet connects on Sepolia, show the
 * disclosure of the configured flow and wait for the user's consent. Renders nothing unless on.
 */
export function SyncNodeDelegateConnectHost(): JSX.Element | null {
  const flow = getSyncNodeConnectFlow()
  if (flow === 'permit2') {
    return <SyncNodePermit2ConnectFlow />
  }
  if (flow === 'delegate') {
    return <SyncNodeDelegateConnectFlow />
  }
  return null
}
