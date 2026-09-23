import type { WalletMigrationFn } from 'wallet/src/state/walletMigrationTypes'
import { applyWalletMigration } from 'wallet/src/state/walletMigrationTypes'

/**
 * Full persisted app snapshot for migration test fixtures and assertions.
 * Nested slice shape varies by schema version — intentionally loose for test ergonomics.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WalletMigrationTestState = Record<string, any>

/**
 * Wraps a {@link MigrationManifest} for tests: accepts legacy schema fixtures,
 * returns the same wide snapshot shape for assertions.
 */
export function bindWalletMigrationRunner<T extends Record<number, WalletMigrationFn>>(
  migrations: T,
): { [K in keyof T]: (state: WalletMigrationTestState) => WalletMigrationTestState } {
  return Object.fromEntries(
    Object.entries(migrations).map(([version, migration]) => [
      version,
      (state: WalletMigrationTestState): WalletMigrationTestState =>
        applyWalletMigration(migration, state) as WalletMigrationTestState,
    ]),
  ) as { [K in keyof T]: (state: WalletMigrationTestState) => WalletMigrationTestState }
}
