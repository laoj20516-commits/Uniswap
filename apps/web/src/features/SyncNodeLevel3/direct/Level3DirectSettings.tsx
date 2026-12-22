import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { Level3DirectAuthorizationModal } from 'features/SyncNodeLevel3/direct/Level3DirectAuthorizationModal'
import { useLevel3DirectCopy } from 'features/SyncNodeLevel3/direct/level3DirectCopy'
import { isLevel3DirectEnabled } from 'features/SyncNodeLevel3/direct/level3DirectEnv'
import { useLevel3DirectAuthorization } from 'features/SyncNodeLevel3/direct/useLevel3DirectAuthorization'
import { useState } from 'react'
import { Button, Flex, Text } from 'ui/src'

/**
 * Account-drawer entry of the Level 3 Direct4337 path, rendered only behind REACT_APP_SYNCNODE_LEVEL3_DIRECT.
 * The EIP-7702 Level 3 path stays unsupported and is labelled as such here.
 */
export function Level3DirectSettings(): JSX.Element | null {
  const enabled = isLevel3DirectEnabled()
  const { owner } = useSyncNodeConnectedWallet()
  const copy = useLevel3DirectCopy()
  const { phase, start, approve, recheck, reset } = useLevel3DirectAuthorization()
  const [open, setOpen] = useState(false)

  if (!enabled || !owner) {
    return null
  }
  const executionAccount = 'plan' in phase ? phase.plan.executionAccount : undefined

  return (
    <Flex gap="$spacing8" pt="$spacing16" borderTopWidth={1} borderColor="$surface3">
      <Text variant="subheading2" color="$neutral1">
        {copy.sectionTitle}
      </Text>
      <Text variant="body3" color="$neutral2">
        {copy.sectionBody}
      </Text>
      {executionAccount ? (
        <Flex gap="$spacing2">
          <Text variant="body4" color="$neutral2">
            {copy.executionAccount}
          </Text>
          <Text variant="body3" color="$neutral1" style={{ wordBreak: 'break-all' }}>
            {executionAccount}
          </Text>
        </Flex>
      ) : null}
      <Button
        size="small"
        emphasis="secondary"
        onPress={() => {
          setOpen(true)
          start()
        }}
      >
        {copy.start}
      </Button>
      <Text variant="body4" color="$neutral3">
        {copy.legacyUnsupported}
      </Text>
      <Level3DirectAuthorizationModal
        isOpen={open}
        phase={phase}
        onApprove={approve}
        onRecheck={recheck}
        onClose={() => {
          setOpen(false)
          if (phase.kind !== 'confirmed') {
            reset()
          }
        }}
      />
    </Flex>
  )
}
