import { ChainConnectivityWarning } from 'components/ChainConnectivityWarning'
import ClaimPopup from 'components/Popups/ClaimPopup'
import { PopupRenderer } from 'components/Popups/PopupRenderer'
import TopLevelModals from 'components/TopLevelModals'
import { useConnect } from 'hooks/useConnect'
import React from 'react'
import { getLogger } from 'utilities/src/logger/logger'

export function AppChrome() {
  const connectCtx = useConnect()

  React.useEffect(() => {
    getLogger().debug('AppChrome', 'useEffect', '[AppChrome] useConnect context:', connectCtx)
  }, [connectCtx])

  return (
    <>
      <PopupRenderer />
      <ClaimPopup />
      <ChainConnectivityWarning />
      <TopLevelModals />
    </>
  )
}
