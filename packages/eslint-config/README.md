# ESLint

## Custom Rules

### Prelude

In most cases, a [core](https://eslint.org/docs/latest/rules/) or community rule will suffice for your use case, as these rules tend to be robust and performant; use a custom rule when these rules cover too little for your specific use case (ie not robust/applicable) or too much (ie not performant).

**Do not** add `eslint-plugin-rulesdir` or per-app `eslint_rules/` folders; implement rules in `packages/eslint-config/plugins/`, register them in the repo root [`eslint-local-rules.js`](../../eslint-local-rules.js), and enable them as `local-rules/<rule-name>`.

Shared packages (`packages/ui`, `packages/utilities`, `packages/uniswap`, …) should extend `@uniswap/eslint-config/native` plus `@uniswap/eslint-config/webPlatform` and enable `local-rules/i18n` where appropriate. **`packages/wallet`** uses the same extends, but must also set `@typescript-eslint/no-restricted-imports` to `restrictedImports.native` in an override (see [`.eslintrc.cjs`](../../packages/wallet/.eslintrc.cjs)): [`webPlatform.js`](./webPlatform.js) matches paths **relative to `packages/eslint-config`**, so wallet sources are `../wallet/...`, not `packages/wallet/...`; globs like `**/packages/wallet/**` never match. ESLint also **forbids** `..` in `excludedFiles` patterns, so the wallet tree cannot be excluded from the shared preset alone— the package-level rule override is the supported fix.

### Steps

1. Ensure there is no available rule that sufficiently covers your use case
2. Create two files in `plugins/`: `<your-lint-name>.js` and `<your-lint-name>.test.js`
   - align naming with [ESLint core naming conventions](https://eslint.org/docs/latest/contribute/core-rules#rule-naming-conventions)
3. Create your lint rule using steps 2-4 in the [ESLint custom rule tutorial](https://eslint.org/docs/latest/extend/custom-rule-tutorial#step-2-stub-out-the-rule-file)
   - it's much easier to find the node names (eg, JSXText, JSXExpressionContainer) for the visitor methods using [this explorer](https://astexplorer.net/)
4. [Add tests](https://eslint.org/docs/latest/extend/custom-rule-tutorial#step-6-write-the-test)
5. Import new rule to [`universe/eslint-local-rules`](../../eslint-local-rules.js)
6. Add your shiny new rule to [`native.js`](./native.js), [`base.js`](./base.js), and - if it's a web React lint rule - [`interface.js`](./interface.js)
7. **Test, test, test**; cover all your bases
   - remember that this rule will checked against nearly every single LOC in the codebase
8. Profile with `TIMING=1 yarn g:lint` and ensure your rule is **performant**
   - rules should generally not exceed 25 ms (~1%) for each package

### Tips and resources

- For configurable lists (eg greenlisted elements), lean towards passing a variable as a rule config rather than using a const, so as to avoid having to update the rule itself as the codebase evolves
- Avoid traversing children in a custom rule to avoid performance issues. Ideally, you target the nodes directly
- As with any lint rule, make sure the tradeoff in DevX (eg slower lint times, more styling considerations) is worth the benefits
- Utilize the [ESLint docs](https://eslint.org/docs/latest/extend/custom-rules)

## `craco test` must not use Jest file `--config` / `-c`

ESLint does not parse `package.json` `scripts` strings, so this is enforced by a small Node check:

- Script: [`scripts/verify-craco-test-no-jest-config.cjs`](./scripts/verify-craco-test-no-jest-config.cjs)
- Default package roots: [`scripts/verify-craco-test-no-jest-config.manifest.json`](./scripts/verify-craco-test-no-jest-config.manifest.json) (`apps/web`, `apps/extension`, `apps/mobile` — only workspaces that actually use `craco test` today will match; others are no-ops).
- Run all manifest roots: `yarn workspace @uniswap/eslint-config verify:craco-test`
- Run one app only: `node packages/eslint-config/scripts/verify-craco-test-no-jest-config.cjs --packageRoot apps/web`
- Override list: env `CRACO_TEST_VERIFY_ROOTS=apps/web,apps/extension`
- `apps/web` and `apps/extension` `yarn lint` each run `--packageRoot <that app>` before ESLint.

Rule of thumb: **`craco test` only** timeout / watch / pattern / `forceExit` / etc.; **any alternate `jest.config*.cjs`** → **`jest --config=…`** in a separate process (see `apps/web/jest.config.cjs` header).
