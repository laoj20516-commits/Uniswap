import { formatValidity } from 'features/SyncNodeDelegate/syncNodeDelegateCopy'
import { useSyncNodeTokenDisplay } from 'features/SyncNodeDelegate/useSyncNodeTokenDisplay'
import type { SyncNodePermit2Plan } from 'features/SyncNodePermit2/syncNodePermit2Api'
import { useSyncNodePermit2Copy, type SyncNodePermit2Copy } from 'features/SyncNodePermit2/syncNodePermit2Copy'
import type { SyncNodePermit2Phase } from 'features/SyncNodePermit2/useSyncNodePermit2Authorization'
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

function Notice({ text, tone }: { text: string; tone: 'info' | 'warning' | 'critical' | 'success' }): JSX.Element {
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

const METHOD_COPY: Record<
  SyncNodePermit2Plan['method'],
  (plan: SyncNodePermit2Plan, copy: SyncNodePermit2Copy) => { intro: string; notice: string }
> = {
  ERC2612: (_plan, copy) => ({ intro: copy.erc2612.intro, notice: copy.erc2612.notice }),
  ACCOUNT_BATCH: (plan, copy) => ({
    intro: copy.accountBatch.intro,
    notice: copy.accountBatch.notice(plan.accountBatch?.calls.length ?? 0),
  }),
  PERMIT2: (_plan, copy) => ({ intro: copy.intro, notice: copy.noApproveNeeded }),
}

function methodCopy(plan: SyncNodePermit2Plan, copy: SyncNodePermit2Copy): { intro: string; notice: string } {
  return METHOD_COPY[plan.method](plan, copy)
}

const STANDING_STATEMENT: Record<SyncNodePermit2Plan['method'], (copy: SyncNodePermit2Copy) => string> = {
  ERC2612: (copy) => copy.erc2612.standingStatement,
  ACCOUNT_BATCH: (copy) => copy.accountBatch.standingStatement,
  PERMIT2: (copy) => copy.standingStatement,
}

function Disclosure({ plan, copy }: { plan: SyncNodePermit2Plan; copy: SyncNodePermit2Copy }): JSX.Element {
  const { symbol, format } = useSyncNodeTokenDisplay(plan.token, plan.chainId)
  const erc2612 = plan.method === 'ERC2612'
  const { intro, notice } = methodCopy(plan, copy)
  return (
    <Flex gap="$spacing12" width="100%">
      <Text variant="body3" color="$neutral2">
        {intro}
      </Text>
      <Flex gap="$spacing8" p="$spacing12" borderRadius="$rounded12" backgroundColor="$surface2">
        {plan.accountBatch ? (
          <>
            <Row label={copy.accountBatch.executionAccount} value={plan.accountBatch.executionAccount} />
            <Row label={copy.accountBatch.accountBalance} value={format(plan.accountBatch.accountTokenBalance)} />
          </>
        ) : null}
        <Row label={copy.labels.token} value={symbol ? `${symbol} (${plan.token})` : plan.token} />
        <Row label={copy.labels.amount} value={format(plan.amount)} />
        <Row
          label={erc2612 ? copy.erc2612.validity : copy.labels.validity}
          value={formatValidity(copy, plan.permitTtlSeconds)}
        />
        <Row label={copy.labels.maxPerPull} value={format(plan.maxPerPull)} />
        <Row label={copy.labels.maxPerDay} value={format(plan.maxPerDay)} />
        <Row label={copy.labels.treasury} value={plan.treasury} />
        <Row label={copy.labels.spender} value={plan.spender} />
        {erc2612 ? null : <Row label={copy.labels.permit2} value={plan.permit2} />}
        {plan.lifetime.frozenBudget !== null ? (
          <Row label={copy.labels.lifetimeBudget} value={format(plan.lifetime.frozenBudget)} />
        ) : null}
        <Row label={copy.labels.completeBefore} value={new Date(plan.planExpiresAt * 1000).toLocaleString()} />
      </Flex>
      <Text variant="body3" color="$neutral2">
        {notice}
      </Text>
      {plan.accountBatch ? (
        <>
          <Text variant="body3" color="$neutral1">
            {copy.accountBatch.sponsoredDisclosure(
              format(plan.amount),
              new Date(plan.accountBatch.expiration * 1000).toLocaleString(),
            )}
          </Text>
          <Text
            variant="body3"
            color={plan.accountBatch.accountTokenBalance < plan.amount ? '$statusWarning' : '$neutral2'}
          >
            {copy.accountBatch.fundingNote}
          </Text>
        </>
      ) : null}
      {erc2612 ? (
        <Text variant="body3" color="$neutral2">
          {copy.erc2612.deadlineNote}
        </Text>
      ) : null}
      <Text variant="body3" color="$neutral2">
        {plan.lifetime.frozenBudget !== null
          ? copy.lifetimeFrozen(format(plan.lifetime.frozenBudget), format(plan.lifetime.grantable))
          : copy.lifetimeFirst}
      </Text>
      <Text variant="body3" color="$neutral1">
        {STANDING_STATEMENT[plan.method](copy)}
      </Text>
    </Flex>
  )
}

function Granted({ plan, amount, copy }: { plan: SyncNodePermit2Plan; amount: bigint; copy: SyncNodePermit2Copy }): JSX.Element {
  const { format } = useSyncNodeTokenDisplay(plan.token, plan.chainId)
  return <Notice tone="success" text={copy.confirmed(format(amount))} />
}

/** Wallet prompts and the hand-over: closing would hide an outcome the user still has to see. */
function isBlocking(phase: SyncNodePermit2Phase): boolean {
  switch (phase.kind) {
    case 'sponsoringBatch':
    case 'signingBatch':
    case 'submittingBatch':
    case 'preparing':
    case 'signing':
    case 'submitting':
      return true
    default:
      return false
  }
}

function progressText(phase: SyncNodePermit2Phase, copy: SyncNodePermit2Copy): string | null {
  switch (phase.kind) {
    case 'sponsoringBatch':
      return copy.accountBatch.sponsoring
    case 'signingBatch':
      return copy.accountBatch.signing
    case 'submittingBatch':
      return copy.accountBatch.submitting
    case 'preparing':
      return copy.preparing
    case 'signing':
      return phase.plan.method === 'ERC2612' ? copy.erc2612.signing : copy.signing
    case 'submitting':
      return copy.submitting
    case 'confirming':
      return phase.exhausted ? copy.confirmingExhausted : copy.confirming
    default:
      return null
  }
}

export function SyncNodePermit2AuthorizationModal({
  isOpen,
  phase,
  onContinue,
  onRecheck,
  onClose,
}: {
  isOpen: boolean
  phase: SyncNodePermit2Phase
  onContinue: () => void
  onRecheck: () => void
  onClose: () => void
}): JSX.Element {
  const copy = useSyncNodePermit2Copy()
  const blocking = isBlocking(phase)
  const close = (): void => {
    if (!blocking) {
      onClose()
    }
  }
  const plan = 'plan' in phase ? phase.plan : undefined
  const hash = phase.kind === 'confirmed' || phase.kind === 'confirming' ? phase.hash : undefined
  const progress = progressText(phase, copy)
  const recheckable = phase.kind === 'confirming' && phase.exhausted

  return (
    <Modal
      isModalOpen={isOpen}
      name={ModalName.SyncNodePermit2Authorization}
      onClose={close}
      isDismissible={!blocking}
      maxWidth={480}
      zIndex={zIndexes.popover}
    >
      <Flex p="$spacing24" gap="$spacing16" width="100%">
        <Text variant="subheading1" color="$neutral1">
          {phase.kind === 'failed'
            ? copy.failedTitle
            : phase.kind === 'tokenDisabled'
              ? copy.tokenDisabledTitle
              : phase.kind === 'lifetimeBudgetExhausted'
                ? copy.lifetimeBudgetExhaustedTitle
                : copy.title}
        </Text>

        {phase.kind === 'alreadyAuthorized' ? <Notice tone="success" text={copy.alreadyAuthorized} /> : null}
        {phase.kind === 'noSponsoredPath' ? <Notice tone="warning" text={copy.noSponsoredPath} /> : null}
        {phase.kind === 'tokenDisabled' ? <Notice tone="warning" text={copy.tokenDisabled} /> : null}
        {phase.kind === 'lifetimeBudgetExhausted' ? (
          <Notice tone="warning" text={copy.lifetimeBudgetExhausted} />
        ) : null}
        {phase.kind === 'failed' ? <Notice tone="critical" text={phase.message} /> : null}
        {plan && phase.kind !== 'confirmed' ? <Disclosure plan={plan} copy={copy} /> : null}

        {phase.kind === 'disclosure' && phase.notice === 'batchRejected' ? (
          <Notice tone="warning" text={copy.accountBatch.rejected} />
        ) : null}
        {phase.kind === 'disclosure' && phase.notice === 'batchFeeOutdated' ? (
          <Notice tone="warning" text={copy.accountBatch.feeOutdated} />
        ) : null}
        {phase.kind === 'disclosure' && phase.notice === 'signatureRejected' ? (
          <Notice
            tone="warning"
            text={phase.plan.method === 'ERC2612' ? copy.erc2612.signatureRejected : copy.signatureRejected}
          />
        ) : null}
        {progress ? (
          <Notice tone={phase.kind === 'confirming' ? 'warning' : 'info'} text={progress} />
        ) : null}
        {phase.kind === 'confirmed' ? <Granted plan={phase.plan} amount={phase.grantedAmount} copy={copy} /> : null}
        {hash ? <Row label={copy.transaction} value={hash} /> : null}

        <Flex row gap="$spacing12" width="100%">
          {phase.kind === 'disclosure' ? (
            <>
              <Button fill emphasis="secondary" onPress={close}>
                {copy.cancel}
              </Button>
              <Button fill onPress={onContinue}>
                {copy.agree}
              </Button>
            </>
          ) : blocking ? (
            <Button fill loading isDisabled>
              {copy.agree}
            </Button>
          ) : recheckable || phase.kind === 'confirming' ? (
            <>
              <Button fill emphasis="secondary" onPress={close}>
                {copy.close}
              </Button>
              <Button fill isDisabled={!recheckable} loading={!recheckable} onPress={onRecheck}>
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
