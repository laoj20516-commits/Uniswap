import type { FiatNumberType, NumberType } from 'utilities/src/format/types'
export { NumberType } from 'utilities/src/format/types'

// Shared bridge types for gradual migration away from enum-only type boundaries.
export type BridgedNumberType = NumberType | (string & {})
export type BridgedFiatNumberType = FiatNumberType | (string & {})
