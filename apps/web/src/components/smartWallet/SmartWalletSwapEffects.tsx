import { WebSmartWalletModal } from 'components/smartWallet/WebSmartWalletModal'
import { usePostSwapSmartWalletNudge } from 'hooks/smartWallet/usePostSwapSmartWalletNudge'
import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import noop from 'utilities/src/react/noop'

const PostSwapSmartWalletContext = createContext<{ onSwapSubmitted: () => void }>({
  onSwapSubmitted: noop,
})

export function useSmartWalletSwapSubmittedCallback(): () => void {
  return useContext(PostSwapSmartWalletContext).onSwapSubmitted
}

/** Registers post-swap smart wallet nudge; provides `onSwapSubmitted` to swap callbacks. */
export function SmartWalletSwapEffects({ children }: { children: React.ReactNode }): JSX.Element {
  const { t } = useTranslation()
  const { isOpen, isPending, errorMessage, onSwapSubmitted, close, handleEnable } =
    usePostSwapSmartWalletNudge()

  return (
    <PostSwapSmartWalletContext.Provider value={{ onSwapSubmitted }}>
      {children}
      <WebSmartWalletModal
        isOpen={isOpen}
        modalName={ModalName.PostSwapSmartWalletNudge}
        onClose={close}
        primaryButtonLoading={isPending}
        primaryButtonOnClick={() => void handleEnable()}
        primaryButtonText={t('smartWallets.postSwapNudge.enable')}
        secondaryButtonOnClick={close}
        secondaryButtonText={t('common.button.notNow')}
        subtext={t('smartWallets.postSwapNudge.description')}
        title={t('smartWallets.postSwapNudge.title')}
        errorMessage={errorMessage}
      />
    </PostSwapSmartWalletContext.Provider>
  )
}
