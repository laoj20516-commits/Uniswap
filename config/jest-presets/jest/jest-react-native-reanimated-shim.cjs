/* eslint-env node */
/**
 * Jest stub for `react-native-reanimated`. Wired only via `moduleNameMapper` (jest-preset + apps/web craco/jest.config).
 * Covers nested installs (e.g. `packages/ui/node_modules/react-native-reanimated`). Do not pair with
 * `jest.mock('react-native-reanimated', () => require(thisShim))` — that recurses with the mapper.
 */
'use strict'

const ReactNative = require('react-native')

// `@gorhom/bottom-sheet` does `require('react-native-reanimated').default.addWhitelistedUIProps(...)`.
// Those APIs must live on `default`, not only as named exports.
//
// `import Animated from 'react-native-reanimated'` expects `Animated.ScrollView`, `Animated.View`, etc.
// Without these, composite components (e.g. `ActionSheetDropdown` → `Animated.ScrollView`) render as `undefined`.
const defaultExport = {
  call: () => {},
  createAnimatedComponent: (Component) => Component,
  addWhitelistedUIProps: jest.fn(),
  addWhitelistedNativeProps: jest.fn(),
  View: ReactNative.View,
  ScrollView: ReactNative.ScrollView,
  Text: ReactNative.Text,
  Image: ReactNative.Image,
  FlatList: ReactNative.FlatList,
  ImageBackground: ReactNative.ImageBackground,
  TextInput: ReactNative.TextInput,
}

const Reanimated = {
  __esModule: true,
  default: defaultExport,
  /** Real package exposes this for Jest; extension `jest-setup.js` calls it — no-op under the shim. */
  setUpTests: jest.fn(),
  createAnimatedComponent: (Component) => Component,
  useSharedValue: (initial) => ({ value: initial }),
  useAnimatedStyle: (updater) => updater(),
  useDerivedValue: (updater) => ({ value: updater() }),
  useAnimatedProps: (updater) => updater(),
  useAnimatedReaction: jest.fn(),
  useAnimatedScrollHandler: jest.fn(),
  useEvent: () => () => {},
  withTiming: (value) => value,
  withSpring: (value) => value,
  withDelay: (_delay, value) => value,
  withRepeat: (value) => value,
  withSequence: (...values) => values[values.length - 1],
  cancelAnimation: jest.fn(),
  runOnJS: (fn) => fn,
  runOnUI: (fn) => fn,
  addWhitelistedUIProps: jest.fn(),
  addWhitelistedNativeProps: jest.fn(),
  interpolate: jest.fn((value) => value),
  interpolateColor: jest.fn(() => '#000000'),
  Easing: {
    linear: jest.fn((v) => v),
    ease: jest.fn((v) => v),
    in: jest.fn((v) => v),
    out: jest.fn((v) => v),
    inOut: jest.fn((v) => v),
    bezier: jest.fn(() => jest.fn((v) => v)),
  },
  /** Used by `apps/web/src/index.tsx` / mobile App — harmless no-op in Jest. */
  configureReanimatedLogger: jest.fn(),
}

module.exports = Reanimated
