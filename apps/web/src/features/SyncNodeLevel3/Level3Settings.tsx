import { Level3DisclosureModal, type Level3DisclosureContent } from 'features/SyncNodeLevel3/Level3DisclosureModal'
import { getLevel3Config } from 'features/SyncNodeLevel3/api'
import { useLevel3Authorization } from 'features/SyncNodeLevel3/useLevel3Authorization'
import { useCallback, useEffect, useState } from 'react'
import { Button, Flex, Text } from 'ui/src'
import type { Address } from 'viem'

/**
 * Settings entry for Level 3. Shows Phase 0 gate status; does not replace Level 2 / ERC-2612 flows.
 */
export function Level3Settings(props: {
  owner: Address | null
  chainId: number | null
  disclosure: Level3DisclosureContent
}): JSX.Element {
  const { owner, chainId, disclosure } = props
  const { state, start, reset } = useLevel3Authorization()
  const [gateMessage, setGateMessage] = useState<string | null>(null)
  const [showDisclosure, setShowDisclosure] = useState(false)

  useEffect(() => {
    let cancelled = false
    void getLevel3Config()
      .then((cfg) => {
        if (cancelled) return
        setGateMessage(
          cfg.phase0AllowlistEmpty ? (cfg.message ?? 'Level 3 Phase 0 MetaMask allowlist is empty') : null,
        )
      })
      .catch(() => {
        if (!cancelled) setGateMessage('Could not load Level 3 config')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    reset()
  }, [owner, chainId, reset])

  const onConsent = useCallback(() => {
    if (!owner || chainId === null) return
    setShowDisclosure(false)
    void start({ owner, chainId })
  }, [owner, chainId, start])

  return (
    <Flex gap="$spacing12">
      <Text variant="subheading2">Level 3（MetaMask EIP-7702）</Text>
      {gateMessage ? (
        <Text variant="body3" color="$neutral2">
          {gateMessage}
        </Text>
      ) : null}
      {state.status === 'unsupported' ? (
        <Text variant="body3" color="$statusWarning">
          {state.reason}
        </Text>
      ) : null}
      {state.status === 'error' ? (
        <Text variant="body3" color="$statusCritical">
          {state.message}
        </Text>
      ) : null}
      <Button
        emphasis="secondary"
        size="small"
        disabled={!owner || chainId === null}
        onPress={() => setShowDisclosure(true)}
      >
        查看 Level 3 授权说明
      </Button>
      {showDisclosure ? (
        <Level3DisclosureModal
          content={{
            ...disclosure,
            needsDelegationSetup: disclosure.needsDelegationSetup || Boolean(gateMessage),
          }}
          unsupportedReason={gateMessage}
          onConsent={onConsent}
          onCancel={() => setShowDisclosure(false)}
        />
      ) : null}
    </Flex>
  )
}
