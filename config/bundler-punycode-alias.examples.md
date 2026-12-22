# Userland `punycode` alias (Vite / Rspack / Webpack)

Avoids Node’s deprecated built-in `punycode` (DEP0040) and matches the `idna-uts46-hx` Yarn patch + Webpack aliases in `apps/web` / `apps/extension` / Storybook.

See `package.json` → `resolutionsComments` → `idna-uts46-hx@npm:^2.3.1`.

## Vite (`vite.config.mts` or ESM `vite.config.ts`)

```ts
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export default {
  resolve: {
    alias: {
      punycode: require.resolve('punycode/punycode.js'),
    },
  },
}
```

`path` is only needed if you use it elsewhere in this config; you may omit the import.

## Rspack / Webpack (`resolve` fragment)

Merge into your existing config:

```js
resolve: {
  alias: {
    punycode: require.resolve('punycode/punycode.js'),
  },
},
```

In `.cjs` configs, `require` is already available. For ESM Rspack config, use the same `createRequire(import.meta.url)` pattern as Vite.
