import { useDispatch } from 'react-redux'
import { updateDelegateImplementationState } from 'uniswap/src/features/smartWallet/delegation/slice'
import { useEvent } from 'utilities/src/react/hooks'

/** `input.delegateImplementationAddress` = EIP-7702 delegate implementation for that chain. */
export function useUpdateDelegateImplementationState(): (input: {
  chainId: string
  delegateImplementationAddress: string
}) => void {
  const dispatch = useDispatch()
  return useEvent((input: { chainId: string; delegateImplementationAddress: string }) => {
    dispatch(updateDelegateImplementationState(input))
  })
}
