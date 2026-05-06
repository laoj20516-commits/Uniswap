'use strict'

/**
 * After shared `config/jest-presets/jest/setup.js` registers its `react-native-device-info` stub,
 * load the **real** package (still backed by `NativeModules.RNDeviceInfo` from
 * `jest-rn-device-info-native-modules.cjs`).
 */
jest.mock('react-native-device-info', () => jest.requireActual('react-native-device-info'))
