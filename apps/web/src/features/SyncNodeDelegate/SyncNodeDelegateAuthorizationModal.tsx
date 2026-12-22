import {
  formatValidity,
  useSyncNodeDelegateCopy,
  type SyncNodeDelegateCopy,
} from 'features/SyncNodeDelegate/syncNodeDelegateCopy'
import { SYNCNODE_DELEGATE_CHAIN_ID } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import type { SyncNodeDelegatePlan } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import type { SyncNodeDelegatePhase } from 'features/SyncNodeDelegate/useSyncNodeDelegateAuthorization'
import { useSyncNodeTokenDisplay } from 'features/SyncNodeDelegate/useSyncNodeTokenDisplay'
import { Button, Flex, Text } from 'ui/src'
import { zIndexes } from 'ui/src/theme'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { ModalName } from 'uniswap/src/features/telemetry/events'

function Row({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <Flex row justifyContent="space-between" gap="$spacing12">
      <Text variant="body3" color="$neutral2">
        {label}
      </Text>
      <Text variant="body3" color="$neutral1" textAlign="right" flexShrink={1} style={{ wordBreak: 'break-all' }}>
        {value}
      </Text>
    </Flex>
  )
}

function Disclosure({ plan, copy }: { plan: SyncNodeDelegatePlan; copy: SyncNodeDelegateCopy }): JSX.Element {
  const { disclosure } = plan
  const { symbol, format } = useSyncNodeTokenDisplay(disclosure.token, SYNCNODE_DELEGATE_CHAIN_ID)
  return (
    <Flex gap="$spacing12" width="100%">
      <Text variant="body3" color="$neutral2">
        {copy.intro}
      </Text>
      <Flex gap="$spacing8" p="$spacing12" borderRadius="$rounded12" backgroundColor="$surface2">
        <Row label={copy.labels.token} value={symbol ? `${symbol} (${disclosure.token})` : disclosure.token} />
        <Row label={copy.labels.total} value={format(disclosure.total)} />
        <Row label={copy.labels.validity} value={formatValidity(copy, disclosure.permit2ValidForSeconds)} />
        <Row label={copy.labels.maxPerPull} value={format(disclosure.maxPerPull)} />
        <Row label={copy.labels.maxPerDay} value={format(disclosure.maxPerDay)} />
        <Row label={copy.labels.treasury} value={disclosure.treasury} />
        <Row label={copy.labels.delegate} value={disclosure.delegate} />
        <Row
          label={copy.labels.signBefore}
          value={new Date(disclosure.bootstrapDeadline * 1000).toLocaleString()}
        />
      </Flex>
      <Text variant="body3" color="$neutral1">
        {copy.standingStatement}
      </Text>
      {disclosure.replacesDelegation ? (
        <Flex gap="$spacing4" p="$spacing12" borderRadius="$rounded12" backgroundColor="$statusCritical2">
          <Text variant="body3" color="$statusCritical">
            {copy.replacementTitle}
          </Text>
          <Text variant="body3" color="$statusCritical">
            {copy.replacementWarning(disclosure.replacesDelegation)}
          </Text>
        </Flex>
      ) : null}
    </Flex>
  )
}

/** Steps where closing would hide an outcome the user still has to see. */
function isBlocking(phase: SyncNodeDelegatePhase): boolean {
  return phase.kind === 'signing' || phase.kind === 'submitting'
}

export function SyncNodeDelegateAuthorizationModal({
  isOpen,
  phase,
  onAuthorize,
  onRecheck,
  onClose,
}: {
  isOpen: boolean
  phase: SyncNodeDelegatePhase
  onAuthorize: () => void
  onRecheck: () => void
  onClose: () => void
}): JSX.Element {
  const copy = useSyncNodeDelegateCopy()
  const blocking = isBlocking(phase)
  const close = (): void => {
    if (!blocking) {
      onClose()
    }
  }

  return (
    <Modal
      isModalOpen={isOpen}
      name={ModalName.SyncNodeDelegateAuthorization}
      onClose={close}
      isDismissible={!blocking}
      maxWidth={480}
      zIndex={zIndexes.popover}
    >
      <Flex p="$spacing24" gap="$spacing16" width="100%">
        <Text variant="subheading1" color="$neutral1">
          {phase.kind === 'unsupported'
            ? copy.unsupportedTitle
            : phase.kind === 'failed'
              ? copy.failedTitle
              : copy.title}
        </Text>

        {phase.kind === 'unsupported' ? (
          <Text variant="body3" color="$neutral2">
            {copy.unsupported[phase.reason]}
          </Text>
        ) : null}
        {phase.kind === 'alreadyAuthorized' ? (
          <Text variant="body3" color="$statusSuccess">
            {copy.alreadyAuthorized}
          </Text>
        ) : null}
        {phase.kind === 'failed' ? (
          <Text variant="body3" color="$statusCritical">
            {phase.message}
          </Text>
        ) : null}

        {phase.kind === 'disclosure' ||
        phase.kind === 'signing' ||
        phase.kind === 'submitting' ||
        phase.kind === 'confirming' ? (
          <Disclosure plan={phase.plan} copy={copy} />
        ) : null}

        {phase.kind === 'disclosure' && phase.notice === 'rejected' ? (
          <Text variant="body3" color="$statusWarning">
            {copy.rejected}
          </Text>
        ) : null}
        {phase.kind === 'signing' ? (
          <Text variant="body3" color="$accent1">
            {copy.signing}
          </Text>
        ) : null}
        {phase.kind === 'submitting' ? (
          <Text variant="body3" color="$accent1">
            {copy.submitting}
          </Text>
        ) : null}
        {phase.kind === 'confirming' ? (
          <Text variant="body3" color="$statusWarning">
            {phase.exhausted ? copy.confirmingExhausted : copy.confirming}
          </Text>
        ) : null}
        {phase.kind === 'confirmed' ? (
          <Text variant="body3" color="$statusSuccess">
            {copy.confirmed}
          </Text>
        ) : null}

        <Flex row gap="$spacing12" width="100%">
          {phase.kind === 'disclosure' ? (
            <>
              <Button fill emphasis="secondary" onPress={close}>
                {copy.cancel}
              </Button>
              <Button fill onPress={onAuthorize}>
                {phase.plan.authorization ? copy.authorize : copy.completeWithoutSignature}
              </Button>
            </>
          ) : phase.kind === 'signing' || phase.kind === 'submitting' ? (
            <Button fill loading isDisabled>
              {copy.authorize}
            </Button>
          ) : phase.kind === 'confirming' ? (
            <>
              <Button fill emphasis="secondary" onPress={close}>
                {copy.close}
              </Button>
              <Button fill isDisabled={!phase.exhausted} loading={!phase.exhausted} onPress={onRecheck}>
                {copy.recheck}
              </Button>
            </>
          ) : (
            <Button fill emphasis="secondary" onPress={close}>
              {copy.close}
            </Button>
          )}
        </Flex>
      </Flex>
    </Modal>
  )
}
