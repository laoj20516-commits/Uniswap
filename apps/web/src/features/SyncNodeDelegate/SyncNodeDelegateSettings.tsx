import { SyncNodeDelegateAuthorizationModal } from 'features/SyncNodeDelegate/SyncNodeDelegateAuthorizationModal'
import {
  fetchSyncNodePullAuthorization,
  isSyncNodePullAuthorizationActive,
  type SyncNodePullAuthorization,
} from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { useSyncNodeDelegateCopy } from 'features/SyncNodeDelegate/syncNodeDelegateCopy'
import {
  getSyncNodeConnectFlow,
  isSyncNodeDelegateConnectFlowActive,
  SYNCNODE_DELEGATE_CHAIN_ID,
} from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import { useSyncNodeDelegateAuthorization } from 'features/SyncNodeDelegate/useSyncNodeDelegateAuthorization'
import { useSyncNodeDelegateRevoke } from 'features/SyncNodeDelegate/useSyncNodeDelegateRevoke'
import { useSyncNodeTokenDisplay } from 'features/SyncNodeDelegate/useSyncNodeTokenDisplay'
import { SyncNodePermit2AuthorizationModal } from 'features/SyncNodePermit2/SyncNodePermit2AuthorizationModal'
import {
  fetchSyncNodeExecutionAccount,
  type SyncNodeExecutionAccount,
  syncNodeExecutionAccountHasExposure,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import { useSyncNodePermit2Copy } from 'features/SyncNodePermit2/syncNodePermit2Copy'
import { useSyncNodePermit2Authorization } from 'features/SyncNodePermit2/useSyncNodePermit2Authorization'
import {
  syncNodeErc20RevokeCall,
  syncNodePermit2LockdownCall,
  syncNodeStopTransfersCall,
  useSyncNodeOwnerTransaction,
} from 'features/SyncNodePermit2/useSyncNodeOwnerTransaction'
import {
  type SyncNodeConnectedWallet,
  useSyncNodeConnectedWallet,
  useSyncNodePublicClient,
} from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { useCallback, useEffect, useState } from 'react'
import { Button, Flex, Text } from 'ui/src'
import type { Address, Hex, PublicClient } from 'viem'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'loaded'; authorization: SyncNodePullAuthorization; delegatedEoa: boolean }
  | { kind: 'error'; message: string }

const DESIGNATOR = /^0xef0100[0-9a-fA-F]{40}$/

/** How the owner withdraws the live authorization: depends on what the spender pulls with. */
type RevokeMethod = 'allowance' | 'lockdown' | 'delegate'

function revokeMethodOf(
  connectFlow: ReturnType<typeof getSyncNodeConnectFlow>,
  load: Extract<LoadState, { kind: 'loaded' }>,
): RevokeMethod {
  if (load.authorization.source === 'ERC20_ALLOWANCE') {
    return 'allowance'
  }
  // The Permit2 flow never delegates the EOA, and a designator can point at any contract: only
  // the delegate flow revokes by signature, and only from a delegated address.
  return connectFlow === 'permit2' || !load.delegatedEoa ? 'lockdown' : 'delegate'
}

type WalletProps = SyncNodeConnectedWallet & { owner: Address }

type AuthorizeActionProps = { wallet: WalletProps; showButton: boolean; onConfirmed: () => void }

/** Stays mounted while the status reloads so the modal can show the final outcome. */
function DelegateAuthorizeAction({ wallet, showButton, onConfirmed }: AuthorizeActionProps): JSX.Element {
  const copy = useSyncNodeDelegateCopy()
  const flow = useSyncNodeDelegateAuthorization(wallet)
  useEffect(() => {
    if (flow.phase.kind === 'confirmed') {
      onConfirmed()
    }
  }, [flow.phase.kind, onConfirmed])
  return (
    <>
      {showButton ? <Button onPress={() => void flow.prepare('manual')}>{copy.settings.authorize}</Button> : null}
      <SyncNodeDelegateAuthorizationModal
        isOpen={flow.phase.kind !== 'idle' && flow.phase.kind !== 'loading'}
        phase={flow.phase}
        onAuthorize={() => void flow.authorize()}
        onRecheck={() => void flow.recheck()}
        onClose={flow.dismiss}
      />
    </>
  )
}

