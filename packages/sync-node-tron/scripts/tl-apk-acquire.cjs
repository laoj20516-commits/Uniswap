const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawnSync } = require('child_process')

const PACKAGE_ID = 'com.tronlink.global'
const REQUIRED_VERSION = '4.22.2'
const DEVELOPER = 'HELIX TECH COMPANY LIMITED'
const SOURCE = 'Google Play'
const GPG_FINGERPRINT = '7B910EA80207596075E6D7BA5D34F7A6550473BA'
const OUT_DIR = path.join(__dirname, '..', 'tronlink-apk')

function parseVersionName(dumpsysText) {
  const match = String(dumpsysText).match(/versionName=([^\s]+)/)
  return match ? match[1] : null
}

function parsePmPaths(pmText) {
  return String(pmText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('package:'))
    .map((line) => line.slice('package:'.length))
    .filter((devicePath) => devicePath.endsWith('.apk'))
}

function connectedDeviceSerials(devicesText) {
  return String(devicesText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('List of devices'))
    .filter((line) => /\sdevice$/.test(line))
    .map((line) => line.replace(/\sdevice$/, '').trim())
}

function apkFileName(devicePath) {
  const parts = String(devicePath).split(/[/\\]/)
  return parts[parts.length - 1]
}

function assessIdentity(versionName, devicePaths) {
  if (versionName !== REQUIRED_VERSION) {
    return { ok: false, reason: `versionName=${versionName || ''} is not ${REQUIRED_VERSION}` }
  }
  if (devicePaths.length === 0) {
    return { ok: false, reason: 'pm path returned no apk' }
  }
  const hasBase = devicePaths.some((devicePath) => apkFileName(devicePath) === 'base.apk')
  if (!hasBase) {
    return { ok: false, reason: 'pm path did not include base.apk' }
  }
  return { ok: true, files: devicePaths.map(apkFileName) }
}

