import useSelectChain from 'hooks/useSelectChain'
import { useCallback } from 'react'
import { useDispatch } from 'react-redux'
import { lpIncentivesClaimSaga } from 'state/sagas/lp_incentives/lpIncentivesSaga'
import { LpIncentivesClaimParams } from 'state/sagas/lp_incentives/types'
import { isUniverseChainId, UniverseChainId } from 'uniswap/src/features/chains/types'

export function useLpIncentivesClaim() {
  const dispatch = useDispatch()
  const selectChain = useSelectChain()

  return useCallback(
    (params: Omit<LpIncentivesClaimParams, 'selectChain'>) => {
      const wrappedSelectChain = async (targetChainId: UniverseChainId) => {
        if (!isUniverseChainId(targetChainId)) {
          return false
        }
        return selectChain(targetChainId)
      }
      dispatch(
        lpIncentivesClaimSaga.actions.trigger({
          ...params,
          selectChain: wrappedSelectChain,
        }),
      )
    },
    [dispatch, selectChain],
  )
}
