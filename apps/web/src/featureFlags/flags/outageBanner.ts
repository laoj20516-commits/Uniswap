import { ApolloError } from '@apollo/client'
import { useSetAtom } from 'jotai'
import { atomWithReset, useResetAtom } from 'jotai/utils'
import { useEffect } from 'react'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

export type ChainOutageData = {
  chainId: UniverseChainId
  version?: ProtocolVersion
}

export const manualChainOutageAtom = atomWithReset<ChainOutageData | undefined>(undefined)
export function useUpdateManualOutage({
  chainId,
  errorV3,
  errorV2,
}: {
  chainId?: UniverseChainId
  errorV3?: ApolloError
  errorV2?: ApolloError
}) {
  const setManualOutage = useSetAtom(manualChainOutageAtom)
  const resetManualOutage = useResetAtom(manualChainOutageAtom)

  // Move state updates to useEffect to avoid updating state during render
  // This prevents the "Cannot update a component while rendering a different component" warning
  useEffect(() => {
    resetManualOutage()
    if (errorV3 && chainId) {
      setManualOutage({ chainId })
    } else if (errorV2 && chainId) {
      setManualOutage({ chainId, version: ProtocolVersion.V2 })
    }
  }, [chainId, errorV3, errorV2, resetManualOutage, setManualOutage])
}