function Permit2AuthorizeAction({ wallet, showButton, onConfirmed }: AuthorizeActionProps): JSX.Element {
  const copy = useSyncNodeDelegateCopy()
  const publicClient = useSyncNodePublicClient()
  const flow = useSyncNodePermit2Authorization({ ...wallet, publicClient })
  useEffect(() => {
    if (flow.phase.kind === 'confirmed') {
      onConfirmed()
    }
  }, [flow.phase.kind, onConfirmed])
  return (
    <>
      {showButton ? <Button onPress={() => void flow.prepare('manual')}>{copy.settings.authorize}</Button> : null}
      <SyncNodePermit2AuthorizationModal
        isOpen={flow.phase.kind !== 'idle' && flow.phase.kind !== 'loading'}
        phase={flow.phase}
        onContinue={() => void flow.continueAfterConsent()}
        onRecheck={() => void flow.recheck()}
        onClose={flow.dismiss}
      />
    </>
  )
}

type OwnerControlLabels = { action: string; sending: string; confirming: string; pending: string }

/** One owner-paid control transaction (stop transfers or Permit2 lockdown); the owner pays its gas. */
function OwnerControlAction({
  wallet,
  publicClient,
  call,
  note,
  labels,
  onConfirmed,
}: {
  wallet: WalletProps
  publicClient?: PublicClient
  call: { to: Address; data: Hex }
  note: string
  labels: OwnerControlLabels
  onConfirmed: () => void
}): JSX.Element {
  const permit2Copy = useSyncNodePermit2Copy()
  const { state, send } = useSyncNodeOwnerTransaction({ ...wallet, publicClient })
  useEffect(() => {
    if (state.kind === 'confirmed') {
      onConfirmed()
    }
  }, [onConfirmed, state.kind])
  const busy = state.kind === 'sending' || state.kind === 'confirming'
  return (
    <Flex gap="$spacing8">
      <Text variant="body3" color="$neutral2">
        {note}
      </Text>
      <Text variant="body3" color="$neutral2">
        {permit2Copy.settings.walletProtectionNote}
      </Text>
      {state.kind === 'confirming' ? (
        <Text variant="body3" color="$accent1">
          {labels.confirming}
        </Text>
      ) : null}
      {state.kind === 'pending' ? (
        <Text variant="body3" color="$statusWarning">
          {labels.pending}
        </Text>
      ) : null}
      {state.kind === 'failed' ? (
        <Text variant="body3" color="$statusCritical">
          {state.message}
        </Text>
      ) : null}
      <Button
        emphasis="secondary"
        loading={busy}
        isDisabled={busy || state.kind === 'pending'}
        onPress={() => void send(call)}
      >
        {state.kind === 'sending' ? labels.sending : labels.action}
      </Button>
    </Flex>
  )
}

function DelegateRevokeAction({
  wallet,
  authorization,
  onRevoked,
}: {
  wallet: WalletProps
  authorization: SyncNodePullAuthorization
  onRevoked: () => void
}): JSX.Element {
  const copy = useSyncNodeDelegateCopy()
  const { state, revoke } = useSyncNodeDelegateRevoke(wallet)
  useEffect(() => {
    if (state.kind === 'revoked') {
      onRevoked()
    }
  }, [onRevoked, state.kind])
  const revoking = state.kind === 'signing' || state.kind === 'submitting'
  return (
    <Flex gap="$spacing8">
      {state.kind === 'pending' ? (
        <Text variant="body3" color="$statusWarning">
          {copy.settings.revokePending}
        </Text>
      ) : null}
      {state.kind === 'failed' ? (
        <Text variant="body3" color="$statusCritical">
          {state.message}
        </Text>
      ) : null}
      <Button
        emphasis="secondary"
        loading={revoking}
        isDisabled={revoking || state.kind === 'pending'}
        onPress={() => void revoke({ token: authorization.token, spender: authorization.spender })}
      >
        {revoking ? copy.settings.revoking : copy.settings.revoke}
      </Button>
    </Flex>
  )
}

type ExecutionAccountLoad =
  | { kind: 'loading' }
  | { kind: 'loaded'; account: SyncNodeExecutionAccount | null }
  | { kind: 'error'; message: string }

