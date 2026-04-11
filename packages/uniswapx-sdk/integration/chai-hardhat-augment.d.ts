/**
 * Hardhat registers `revertedWithCustomError` at runtime via `@nomicfoundation/hardhat-chai-matchers`.
 * Local shim so editors / `tsc` see the matcher when package types are not on the type root.
 *
 * Script-shaped declaration file (no import/export) merges with `Chai` from `@types/chai`.
 */
declare namespace Chai {
  interface Assertion {
    revertedWithCustomError(contract: unknown, name: string): Assertion;
  }
}
