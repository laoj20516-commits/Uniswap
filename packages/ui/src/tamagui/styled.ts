import 'ui/src/tamagui.config'

/**
 * Canonical re-export of Tamagui `styled()` for app and shared packages (web + RN).
 *
 * Import `styled` from here — not from the `tamagui` barrel. Webpack can end up with a non-callable
 * `styled` on `tamagui` (star re-exports / interop), while `@tamagui/web` always exposes the real function
 * (`dist/cjs` on Metro, and `dist/esm` where `apps/web` craco pins `@tamagui/web$`).
 *
 * Direct `import { styled } from '@tamagui/web'` stays forbidden elsewhere (see `restrictedImports.js`);
 * this file is the single allowed escape hatch.
 */
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- canonical styled source; see file comment
export { styled } from '@tamagui/web'