function findAdb() {
  const candidates = [
    process.env.ADB,
    process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'platform-tools', 'adb.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  const where = spawnSync('where.exe', ['adb'], { encoding: 'utf8' })
  const first = String(where.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  return first && fs.existsSync(first) ? first : null
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error ? String(result.error.message || result.error) : '',
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256')
  hash.update(fs.readFileSync(filePath))
  return hash.digest('hex')
}

function findApksigner() {
  const roots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean)
  for (const root of roots) {
    const buildTools = path.join(root, 'build-tools')
    if (!fs.existsSync(buildTools)) continue
    const versions = fs.readdirSync(buildTools).sort().reverse()
    for (const version of versions) {
      const bat = path.join(buildTools, version, 'apksigner.bat')
      if (fs.existsSync(bat)) return bat
    }
  }
  const where = spawnSync('where.exe', ['apksigner'], { encoding: 'utf8' })
  const first = String(where.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  return first && fs.existsSync(first) ? first : null
}

function writeEvidence(pulled, versionRaw, devicesRaw, pmRaw) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const hashes = pulled.map((item) => `${sha256File(item.local)}  ${item.name}`)
  fs.writeFileSync(path.join(OUT_DIR, 'apk-version.txt'), versionRaw)
  fs.writeFileSync(
    path.join(OUT_DIR, 'apk-source.txt'),
    [
      `source=${SOURCE}`,
      `package=${PACKAGE_ID}`,
      `versionName=${REQUIRED_VERSION}`,
      `developer-target=${DEVELOPER}`,
      'developer-note=Play 页面上的开发者名称在安装前核对。dumpsys 不含该字段，本文件不把它写成从设备读出的字符串。',
      `gpg-release-fingerprint=${GPG_FINGERPRINT}`,
      'gpg-note=这是发布文件的 GPG 指纹，不是 Android APK 签名证书指纹。',
      'build-time=未确认。Play 页面日期、version_log 日期、version.json 日期都不是构建时间。',
      '',
      'adb devices:',
      devicesRaw.trimEnd(),
      '',
      'pm path:',
      pmRaw.trimEnd(),
      '',
    ].join('\n'),
  )
  fs.writeFileSync(path.join(OUT_DIR, 'sha256-report.txt'), `${hashes.join('\n')}\n`)

  const apksigner = findApksigner()
  const base = pulled.find((item) => item.name === 'base.apk')
  const splits = pulled.filter((item) => item.name !== 'base.apk')
  let signerOk = true
  if (!apksigner) {
    signerOk = false
    const missing = 'apksigner not found. Android signature verification was not run.\n'
    fs.writeFileSync(path.join(OUT_DIR, 'apksigner-base.txt'), missing)
    fs.writeFileSync(path.join(OUT_DIR, 'apksigner-splits.txt'), missing)
  } else {
    const baseOut = run(apksigner, ['verify', '--verbose', '--print-certs', base.local])
    fs.writeFileSync(
      path.join(OUT_DIR, 'apksigner-base.txt'),
      `$ ${apksigner} verify --verbose --print-certs ${base.local}\nexit=${baseOut.status}\n${baseOut.stdout}${baseOut.stderr}`,
    )
    if (baseOut.status !== 0) signerOk = false
    const splitChunks = splits.map((item) => {
      const out = run(apksigner, ['verify', '--verbose', '--print-certs', item.local])
      if (out.status !== 0) signerOk = false
      return `$ ${apksigner} verify --verbose --print-certs ${item.local}\nexit=${out.status}\n${out.stdout}${out.stderr}`
    })
    fs.writeFileSync(
      path.join(OUT_DIR, 'apksigner-splits.txt'),
      splitChunks.length > 0 ? `${splitChunks.join('\n')}\n` : 'pm path returned no split apk.\n',
    )
  }

  const lines = [
    '# TronLink Android APK acquisition',
    '',
    `- Package ID: \`${PACKAGE_ID}\``,
    `- versionName: \`${REQUIRED_VERSION}\``,
    `- Source: ${SOURCE}`,
    `- Files: ${pulled.map((item) => item.name).join(', ')}`,
    `- SHA-256: sha256-report.txt`,
    `- Android signer raw output: apksigner-base.txt, apksigner-splits.txt`,
    `- GPG release fingerprint (not the Android certificate): \`${GPG_FINGERPRINT}\``,
    `- Android signature verification: ${signerOk ? 'recorded' : 'incomplete'}`,
    '',
    'DEX, SO, and Android Keystore analysis are not part of this record.',
    '',
  ]
  fs.writeFileSync(path.join(OUT_DIR, 'acquisition-report.md'), lines.join('\n'))
  return signerOk
}

function main() {
  const adb = findAdb()
  if (!adb) {
    console.error('adb not found. No evidence files written. Connect an Android test device after installing TronLink from Google Play.')
    process.exit(2)
  }
  const devices = run(adb, ['devices'])
  const serials = connectedDeviceSerials(devices.stdout)
  if (serials.length !== 1) {
    console.error(`expected one device in state "device", found ${serials.length}. No evidence files written.`)
    console.error(devices.stdout.trimEnd())
    process.exit(2)
  }
  const dumpsys = run(adb, ['shell', 'dumpsys', 'package', PACKAGE_ID])
  const versionName = parseVersionName(dumpsys.stdout)
  const versionLine = run(adb, ['shell', `dumpsys package ${PACKAGE_ID} | grep versionName`])
  const pm = run(adb, ['shell', 'pm', 'path', PACKAGE_ID])
  const devicePaths = parsePmPaths(pm.stdout)
  const identity = assessIdentity(versionName, devicePaths)
  if (!identity.ok) {
    console.error(identity.reason)
    console.error('No files pulled.')
    process.exit(1)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const pulled = []
  for (const devicePath of devicePaths) {
    const name = apkFileName(devicePath)
    const local = path.join(OUT_DIR, name)
    const pull = run(adb, ['pull', devicePath, local])
    if (pull.status !== 0 || !fs.existsSync(local)) {
      console.error(`adb pull failed for ${devicePath}`)
      console.error(pull.stderr || pull.stdout)
      process.exit(1)
    }
    pulled.push({ name, local, devicePath })
  }
  const signerOk = writeEvidence(pulled, versionLine.stdout || dumpsys.stdout, devices.stdout, pm.stdout)
  console.log(`wrote ${pulled.length} apk file(s) to ${OUT_DIR}`)
  if (!signerOk) process.exit(1)
}

if (require.main === module) main()

module.exports = {
  PACKAGE_ID,
  REQUIRED_VERSION,
  DEVELOPER,
  SOURCE,
  GPG_FINGERPRINT,
  parseVersionName,
  parsePmPaths,
  connectedDeviceSerials,
  apkFileName,
  assessIdentity,
}
