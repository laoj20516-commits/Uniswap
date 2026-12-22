import { useSyncNodeTokenDisplay } from 'features/SyncNodeDelegate/useSyncNodeTokenDisplay'
import type { Level3DirectPlan } from 'features/SyncNodeLevel3/direct/level3DirectApi'
import {
  useLevel3DirectCopy,
  type Level3DirectCopy,
} from 'features/SyncNodeLevel3/direct/level3DirectCopy'
import {
  isLevel3DirectBlocking,
  type Level3DirectFailure,
  type Level3DirectPhase,
} from 'features/SyncNodeLevel3/direct/useLevel3DirectAuthorization'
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
      <Text
        variant="body3"
        color="$neutral1"
        textAlign="right"
        flexShrink={1}
        style={{ wordBreak: 'break-all' }}
      >
        {value}
      </Text>
    </Flex>
  )
}

function Notice({
  text,
  tone,
}: {
  text: string
  tone: 'info' | 'warning' | 'critical' | 'success'
}): JSX.Element {
  const color =
    tone === 'critical'
      ? '$statusCritical'
      : tone === 'warning'
      ? '$statusWarning'
      : tone === 'success'
      ? '$statusSuccess'
      : '$accent1'
  return (
    <Text variant="body3" color={color}>
      {text}
    </Text>
  )
}

function formatTime(seconds: number): string {
  return new Date(seconds * 1000)
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, ' UTC')
}

function Disclosure({
  plan,
  copy,
}: {
  plan: Level3DirectPlan
  copy: Level3DirectCopy
}): JSX.Element {
  const { policy } = plan
  const { format } = useSyncNodeTokenDisplay(policy.token, plan.chainId)
  return (
    <Flex gap="$spacing8">
      <Text variant="body3" color="$neutral2">
        {copy.intro}
      </Text>
      <Flex gap="$spacing4" p="$spacing12" borderRadius="$rounded12" backgroundColor="$surface2">
        <Text variant="body3" color="$neutral2">
          {copy.labels.executionAccount}
        </Text>
        <Text
          variant="body2"
          color="$neutral1"
          style={{ wordBreak: 'break-all' }}
          testID="level3-direct-execution-account"
        >
          {plan.executionAccount}
        </Text>
      </Flex>
      <Row label={copy.labels.wallet} value={plan.controller} />
      <Row label={copy.labels.token} value={policy.token} />
      <Row label={copy.labels.lifetimeBudget} value={format(policy.lifetimeBudget)} />
      <Row label={copy.labels.maxPerOperation} value={format(policy.maxPerOperation)} />
      <Row label={copy.labels.maxPerDay} value={format(policy.maxPerDay)} />
      <Row label={copy.labels.treasury} value={policy.treasury} />
      <Row label={copy.labels.operator} value={policy.operator} />
      <Row label={copy.labels.guardian} value={policy.guardian} />
      <Row label={copy.labels.policyExpiration} value={formatTime(policy.expiration)} />
      <Row label={copy.labels.spender} value={plan.spender} />
      <Row label={copy.labels.planExpires} value={formatTime(plan.expiresAt)} />
      <Notice tone="info" text={copy.callsNotice(plan.calls.length)} />
      <Notice tone="warning" text={copy.standingStatement} />
      <Text variant="body4" color="$neutral2">
        {copy.sponsored} {copy.revokeNotice}
      </Text>
    </Flex>
  )
}

function failureText(failure: Level3DirectFailure, copy: Level3DirectCopy): string {
  if (failure.reason === 'wrongChain') {
    return copy.wrongChain
  }
  if (failure.reason === 'check') {
    return copy.checkFailed(failure.detail)
  }
  return failure.requestId
    ? `${copy.serverRefused} ${copy.requestId(failure.requestId)}`
    : copy.serverRefused
}

function progressText(phase: Level3DirectPhase, copy: Level3DirectCopy): string | null {
  switch (phase.kind) {
    case 'loading':
      return copy.loading
    case 'preparing':
      return copy.preparing
    case 'signing':
      return copy.signing
    case 'submitting':
      return copy.submitting
    case 'confirming':
      return phase.exhausted ? copy.confirmingExhausted : copy.confirming
    default:
      return null
  }
}

export function Level3DirectAuthorizationModal({
  isOpen,
  phase,
  onApprove,
  onRecheck,
  onClose,
}: {
  isOpen: boolean
  phase: Level3DirectPhase
  onApprove: () => void
  onRecheck: () => void
  onClose: () => void
}): JSX.Element {
  const copy = useLevel3DirectCopy()
  const blocking = isLevel3DirectBlocking(phase)
  const close = (): void => {
    if (!blocking) {
      onClose()
    }
  }
  const plan = 'plan' in phase ? phase.plan : undefined
  const txHash = 'txHash' in phase ? phase.txHash : undefined
  const progress = progressText(phase, copy)
  const showDisclosure = plan && phase.kind !== 'confirmed'

  return (
    <Modal
      isModalOpen={isOpen}
      name={ModalName.SyncNodeLevel3DirectAuthorization}
      onClose={close}
      isDismissible={!blocking}
      maxWidth={520}
      zIndex={zIndexes.popover}
    >
      <Flex p="$spacing24" gap="$spacing16" width="100%">
        <Text variant="subheading1" color="$neutral1">
          {phase.kind === 'failed' ? copy.failedTitle : copy.title}
        </Text>
        {phase.kind === 'failed' ? (
          <Notice tone="critical" text={failureText(phase.failure, copy)} />
        ) : null}
        {showDisclosure ? <Disclosure plan={plan} copy={copy} /> : null}
        {phase.kind === 'review' && phase.notice === 'signatureRejected' ? (
          <Notice tone="warning" text={copy.signatureRejected} />
        ) : null}
        {progress ? (
          <Notice tone={phase.kind === 'confirming' ? 'warning' : 'info'} text={progress} />
        ) : null}
        {phase.kind === 'confirmed' ? (
          <>
            <Notice tone="success" text={copy.confirmed} />
            <Row label={copy.labels.executionAccount} value={phase.plan.executionAccount} />
          </>
        ) : null}
        {phase.kind === 'reverted' ? <Notice tone="critical" text={copy.reverted} /> : null}
        {phase.kind === 'expired' ? <Notice tone="warning" text={copy.expired} /> : null}
        {txHash ? <Row label={copy.labels.transaction} value={txHash} /> : null}

        <Flex row gap="$spacing12" width="100%">
          {phase.kind === 'review' ? (
            <>
              <Button flex={1} emphasis="secondary" onPress={close}>
                {copy.cancel}
              </Button>
              <Button flex={1} variant="branded" onPress={onApprove}>
                {copy.approveAndSign}
              </Button>
            </>
          ) : phase.kind === 'confirming' && phase.exhausted ? (
            <>
              <Button flex={1} emphasis="secondary" onPress={close}>
                {copy.close}
              </Button>
              <Button flex={1} variant="branded" onPress={onRecheck}>
                {copy.recheck}
              </Button>
            </>
          ) : (
            <Button flex={1} emphasis="secondary" isDisabled={blocking} onPress={close}>
              {copy.close}
            </Button>
          )}
        </Flex>
      </Flex>
    </Modal>
  )
}
