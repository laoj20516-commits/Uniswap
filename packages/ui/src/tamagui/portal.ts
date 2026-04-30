/**
 * Canonical `Portal` for cross-platform UI. Prefer this over `import { Portal } from 'tamagui'`.
 * The `tamagui` barrel’s `export *` chain can yield `undefined` for `Portal` in some webpack graphs
 * (same class of issue as `styled` — see `ui/src/tamagui/styled.ts`).
 */
export { Portal } from '@tamagui/portal'
