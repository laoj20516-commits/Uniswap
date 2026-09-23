const fs = require('fs')
const path = require('path')

const patchRoot = process.argv[2]
if (!patchRoot) {
  console.error('Usage: node apply-tamagui-animation-patch.cjs <yarn-patch-folder>')
  process.exit(1)
}

const PATCH_TS = `  const preset = animations[type] || {}
  const merged = { ...preset, ...extraConf }
  const driver = preset.type
  if (
    (driver === 'spring' || driver === 'timing') &&
    merged.type &&
    merged.type !== driver &&
    merged.type !== 'spring' &&
    merged.type !== 'timing'
  ) {
    merged.type = driver
  }
  return merged`

const PATCH_JS = `  const preset = animations[type] || {};
  const merged = { ...preset, ...extraConf };
  const driver = preset.type;
  if (
    (driver === "spring" || driver === "timing") &&
    merged.type &&
    merged.type !== driver &&
    merged.type !== "spring" &&
    merged.type !== "timing"
  ) {
    merged.type = driver;
  }
  return merged;`

const PATCH_NATIVE = `  var preset = animations[type] || {};
  var merged = { ...preset, ...extraConf };
  var driver = preset.type;
  if (
    (driver === "spring" || driver === "timing") &&
    merged.type &&
    merged.type !== driver &&
    merged.type !== "spring" &&
    merged.type !== "timing"
  ) {
    merged.type = driver;
  }
  return merged;`

function patchFile(rel, replacers) {
  const file = path.join(patchRoot, rel)
  let source = fs.readFileSync(file, 'utf8')
  for (const [from, to] of replacers) {
    if (!source.includes(from)) {
      console.error('MISSING snippet in', rel)
      console.error(from.slice(0, 120))
      process.exit(1)
    }
    source = source.replace(from, to)
  }
  fs.writeFileSync(file, source)
  console.log('patched', rel)
}

patchFile('src/createAnimations.tsx', [
  [
    `  const found = animations[type]
  return {
    ...found,
    ...extraConf,
  }`,
    PATCH_TS,
  ],
])

const jsReturn = `  return {
    ...animations[type],
    ...extraConf
  };`

for (const rel of [
  'dist/cjs/createAnimations.cjs',
  'dist/cjs/createAnimations.js',
  'dist/esm/createAnimations.js',
  'dist/esm/createAnimations.mjs',
]) {
  patchFile(rel, [[jsReturn, PATCH_JS]])
}

patchFile('dist/cjs/createAnimations.native.js', [
  [
    `  var found = animations[type];
  return {
    ...found,
    ...extraConf
  };`,
    PATCH_NATIVE,
  ],
])

const esmNative = path.join(patchRoot, 'dist/esm/createAnimations.native.js')
if (fs.existsSync(esmNative)) {
  const content = fs.readFileSync(esmNative, 'utf8')
  if (content.includes('var found = animations[type]')) {
    patchFile('dist/esm/createAnimations.native.js', [
      [
        `  var found = animations[type];
  return {
    ...found,
    ...extraConf
  };`,
        PATCH_NATIVE,
      ],
    ])
  } else if (content.includes('...animations[type]')) {
    patchFile('dist/esm/createAnimations.native.js', [[jsReturn, PATCH_JS]])
  }
}
