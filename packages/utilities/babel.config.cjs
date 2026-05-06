'use strict'

/**
 * Babel config for **Jest `babel-jest`** when this package pulls RN-flavored `node_modules` sources
 * (Flow `import typeof` in `react-native/index.js`, or `@datadog/mobile-react-native` TSX) through
 * {@link ../../config/jest-presets/jest/jest-preset-shared.js} `transformIgnorePatterns` allowlist.
 *
 * Aligns with `packages/uniswap` / `config/babel/react-native-package-babel.cjs` (`module:@react-native/babel-preset`).
 * `ts-jest` still owns workspace `.ts` / `.tsx` under normal Jest entrypoints; this file mainly affects
 * transformed dependencies, not app TS sources.
 */
module.exports = {
  presets: [['@babel/preset-env', { targets: { node: 'current' } }]],
  overrides: [
    {
      test: /node_modules[/\\]react-native[/\\]/,
      presets: ['module:@react-native/babel-preset'],
    },
    {
      test: /node_modules[/\\]@datadog[/\\]mobile-react-native[/\\]/,
      presets: ['module:@react-native/babel-preset'],
    },
  ],
}
