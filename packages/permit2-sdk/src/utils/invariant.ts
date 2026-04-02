/**
 * Re-export tiny-invariant with an explicit callable type.
 * Fixes TS2349 in ESM/ts-jest when the package default export is resolved
 * as a module namespace (no call signatures).
 */
import inv from 'tiny-invariant'

type InvariantFn = (condition: unknown, message?: string | (() => string)) => asserts condition

const invariantCallable: (condition: unknown, message?: string) => void =
  typeof (inv as unknown as { default?: unknown }).default === 'function'
    ? ((inv as unknown as { default: (condition: unknown, message?: string) => void }).default)
    : (inv as unknown as (condition: unknown, message?: string) => void)

export const invariant: InvariantFn = (condition, message) => {
  const resolvedMessage = typeof message === 'function' ? message() : message
  invariantCallable(condition, resolvedMessage)
}