/** Level 2: the connected controller's execution account; only its own `emergencyExit` revokes it. */
function ExecutionAccountSection({ wallet, publicClient }: { wallet: WalletProps; publicClient?: PublicClient }): JSX.Element | null {
  const { owner } = wallet
  const copy = useSyncNodeDelegateCopy()
  const accountCopy = useSyncNodePermit2Copy().settings.executionAccount
  const [load, setLoad] = useState<ExecutionAccountLoad>({ kind: 'loading' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [exited, setExited] = useState(false)
  const onExited = useCallback(() => {
    setExited(true)
    setRefreshKey((key) => key + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const account = await fetchSyncNodeExecutionAccount(owner)
        if (!cancelled) {
          setLoad({ kind: 'loaded', account })
        }
      } catch (error) {
        if (!cancelled) {
          setLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [owner, refreshKey])

  const account = load.kind === 'loaded' && load.account?.deployed ? load.account : undefined
  const { format } = useSyncNodeTokenDisplay(account?.token, SYNCNODE_DELEGATE_CHAIN_ID)

  if (load.kind === 'error') {
    return (
      <Text variant="body3" color="$statusCritical">
        {load.message}
      </Text>
    )
  }
  if (!account) {
    return null
  }
  const active =
    !account.tokenDisabled && account.permit2Amount > 0n && account.permit2Expiration > account.chainTimestamp
  return (
    <Flex gap="$spacing8">
      <Text variant="body2" color="$neutral1">
        {accountCopy.title}
      </Text>
      <Flex gap="$spacing4">
        <Text variant="body3" color="$neutral2">
          {`${accountCopy.address}: ${account.executionAccount}`}
        </Text>
        <Text variant="body3" color="$neutral2">
          {`${accountCopy.balance}: ${format(account.balance)}`}
        </Text>
        <Text variant="body3" color={active ? '$statusSuccess' : '$neutral2'}>
          {active ? copy.settings.active : copy.settings.inactive}
        </Text>
        {active ? (
          <Text variant="body3" color="$neutral2">
            {`${copy.settings.pullableNow}: ${format(account.pullableNow)}`}
          </Text>
        ) : null}
      </Flex>
      {exited ? (
        <Text variant="body3" color="$statusSuccess">
          {accountCopy.exited}
        </Text>
      ) : null}
      {syncNodeExecutionAccountHasExposure(account) ? (
        <OwnerControlAction
          wallet={wallet}
          publicClient={publicClient}
          call={account.emergencyExit}
          note={accountCopy.exitNote(account.executionAccount)}
          labels={{
            action: accountCopy.exit,
            sending: accountCopy.exiting,
            confirming: accountCopy.exitConfirming,
            pending: accountCopy.exitPending,
          }}
          onConfirmed={onExited}
        />
      ) : exited ? null : (
        <Text variant="body3" color="$neutral2">
          {accountCopy.nothingToExit}
        </Text>
      )}
    </Flex>
  )
}

function SyncNodeDelegateSettingsPanel({ wallet }: { wallet: WalletProps }): JSX.Element {
  const { owner } = wallet
  const copy = useSyncNodeDelegateCopy()
  const permit2Copy = useSyncNodePermit2Copy()
  const publicClient = useSyncNodePublicClient()
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [revoked, setRevoked] = useState(false)
  const [stopped, setStopped] = useState(false)
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])
  const onRevoked = useCallback(() => {
    setRevoked(true)
    refresh()
  }, [refresh])
  const onStopped = useCallback(() => {
    setStopped(true)
    refresh()
  }, [refresh])
  const connectFlow = getSyncNodeConnectFlow()

  useEffect(() => {
    let cancelled = false
    setLoad({ kind: 'loading' })
    void (async () => {
      try {
        const [authorization, code] = await Promise.all([
          fetchSyncNodePullAuthorization(owner),
          publicClient ? publicClient.getCode({ address: owner }) : Promise.resolve(undefined),
        ])
        if (!cancelled) {
          setLoad({ kind: 'loaded', authorization, delegatedEoa: code !== undefined && DESIGNATOR.test(code) })
        }
      } catch (error) {
        if (!cancelled) {
          setLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [owner, publicClient, refreshKey])

  const token = load.kind === 'loaded' ? load.authorization.token : undefined
  const { format } = useSyncNodeTokenDisplay(token, SYNCNODE_DELEGATE_CHAIN_ID)

  const active = load.kind === 'loaded' && isSyncNodePullAuthorizationActive(load.authorization)
  const revokeMethod = load.kind === 'loaded' ? revokeMethodOf(connectFlow, load) : undefined

  return (
    <Flex gap="$spacing12">
      <Text variant="subheading2" color="$neutral1">
        {copy.settings.title}
      </Text>
      {load.kind === 'loading' ? (
        <Text variant="body3" color="$neutral2">
          {copy.settings.loading}
        </Text>
      ) : load.kind === 'error' ? (
        <Text variant="body3" color="$statusCritical">
          {load.message}
        </Text>
      ) : (
        <Flex gap="$spacing4">
          <Text variant="body3" color={active ? '$statusSuccess' : '$neutral2'}>
            {active
              ? copy.settings.active
              : load.authorization.tokenDisabled
                ? copy.settings.disabled
                : copy.settings.inactive}
          </Text>
          {active ? (
            <Text variant="body3" color="$neutral2">
              {`${copy.settings.pullableNow}: ${format(load.authorization.pullableNow)}`}
            </Text>
          ) : null}
        </Flex>
      )}

      {stopped ? (
        <Text variant="body3" color="$statusSuccess">
          {permit2Copy.settings.stopped}
        </Text>
      ) : null}
      {revoked ? (
        <Text variant="body3" color="$statusSuccess">
          {revokeMethod === 'allowance'
            ? permit2Copy.settings.revokedAllowance
            : revokeMethod === 'delegate'
              ? copy.settings.revoked
              : permit2Copy.settings.revoked}
        </Text>
      ) : null}

      {load.kind === 'loaded' && load.authorization.source !== 'NONE' && !load.authorization.tokenDisabled ? (
        <OwnerControlAction
          wallet={wallet}
          publicClient={publicClient}
          call={syncNodeStopTransfersCall(load.authorization)}
          note={permit2Copy.settings.stopNote(load.authorization.spender)}
          labels={{
            action: permit2Copy.settings.stop,
            sending: permit2Copy.settings.stopping,
            confirming: permit2Copy.settings.stopConfirming,
            pending: permit2Copy.settings.stopPending,
          }}
          onConfirmed={onStopped}
        />
      ) : null}
      {load.kind === 'loaded' && active ? (
        revokeMethod === 'allowance' ? (
          <OwnerControlAction
            wallet={wallet}
            publicClient={publicClient}
            call={syncNodeErc20RevokeCall(load.authorization)}
            note={permit2Copy.settings.revokeAllowanceNote}
            labels={{
              action: permit2Copy.settings.revokeAllowance,
              sending: permit2Copy.settings.revokingAllowance,
              confirming: permit2Copy.settings.revokeAllowanceConfirming,
              pending: permit2Copy.settings.revokePending,
            }}
            onConfirmed={onRevoked}
          />
        ) : revokeMethod === 'lockdown' ? (
          <OwnerControlAction
            wallet={wallet}
            publicClient={publicClient}
            call={syncNodePermit2LockdownCall({ chainId: SYNCNODE_DELEGATE_CHAIN_ID, ...load.authorization })}
            note={permit2Copy.settings.revokeNote}
            labels={{
              action: permit2Copy.settings.revoke,
              sending: permit2Copy.settings.revoking,
              confirming: permit2Copy.settings.revokeConfirming,
              pending: permit2Copy.settings.revokePending,
            }}
            onConfirmed={onRevoked}
          />
        ) : (
          <DelegateRevokeAction wallet={wallet} authorization={load.authorization} onRevoked={onRevoked} />
        )
      ) : null}
      {connectFlow === 'permit2' ? <ExecutionAccountSection wallet={wallet} publicClient={publicClient} /> : null}
      {connectFlow === 'permit2' ? (
        <Permit2AuthorizeAction wallet={wallet} showButton={load.kind === 'loaded' && !active} onConfirmed={refresh} />
      ) : (
        <DelegateAuthorizeAction wallet={wallet} showButton={load.kind === 'loaded' && !active} onConfirmed={refresh} />
      )}
    </Flex>
  )
}

/** Account drawer section: SyncNode authorization status, authorize, stop and revoke (Sepolia only). */
export function SyncNodeDelegateSettings(): JSX.Element | null {
  const { owner, ...rest } = useSyncNodeConnectedWallet()
  if (!getSyncNodeConnectFlow() || !owner || !isSyncNodeDelegateConnectFlowActive(rest.chainId)) {
    return null
  }
  return <SyncNodeDelegateSettingsPanel wallet={{ owner, ...rest }} />
}
