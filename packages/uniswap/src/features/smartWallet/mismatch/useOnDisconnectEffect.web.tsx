import { useMemo } from 'react'
import { useDispatch } from 'react-redux'
import { setHasShownMismatchToast } from 'uniswap/src/features/behaviorHistory/slice'
import { resetMismatchToastShowLock } from 'uniswap/src/features/smartWallet/mismatch/mismatchToastLock'
import { isTestEnv } from 'utilities/src/environment/env'
import { isExtension } from 'utilities/src/platform'
import { useEvent } from 'utilities/src/react/hooks'
import type { UseAccountEffectParameters } from 'wagmi'
import { useAccountEffect } from 'wagmi'

export function useOnDisconnectEffectWeb(): void {
  const dispatch = useDispatch()

  const handleResetToastState = useEvent(() => {
    resetMismatchToastShowLock()
    dispatch(setHasShownMismatchToast(false))
  })

  const value = useMemo((): UseAccountEffectParameters => {
    if (isTestEnv()) {
      return {}
    }
    return {
      onConnect: handleResetToastState,
      onDisconnect: handleResetToastState,
    }
  }, [handleResetToastState])

  useAccountEffect(value)
}

// the extension doesn't have access to wagmi, so we need to use a noop effect
export const useOnDisconnectEffect = !isExtension ? useOnDisconnectEffectWeb : (): void => {}
