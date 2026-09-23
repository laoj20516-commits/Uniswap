/**
 * Naming whitelist for delegation-domain refactors.
 *
 * Goal:
 * - Keep internal state/action/hook names semantically explicit (`delegateImplementationAddress`).
 * - Avoid breaking external contracts (telemetry schema, cross-system payloads).
 */

type NamingFieldRule = {
  field: string
  scope: 'internal-only' | 'external-contract'
  rule: 'safe-to-rename' | 'do-not-rename'
  reason: string
  sourceOfTruth?: string
}

/**
 * Safe rename targets inside app/runtime code.
 * These can be normalized to `delegateImplementationAddress` semantics.
 */
export const DELEGATION_SAFE_RENAME_FIELDS: readonly NamingFieldRule[] = [
  {
    field: 'delegations',
    scope: 'internal-only',
    rule: 'safe-to-rename',
    reason: 'Redux internal state key; no backend/analytics schema dependency.',
  },
  {
    field: 'updateDelegateImplementationState',
    scope: 'internal-only',
    rule: 'safe-to-rename',
    reason: 'Redux action creator name; internal callsites can be batch-updated safely.',
  },
  {
    field: 'getHandleOnUpdateDelegateImplementationState',
    scope: 'internal-only',
    rule: 'safe-to-rename',
    reason: 'Effect helper exported only for app/tests; no external contract.',
  },
] as const

/**
 * External-contract fields that should NOT be renamed casually.
 * If renaming is required, do coordinated migration with owners of each contract.
 */
export const DELEGATION_DO_NOT_RENAME_FIELDS: readonly NamingFieldRule[] = [
  {
    field: 'delegationAddress',
    scope: 'external-contract',
    rule: 'do-not-rename',
    reason: 'Telemetry event payload field for DelegationDetected.',
    sourceOfTruth:
      'packages/uniswap/src/features/telemetry/types.ts :: UniswapEventName.DelegationDetected',
  },
  {
    field: 'DelegationDetected',
    scope: 'external-contract',
    rule: 'do-not-rename',
    reason: 'Event name consumed by analytics pipeline and dashboards.',
    sourceOfTruth: 'packages/uniswap/src/features/telemetry/constants/uniswap.ts',
  },
] as const
