import { CurrencyAmount, Token } from '@uniswap/sdk-core'
import {
  AllowedSignatureData,
  BaseSignatureData,
  PermitInfo,
  PermitType,
  SignatureData,
  StandardSignatureData,
  UseERC20PermitState,
  useERC20Permit,
} from 'hooks/useERC20Permit'
import useTransactionDeadline from 'hooks/useTransactionDeadline'

const REMOVE_V2_LIQUIDITY_PERMIT_INFO: PermitInfo = {
  version: '1',
  name: 'Uniswap V2',
  type: PermitType.AMOUNT,
}

/**
 * Hook for handling ERC20 permit signatures for V2 liquidity tokens
 *
 * @param liquidityAmount - The liquidity token amount to permit
 * @param spender - The address that will be allowed to spend the tokens
 * @returns Permit state, signature data, and gather function
 */
export function useV2LiquidityTokenPermit(
  liquidityAmount: CurrencyAmount<Token> | null | undefined,
  spender: string | null | undefined,
): {
  signatureData: SignatureData | null
  state: UseERC20PermitState
  gatherPermitSignature: null | (() => Promise<void>)
} {
  const transactionDeadline = useTransactionDeadline()
  return useERC20Permit(
    liquidityAmount,
    spender,
    transactionDeadline,
    REMOVE_V2_LIQUIDITY_PERMIT_INFO,
  )
}

// Re-export types for convenience
export type { AllowedSignatureData, BaseSignatureData, StandardSignatureData }
