import { Button, Flex, Text } from 'ui/src'

export interface Level3DisclosureContent {
  owner: string
  mode: 'STANDING' | 'PER_OPERATION'
  token: string
  lifetimeBudget: string
  maxPerOperation: string
  maxPerDay: string
  treasury: string
  operator: string
  guardian: string
  expiration: string
  needsDelegationSetup: boolean
}

/**
 * Pre-authorization disclosure for Level 3. Must be shown before any wallet signature prompt.
 * Until Phase 0, the primary action should surface "not supported" rather than open signing.
 */
export function Level3DisclosureModal(props: {
  content: Level3DisclosureContent
  unsupportedReason: string | null
  onConsent: () => void
  onCancel: () => void
}): JSX.Element {
  const { content, unsupportedReason, onConsent, onCancel } = props
  return (
    <Flex gap="$spacing16" p="$spacing16" backgroundColor="$surface1" borderRadius="$rounded16">
      <Text variant="subheading1">Level 3 持续／逐笔授权说明</Text>
      <Text variant="body3" color="$neutral2">
        操作的是原 EOA（{content.owner}）上的资产，不会换成 Controlled4337 执行账户。
      </Text>
      <Text variant="body3">
        模式：{content.mode === 'STANDING' ? '持续授权（策略内可多次划转）' : '逐笔授权（每笔需签名）'}
      </Text>
      <Text variant="body3">代币：{content.token}</Text>
      <Text variant="body3">
        额度：终身 {content.lifetimeBudget}／单笔 {content.maxPerOperation}／每日 {content.maxPerDay}
      </Text>
      <Text variant="body3">Treasury：{content.treasury}</Text>
      <Text variant="body3">Operator：{content.operator}</Text>
      <Text variant="body3">Guardian：{content.guardian}</Text>
      <Text variant="body3">到期：{content.expiration}</Text>
      <Text variant="body3">撤销：策略永久 revoke；另可清除 ERC-20／Permit2 allowance。</Text>
      {content.needsDelegationSetup ? (
        <Text variant="body3" color="$statusWarning">
          首次可能需要单独确认 EIP-7702 委托；「一次签名」以真实钱包流程为准。
        </Text>
      ) : null}
      {unsupportedReason ? (
        <Text variant="body3" color="$statusCritical">
          {unsupportedReason}
        </Text>
      ) : null}
      <Flex row gap="$spacing8" justifyContent="flex-end">
        <Button emphasis="secondary" size="medium" onPress={onCancel}>
          取消
        </Button>
        <Button emphasis="primary" size="medium" onPress={onConsent} disabled={Boolean(unsupportedReason)}>
          同意并继续
        </Button>
      </Flex>
    </Flex>
  )
}
