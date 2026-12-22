/**
 * Re-export tiny-invariant with an explicit callable type.
 * Fixes TS2349 in ESM/ts-jest when the package default export is resolved
 * as a module namespace (no call signatures).
 * Explicit type annotation required for assertion function (TS2775).
 */
import inv from 'tiny-invariant'

type InvariantFn = (condition: unknown, message?: string | (() => string)) => asserts condition

export const invariant: InvariantFn = (condition, message) => {
  const resolvedMessage = typeof message === 'function' ? message() : message
  inv(condition, resolvedMessage)
}
