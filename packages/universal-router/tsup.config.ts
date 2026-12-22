import { defineConfig } from 'tsup'

// TSUP bundles *helper utilities* so that downstream packages can import e.g.
//   import { deployUniversalRouter } from "@laotl5342/universal-router/helpers"
// without dragging in the full test‑suite or Solidity artefacts.
//
// 👉  Windows ext‑glob caveat: patterns like `!(*.test)` aren’t expanded on Windows.
//     Therefore we switch to an allow‑list + explicit deny‑list so the config behaves
//     identically on all platforms.

export default defineConfig({
  //--------------------------
  // 1️⃣  ENTRY FILES
  //--------------------------
  tsconfig: 'tsconfig.build.json',
  entry: [
    'src/constants.ts',
    'src/helpers.ts',
    'src/parseEvents.ts',
    'src/planner.ts',
    'src/expect.ts',
    'src/deploy-addresses.ts',
    'src/contractEncoding.ts',
    'src/commandParser.ts',
  ],

  //--------------------------
  // 2️⃣  OUTPUT FORMAT
  //--------------------------
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  splitting: false,
  sourcemap: false,
  clean: true,
  outDir: 'dist',

  //--------------------------
  // 3️⃣  EXTERNALS
  //--------------------------
  external: [
    'hardhat',
    '@nomicfoundation/hardhat-chai-matchers',
    '@nomicfoundation/hardhat-foundry',
    '@nomiclabs/hardhat-ethers',
    '@typechain/ethers-v5',
    '@types/chai',
    '@types/mocha',
    'bignumber.js',
    'chai',
    // Keep ethers / UR-sdk / ethers-lib-utils as real imports. Nest-bundling
    // @uniswap/universal-router-sdk while externalizing ethers produces
    // esbuild `__require("ethers")`, which throws in browser ESM consumers
    // (e.g. Extension onboarding via webpack).
    'ethers',
    'ethers/lib/utils',
    '@uniswap/universal-router-sdk',
    '@laotl5342/ethers-lib-utils',
    'hardhat-preprocessor',
    'hardhat-typechain',
    'mocha-chai-jest-snapshot',
    'prettier',
    'prettier-plugin-solidity',
    'ts-generator',
    'ts-node',
    'typechain',
    '@laotl5342/snapshot-gas-cost',
  ],

  //--------------------------
  // 4️⃣  BUNDLE THESE LOCAL LIBS
  //--------------------------
  noExternal: [
    '@laotl5342/permit2',
    '@laotl5342/permit2-sdk',
    '@laotl5342/v2-core',
    '@laotl5342/v3-core',
    '@laotl5342/v3-periphery',
    '@laotl5342/router-sdk',
    '@laotl5342/sdk-core',
    '@laotl5342/v2-sdk',
    '@laotl5342/v3-sdk',
    '@openzeppelin/contracts',
    '@uniswap/v4-core',
    '@uniswap/v4-periphery',
    'solmate',
  ],

  //--------------------------
  // 5️⃣  LOADERS
  //--------------------------
  loader: {
    '.json': 'json',
  },
})
