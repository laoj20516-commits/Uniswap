# State & migrations (consolidated)

This doc describes Redux state and migrations across the monorepo. Shared state and shared migration helpers live here in `packages/uniswap/src/state`; each app has its own persist config and migration manifest.

## Overview

- **Shared state (this package)**  
  `uniswapReducer` and `uniswapPersistedStateList` in `uniswapReducer.ts` define the slices and persisted keys used by the **web** app (and re-exported for type consistency). Shared migration helpers (e.g. `unchecksumDismissedTokenWarningKeys` in `uniswapMigrations.ts`) can be used by apps when building their full state.

- **Web**  
  Redux is persisted with `redux-persist` (IndexedDB/localStorage). Version and migrate logic: `apps/web/src/state/index.ts` and `apps/web/src/state/migrations.ts`.  
  See **[Web state README](../../../../apps/web/src/state/README.md)** for when and how to add a migration on web.

- **Wallet (Mobile & Extension)**  
  Mobile and Extension each have their own persisted state version and migration manifest; they share most slices from `packages/wallet` but some slices are app-specific.  
  See **[Wallet state README](../../wallet/src/state/README.md)** for when and how to add a migration for Mobile/Extension.

## When to add a migration (general)

Add a migration whenever you:

- Add a **required** property to persisted state, or
- **Rename** or **remove** a property in persisted state.

You do **not** need a migration when you only **add optional** properties to an existing slice.

## This package: uniswap state

- **Reducer / persisted list:** `uniswapReducer.ts` — `uniswapReducers`, `uniswapReducer`, `uniswapPersistedStateList`, `UniswapState`.
- **Shared migration helpers:** `uniswapMigrations.ts` (e.g. `unchecksumDismissedTokenWarningKeys`). Tests: `uniswapMigrations.test.ts`.

Apps that compose this state are responsible for calling these helpers from their own migration pipeline if they persist the same slices.
