import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  parseVersionName,
  parsePmPaths,
  connectedDeviceSerials,
  assessIdentity,
  GPG_FINGERPRINT,
} = require('../scripts/tl-apk-acquire.cjs')

const dumpsys = [
  '    versionCode=4222 minSdk=24 targetSdk=35',
  '    versionName=4.22.2',
  '    signatures=PackageSignatures{...}',
].join('\n')

const pm = [
  'package:/data/app/~~abc/com.tronlink.global-xyz/base.apk',
  'package:/data/app/~~abc/com.tronlink.global-xyz/split_config.arm64_v8a.apk',
  'package:/data/app/~~abc/com.tronlink.global-xyz/split_config.xxhdpi.apk',
  '',
].join('\n')

test('parseVersionName reads the installed versionName', () => {
  assert.equal(parseVersionName(dumpsys), '4.22.2')
  assert.equal(parseVersionName('no version here'), null)
})

test('parsePmPaths keeps every returned apk and drops the package prefix', () => {
  assert.deepEqual(parsePmPaths(pm), [
    '/data/app/~~abc/com.tronlink.global-xyz/base.apk',
    '/data/app/~~abc/com.tronlink.global-xyz/split_config.arm64_v8a.apk',
    '/data/app/~~abc/com.tronlink.global-xyz/split_config.xxhdpi.apk',
  ])
})

test('assessIdentity accepts 4.22.2 only when base.apk is in the full set', () => {
  const paths = parsePmPaths(pm)
  assert.equal(assessIdentity('4.22.2', paths).ok, true)
  assert.equal(assessIdentity('4.22.1', paths).ok, false)
  assert.equal(assessIdentity('4.22.2', paths.filter((item) => !item.endsWith('/base.apk'))).ok, false)
  assert.equal(assessIdentity('4.22.2', []).ok, false)
})

test('connectedDeviceSerials counts only rows in state device', () => {
  const text = ['List of devices attached', 'R3CW123\tdevice', 'emulator-5554\tunauthorized', ''].join('\n')
  assert.deepEqual(connectedDeviceSerials(text), ['R3CW123'])
})

test('GPG fingerprint stays a release signature, not an Android certificate field', () => {
  assert.equal(GPG_FINGERPRINT, '7B910EA80207596075E6D7BA5D34F7A6550473BA')
  assert.equal(Object.hasOwn(require('../scripts/tl-apk-acquire.cjs'), 'ANDROID_CERT_SHA256'), false)
})
