/**
 * Tamagui Web + RN Web DOM snapshot normalization (Jest / pretty-format).
 * Keep logic framework-agnostic so serializers and unit tests can share it.
 */
'use strict'

const { normalizeTouchableAreaSnapshotString } = require('./touchableAreaSnapshotSerializer.cjs')

/**
 * React 18+ `useId()` / internal ids like `title-:r3t:`, `:r1:`.
 */
const REACT_USE_ID_ATTR_RE =
  /\b(id|htmlFor|for|aria-labelledby|aria-describedby|aria-controls|aria-owns|aria-activedescendant|aria-flowto|aria-details|aria-errormessage)=(["'])([^"']*)\2/gi

function normalizeReactUseIdInSnapshot(html) {
  return html.replace(REACT_USE_ID_ATTR_RE, (full, attr, quote, val) => {
    if (/:[rR][a-zA-Z0-9_-]+:/.test(String(val))) {
      return `${attr}=${quote}[react-use-id]${quote}`
    }
    return full
  })
}

/**
 * react-native-web `View` host class (stable token for snapshots).
 */
function normalizeRnwViewClassToken(html) {
  return html.replace(/\bcss-view-g5y9jx\b/g, '[rnw-view]')
}

/**
 * react-native-web `TextInput` host class (hash may change across RNW versions).
 */
function normalizeRnwTextInputClassToken(html) {
  return html.replace(/\bcss-textinput-[a-z0-9]+\b/gi, '[rnw-textinput]')
}

/**
 * react-native-web atomic style classes (`r-placeholderTextColor-*`, etc.).
 */
function normalizeRnwAtomicClassTokens(html) {
  return html.replace(/\br-[a-zA-Z][a-zA-Z0-9]*-[a-z0-9]+\b/g, '[rnw-atomic]')
}

/**
 * Tamagui `createFont` → className 指纹（见 `packages/ui/src/theme/fonts.ts` 的 body/heading/button 等）。
 * 快照里形如 `_fontSize-f-size-medi3736`、`_lineHeight-f-lineHeigh507465454`（`lineHeigh` 为编译器截断）、
 * `_fontWeight-f-weight-me3083741`；不碰 `_fontFamily-f-family` 等无哈希尾缀的稳定 token。
 */
const TAMAGUI_FONT_FINGERPRINT = {
  /** `_fontSize-f-size-{abbr}{digits}` — abbr 来自 micro/medium/small/large 等压缩前缀 */
  fontSize: /_fontSize-f-size-[a-z]+\d+/g,
  /** `_lineHeight-f-lineHeigh{digits}` — 中间段固定为截断的 lineHeigh */
  lineHeight: /_lineHeight-f-lineHeigh\d+/g,
  /** `_fontWeight-f-weight-{2 letters}{3+ digits}` — 如 bo3548 / me3083741 */
  fontWeight: /_fontWeight-f-weight-[a-z]{2}\d{3,}/g,
}

function normalizeTamaguiFontFingerprintClasses(html) {
  let s = html
  s = s.replace(TAMAGUI_FONT_FINGERPRINT.fontSize, '_fontSize-f-size-[tamagui-f-token]')
  s = s.replace(TAMAGUI_FONT_FINGERPRINT.lineHeight, '_lineHeight-f-lineHeigh[tamagui-f-token]')
  s = s.replace(TAMAGUI_FONT_FINGERPRINT.fontWeight, '_fontWeight-f-weight-[tamagui-f-token]')
  return s
}

/**
 * Tamagui 主题 / token 在 className 里的易变数字尾（来自 apps/web `*.snap` 对比，如
 * `PoolDetailsStatsButtons.test.tsx.snap` 的 `_outlineColor-0focus-visible-outlineColo114`、
 * `SwapLineItem` / `PoolDetailsHeader` 的 `_pt-t-space-spa94665593`、`-t-radius-ro840690002`、
 * `ProviderConnectionError` 的 `_color-statusCriti98254`、各处的 `surface2Hov3121676` / `accent1Hove112785`）。
 * 规则尽量「固定前缀 + 数字尾」，避免误伤 `_color-neutral1`、`_borderTopColor-0hover-surface3` 等稳定段。
 */
function normalizeTamaguiVolatileThemeHashes(html) {
  let s = html
  // RN Web TextInput outline：编译器截断为 outlineColo + 数字（StatsButtons 快照）
  s = s.replace(/_outlineColor-0focus-visible-outlineColo\d+/g, '_outlineColor-0focus-visible-[tamagui-token-hash]')
  // tokens 引用：space / radius / size（SwapLineItem、PoolDetailsHeader、TokenDetailsPoolsTable）
  s = s.replace(/-t-radius-ro\d+/g, '-t-radius-ro[tamagui-token-hash]')
  s = s.replace(/-t-space-spa\d+/g, '-t-space-spa[tamagui-token-hash]')
  s = s.replace(/-t-space-non\d+/g, '-t-space-non[tamagui-token-hash]')
  s = s.replace(/-t-size-spac\d+/g, '-t-size-spac[tamagui-token-hash]')
  // justifyContent 压缩 + 哈希（`space-evenl121`）
  s = s.replace(/space-evenl\d+/g, 'space-evenl[tamagui-token-hash]')
  // group hover 主题色上的 Hov/Hove + 长数字（PoolDetailsHeader、Dialog、Send 等）
  s = s.replace(/(Hov|Hove)(\d{4,})\b/g, '$1[tamagui-token-hash]')
  // 语义色名 + 长数字尾，如 statusCriti98254（非 neutral1 / surface1 等短尾）
  s = s.replace(/\b_color-([a-z][a-zA-Z0-9]*\d{5,})\b/g, '_color-[tamagui-token-hash]')
  return s
}

/**
 * Production serves token logos from `/web/{host}/…` static mirrors (see `webMirrorPath.ts`).
 * Snapshots should use that canonical path so HTTPS CDN URLs and mirror paths compare equal.
 */
function normalizeSnapshotImageSrcValue(src) {
  if (typeof src !== 'string' || !src) {
    return src
  }
  const withoutQuery = src.split('?')[0].split('#')[0]
  const coingeckoAssets = withoutQuery.match(/^https?:\/\/assets\.coingecko\.com\/(.+)$/i)
  if (coingeckoAssets) {
    return `/web/assets.coingecko.com/${coingeckoAssets[1]}`
  }
  const coingeckoCoinImages = withoutQuery.match(/^https?:\/\/coin-images\.coingecko\.com\/(.+)$/i)
  if (coingeckoCoinImages) {
    return `/web/coin-images.coingecko.com/${coingeckoCoinImages[1]}`
  }
  const githubRaw = withoutQuery.match(/^https?:\/\/raw\.githubusercontent\.com\/(.+)$/i)
  if (githubRaw) {
    return `/web/raw.githubusercontent.com/${githubRaw[1]}`
  }
  return withoutQuery
}

/**
 * Radix/Tamagui Dialog injects visually hidden DialogTitle nodes for a11y; strip from snapshots.
 */
function normalizeDialogTitleAccessibilityNodes(html) {
  return html.replace(
    /<span[^>]*class="[^"]*font_unset[^"]*"[^>]*>\s*<h2[^>]*class="[^"]*is_DialogTitle[^"]*"[^>]*\/>\s*<\/span>\s*/gi,
    '',
  )
}

function normalizeSnapshotImageSrcAttributes(html) {
  return html.replace(/\bsrc=(["'])([^"']+)\1/gi, (full, quote, src) => {
    const normalized = normalizeSnapshotImageSrcValue(src)
    if (normalized === src) {
      return full
    }
    return `src=${quote}${normalized}${quote}`
  })
}

/**
 * Collapse transparent border color spellings Tamagui/RN Web may alternate between.
 */
function normalizeTransparentBorderColors(html) {
  return html.replace(
    /border-(top|right|bottom|left)-color:\s*rgba\(0,\s*0,\s*0,\s*0\.?0*\)/gi,
    (_, side) => `border-${side}-color: transparent`,
  )
}

/**
 * Full pipeline for Tamagui-oriented DOM snapshot strings.
 * @param {string} html
 * @returns {string}
 */
function normalizeTamaguiWebDomSnapshotString(html) {
  if (typeof html !== 'string' || !html.includes('<')) {
    return html
  }
  let s = html
  s = normalizeReactUseIdInSnapshot(s)
  s = normalizeRnwViewClassToken(s)
  s = normalizeRnwTextInputClassToken(s)
  s = normalizeRnwAtomicClassTokens(s)
  s = normalizeTamaguiFontFingerprintClasses(s)
  s = normalizeTamaguiVolatileThemeHashes(s)
  s = normalizeSnapshotImageSrcAttributes(s)
  s = normalizeDialogTitleAccessibilityNodes(s)
  s = normalizeTransparentBorderColors(s)
  s = normalizeTouchableAreaSnapshotString(s)
  return s
}

module.exports = {
  normalizeReactUseIdInSnapshot,
  normalizeRnwViewClassToken,
  normalizeRnwTextInputClassToken,
  normalizeRnwAtomicClassTokens,
  normalizeTamaguiFontFingerprintClasses,
  normalizeTamaguiVolatileThemeHashes,
  normalizeSnapshotImageSrcValue,
  normalizeSnapshotImageSrcAttributes,
  normalizeDialogTitleAccessibilityNodes,
  normalizeTransparentBorderColors,
  normalizeTamaguiWebDomSnapshotString,
}
