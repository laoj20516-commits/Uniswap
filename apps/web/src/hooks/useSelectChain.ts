import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { useSwitchChain } from 'hooks/useSwitchChain'
import { useSetAtom } from 'jotai'
import { useCallback } from 'react'
import { chainSwitchErrorAtom } from 'state/chainSwitchError'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getLogger } from 'utilities/src/logger/logger'
import { UserRejectedRequestError } from 'viem'

export default function useSelectChain() {
  const switchChain = useSwitchChain()
  const setChainSwitchError = useSetAtom(chainSwitchErrorAtom)

  return useCallback(
    async (targetChain: UniverseChainId) => {
      try {
        await switchChain(targetChain)
        setChainSwitchError({ kind: 'idle' })
        return true
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const isPendingDuplicate = message.includes(
          "Request of type 'wallet_switchEthereumChain' already pending",
        )
        const isUserRejected = error instanceof UserRejectedRequestError

        if (!isPendingDuplicate && !isUserRejected) {
          getLogger().warn('useSelectChain', 'useSelectChain', message)

          setChainSwitchError({
            kind: 'failed',
            targetChainId: targetChain,
            message,
          })

          popupRegistry.addPopup(
            { failedSwitchNetwork: targetChain, type: PopupType.FailedSwitchNetwork },
            'failed-network-switch',
          )
        } else {
          setChainSwitchError({ kind: 'idle' })
        }
        return false
      }
    },
    [switchChain, setChainSwitchError],
  )
}
