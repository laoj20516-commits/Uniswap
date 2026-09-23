Conventions for agents and automation: [`.cursor/rules/`](.cursor/rules/).

**Typing / cast baseline:** shared frontend packages and apps follow [Uniswap/interface](https://github.com/Uniswap/interface) **`main`** where paths align; see [typescript-no-as-unknown.mdc](.cursor/rules/typescript-no-as-unknown.mdc).

Topic-specific rules (load when relevant):

- Embedded wallet passkey management, recovery phrase, WebAuthn StrictMode, landing modals, Playwright local-stub E2E: [embedded-wallet-webauthn-e2e.mdc](.cursor/rules/embedded-wallet-webauthn-e2e.mdc)
- Testing (Jest, RTL, backend, Playwright notes): [writing-tests.mdc](.cursor/rules/writing-tests.mdc)
- Production UI / Tamagui / overlay z-index: [production-stability-tamagui.mdc](.cursor/rules/production-stability-tamagui.mdc)
- Modal / sheet scroll lock vs Chrome aria-hidden (ui RemoveScroll, not blur guards): [remove-scroll-aria-hidden.mdc](.cursor/rules/remove-scroll-aria-hidden.mdc)
- GraphQL parents vs upstream generated Maybe (no `as unknown` null smuggling): [graphql-upstream-types.mdc](.cursor/rules/graphql-upstream-types.mdc)
- TypeScript globally — upstream-aligned types; no casual `as unknown` / `as unknown as T`: [typescript-no-as-unknown.mdc](.cursor/rules/typescript-no-as-unknown.mdc)
- Permit2 three pins (`packages/permit2`, UR `lib/permit2`, `permit2-sdk/permit2`) + UR sync tracks: [permit2-three-pins.mdc](.cursor/rules/permit2-three-pins.mdc)
