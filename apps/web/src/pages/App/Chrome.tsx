import { ChainConnectivityWarning } from 'components/ChainConnectivityWarning'
import ClaimPopup from 'components/Popups/ClaimPopup'
import { PopupRenderer } from 'components/Popups/PopupRenderer'
import TopLevelModals from 'components/TopLevelModals'
import { useConnect } from 'hooks/useConnect'
import React from 'react'
import { logger } from 'utilities/src/logger/logger'

export default function AppChrome() {
  const connectCtx = useConnect()

  React.useEffect(() => {
    logger.debug('AppChrome', 'useEffect', '[AppChrome] useConnect context:', connectCtx)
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
