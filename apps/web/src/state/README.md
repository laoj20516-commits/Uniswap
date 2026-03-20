# Web state & migrations

Consolidated state docs: **[State & migrations (uniswap)](../../../../packages/uniswap/src/state/README.md)**.

We use `redux-persist` to persist Redux state. If you change the **structure or types** of persisted state, add a migration so existing users’ stored state remains compatible.

**When to add a migration:** When you add a required property or rename/remove any property in persisted state. Not needed when only adding optional properties. Keep `reducerTypeTest.ts` and reducer types in sync.

**How to add a migration (web):**

1. Bump the `version` in `apps/web/src/state/index.ts` (via `PERSIST_VERSION` in `state/migrations.ts`).
2. Add a new file in `state/migrations/` (e.g. `29.ts`) and implement the migration; the migration key in the manifest must match the new version.
3. Register the migration in `state/migrations.ts` in the `migrations` MigrationManifest.
4. In `migrations.test.ts`, bump the persisted `version` of the default mock state so tests expect the new version.

Alternatively, consider `atomWithStorage` (Jotai) for new persistence that doesn’t require manual migrations.

Example PR: [Uniswap/interface#7584](https://github.com/Uniswap/interface/pull/7584).
