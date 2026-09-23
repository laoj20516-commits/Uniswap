import type { ApprovalResponse as ApprovalResponseGenerated } from 'uniswap/src/data/tradingApi/__generated__/models/ApprovalResponse'
import type { TransactionRequest } from 'uniswap/src/data/tradingApi/__generated__/models/TransactionRequest'

/**
 * Production `check_approval` response shape: OpenAPI validation allows `approval` / `cancel` to be null
 * when allowance is sufficient (see backend `ApprovalResponse` + `ApprovalResponseSchema`).
 * Codegen types incorrectly mark both fields as required `TransactionRequest`.
 */
export type ApprovalResponse = Omit<ApprovalResponseGenerated, 'approval' | 'cancel'> & {
  approval: TransactionRequest | null
  cancel: TransactionRequest | null
}

/** Optimistic cache patch after ERC-20 approve mines — matches `approval:null` from live check_approval. */
export function withApprovalSatisfied(response: ApprovalResponse): ApprovalResponse {
  return {
    ...response,
    approval: null,
    cancel: null,
  }
}
