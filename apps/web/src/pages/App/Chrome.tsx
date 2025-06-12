import { ChainConnectivityWarning } from 'components/ChainConnectivityWarning'
import ClaimPopup from 'components/Popups/ClaimPopup'
import { PopupRenderer } from 'components/Popups/PopupRenderer'
import TopLevelModals from 'components/TopLevelModals'
import { useConnect } from 'hooks/useConnect'

export default function AppChrome() {
  try {
    const connection = useConnect()
    console.log('[AppChrome] useConnect context:', connection)
  } catch (e) {
    console.error('[AppChrome] useConnect error:', e)
  }

  return (
    <>
      <PopupRenderer />
      <ClaimPopup />
      <ChainConnectivityWarning />
      <TopLevelModals />
    </>
  )
}
