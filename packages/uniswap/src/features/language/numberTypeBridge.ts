import type { FiatNumberType, NumberType } from 'utilities/src/format/types'

// Accept legacy enum-typed values and string-compatible values during migration.
// Keep this boundary type narrow to formatting-related modules.
export type BridgedNumberType = NumberType | (string & {})

// Fiat-only counterpart used by conversion/fiat format paths.
export type BridgedFiatNumberType = FiatNumberType | (string & {})
