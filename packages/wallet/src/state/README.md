# Wallet state & migrations (Mobile & Extension)

Consolidated state docs: **[State & migrations (uniswap)](../../uniswap/src/state/README.md)**.

We use `redux-persist` for Mobile and Extension. When the persisted state schema changes, add a migration so rehydration doesn’t fall back to an old schema and cause `undefined` errors. Mobile and Extension share most slices but some are app-specific—confirm whether both apps need a migration or only one.

**When to add a migration:** When you add a required property or rename/remove any property in persisted state. Not needed when only adding optional properties. Update `schema.ts` (and any schema exports from `getSchema`) for the affected app(s).

**How to add a migration (wallet):**

1. Bump **MOBILE_STATE_VERSION** and/or **EXTENSION_STATE_VERSION** in `apps/mobile/src/app/migrations.ts` and `apps/extension/src/store/migrations.ts`.
2. Add the migration function in the corresponding `migrations.ts`; the migration key must match the new version.
3. Add tests in `migrations.test.ts` (separate test flows for each app if needed).
4. Add a new schema in the app’s `schema.ts` (Mobile: `apps/mobile/src/app/schema.ts`, Extension: `apps/extension/src/store/schema.ts`) and export it from `getSchema`.
