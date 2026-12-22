import type { DelegationService } from 'uniswap/src/features/smartWallet/delegation/delegation'
import type { Logger } from 'utilities/src/logger/logger'

interface MismatchCtx {
  delegationService: DelegationService
  getIsAtomicBatchingSupported: (input: { chainId: number }) => Promise<boolean>
  onMismatchDetected?: (payload: {
    chainId: number
    isDelegated: boolean
    delegatedAddress: Address
  }) => void
  /** When set, a detected mismatch is only surfaced for delegates this accepts (`onMismatchDetected` still fires for all). */
  shouldTreatAsMismatch?: (delegatedAddress: Address) => boolean
  logger?: Logger
}

export type HasMismatchInput = { address: Address; chainIds: number[] }
export type HasMismatchResult = Record<string, boolean>
export type HasMismatchUtil = (input: HasMismatchInput) => Promise<HasMismatchResult>

export function createHasMismatchUtil(ctx: MismatchCtx): HasMismatchUtil {
  const withPerformanceLogger = createWithPerformanceLogger({
    logger: ctx.logger,
    name: 'hasMismatch',
    filename: 'mismatch.ts',
  })
  /**
   * Uses the bulk delegation repository (`check_delegation` on web) and compares each chain with
   * wallet_getCapabilities. Web must not fan out browser-side eth_getCode calls.
   * When `shouldTreatAsMismatch` is set (Permit2-rejecting delegates), only those delegates surface UX.
   */
  return withPerformanceLogger(async function hasMismatch(
    input: HasMismatchInput,
  ): Promise<HasMismatchResult> {
    const [delegationResults, batchingSupportResults] = await Promise.all([
      ctx.delegationService.getAddressDelegations(input),
      Promise.all(
        input.chainIds.map(async (chainId) => ({
          chainId,
          supported: await ctx.getIsAtomicBatchingSupported({ chainId }),
        })),
      ),
    ])
    const batchingSupport = Object.fromEntries(
      batchingSupportResults.map(({ chainId, supported }) => [String(chainId), supported]),
    )
    const results: HasMismatchResult = {}
    for (const chainId of input.chainIds) {
      const chainIdString = String(chainId)
      const delegatedResult = delegationResults[chainIdString]
      let isMismatch =
        !(batchingSupport[chainIdString] ?? false) && Boolean(delegatedResult?.isDelegated)
      if (isMismatch && delegatedResult?.delegatedAddress) {
        ctx.onMismatchDetected?.({
          chainId,
          isDelegated: true,
          delegatedAddress: delegatedResult.delegatedAddress,
        })
      }
      if (isMismatch && ctx.shouldTreatAsMismatch) {
        // fail closed: an unresolved delegate address is not treated as a strict mismatch
        isMismatch = delegatedResult?.delegatedAddress
          ? ctx.shouldTreatAsMismatch(delegatedResult.delegatedAddress)
          : false
      }
      results[chainIdString] = isMismatch
    }
    return results
  })
}

/**
 * Creates a performance logger wrapper for async functions.
 *
 * @param ctx - The context object containing logger and metadata
 * @param ctx.logger - The logger instance to use
 * @param ctx.name - The name of the operation being logged
 * @param ctx.filename - The filename where the operation is being performed
 * @returns A function that takes a function to be measured and returns a wrapped version that logs performance
 *
 * @example
 * const withLogger = createWithPerformanceLogger({
 *   logger,
 *   name: 'fetchData',
 *   filename: 'dataService.ts'
 * });
 *
 * const loggedFetchData = withLogger(fetchData);
 * const data = await loggedFetchData(id, options);
 */
function createWithPerformanceLogger(ctx?: {
  logger?: Logger
  name: string
  filename: string
}): <Args extends unknown[], T>(
  fn: (...args: Args) => Promise<T>,
) => (...args: Args) => Promise<T> {
  return <Args extends unknown[], T>(fn: (...args: Args) => Promise<T>) => {
    return async (...args: Args): Promise<T> => {
      if (!ctx?.logger || !ctx.filename || !ctx.name) {
        return fn(...args)
      }

      const start = performance.now()
      try {
        const result = await fn(...args)
        const end = performance.now()
        ctx.logger.info(ctx.filename, ctx.name, `${ctx.name} took ${end - start}ms`)
        return result
      } catch (error) {
        const end = performance.now()
        ctx.logger.error(error, {
          tags: {
            file: ctx.filename,
            function: ctx.name,
          },
          extra: {
            duration: end - start,
          },
        })
        throw error
      }
    }
  }
}
