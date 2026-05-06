'use strict'

/**
 * Installs a plain-JS `NativeModules.RNDeviceInfo` bridge (no `jest.fn`) so the **real**
 * `react-native-device-info` package (`nativeInterface` → native getters) can load in Jest.
 *
 * Must run in `setupFiles` before any import of `react-native-device-info`. Shape mirrors
 * `node_modules/react-native-device-info/jest.setup.ts`, without Jest mock functions.
 */

function asyncRes(value) {
  return function asyncGetter() {
    return Promise.resolve(value)
  }
}

function syncRes(value) {
  return function syncGetter() {
    return value
  }
}

const RNDeviceInfo = {}

const stringKeys = [
  'deviceId',
  'model',
  'brand',
  'systemName',
  'systemVersion',
  'bundleId',
  'appName',
  'buildNumber',
  'appVersion',
  'deviceType',
]
for (const key of stringKeys) {
  RNDeviceInfo[key] = 'unknown-test'
}

const booleanKeys = ['isTablet']
for (const key of booleanKeys) {
  RNDeviceInfo[key] = true
}

RNDeviceInfo.syncUniqueId = asyncRes('unknown-test')
RNDeviceInfo.getDeviceToken = syncRes('unknown-test')

const stringFnNames = [
  'getUniqueId',
  'getInstanceId',
  'getSerialNumber',
  'getAndroidId',
  'getIpAddress',
  'getMacAddress',
  'getSystemManufacturer',
  'getBuildId',
  'getInstallerPackageName',
  'getDeviceName',
  'getUserAgent',
  'getBootloader',
  'getDevice',
  'getDisplay',
  'getFingerprint',
  'getHardware',
  'getHost',
  'getProduct',
  'getTags',
  'getType',
  'getBaseOs',
  'getSecurityPatch',
  'getCodename',
  'getIncremental',
  'getPhoneNumber',
  'getCarrier',
  'getInstallReferrer',
]
for (const name of stringFnNames) {
  RNDeviceInfo[name] = asyncRes('unknown')
  RNDeviceInfo[`${name}Sync`] = syncRes('unknown')
}

const booleanFnNames = [
  'isCameraPresent',
  'isEmulator',
  'isPinOrFingerprintSet',
  'isBatteryCharging',
  'isAirplaneMode',
  'hasSystemFeature',
  'isLocationEnabled',
  'isHeadphonesConnected',
]
for (const name of booleanFnNames) {
  RNDeviceInfo[name] = asyncRes(false)
  RNDeviceInfo[`${name}Sync`] = syncRes(false)
}

const numberFnNames = [
  'getUsedMemory',
  'getFontScale',
  'getApiLevel',
  'getPreviewSdkInt',
  'getFirstInstallTime',
  'getLastUpdateTime',
  'getTotalMemory',
  'getMaxMemory',
  'getTotalDiskCapacity',
  'getTotalDiskCapacityOld',
  'getFreeDiskStorage',
  'getFreeDiskStorageOld',
  'getBatteryLevel',
]
for (const name of numberFnNames) {
  RNDeviceInfo[name] = asyncRes(-1)
  RNDeviceInfo[`${name}Sync`] = syncRes(-1)
}

const objectFnNames = ['getPowerState', 'getAvailableLocationProviders']
for (const name of objectFnNames) {
  RNDeviceInfo[name] = asyncRes({})
  RNDeviceInfo[`${name}Sync`] = syncRes({})
}

const arrayFnNames = [
  'getSupportedAbis',
  'getSupported32BitAbis',
  'getSupported64BitAbis',
  'getSystemAvailableFeatures',
]
for (const name of arrayFnNames) {
  RNDeviceInfo[name] = asyncRes([])
  RNDeviceInfo[`${name}Sync`] = syncRes([])
}

// `react-native-device-info` builds `new NativeEventEmitter(NativeModules.RNDeviceInfo)` at import time;
// RN expects these methods on the native module (see `NativeEventEmitter.js`).
RNDeviceInfo.addListener = function addListener(_eventType) {}
RNDeviceInfo.removeListeners = function removeListeners(_count) {}

const { NativeModules } = require('react-native')
NativeModules.RNDeviceInfo = RNDeviceInfo
