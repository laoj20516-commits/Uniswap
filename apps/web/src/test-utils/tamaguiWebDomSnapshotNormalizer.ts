/**
 * Tamagui Web DOM snapshot normalization — 实现见 `config/jest-presets/jest/tamaguiWebDomSnapshotNormalizer.cjs`。
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- 共享 CJS
const impl = require('../../../../config/jest-presets/jest/tamaguiWebDomSnapshotNormalizer.cjs') as {
  normalizeReactUseIdInSnapshot: (html: string) => string
  normalizeRnwViewClassToken: (html: string) => string
  normalizeRnwTextInputClassToken: (html: string) => string
  normalizeRnwAtomicClassTokens: (html: string) => string
  normalizeTamaguiFontFingerprintClasses: (html: string) => string
  normalizeTamaguiVolatileThemeHashes: (html: string) => string
  normalizeSnapshotImageSrcValue: (src: string) => string
  normalizeSnapshotImageSrcAttributes: (html: string) => string
  normalizeTransparentBorderColors: (html: string) => string
  normalizeTamaguiWebDomSnapshotString: (html: string) => string
}

export const normalizeReactUseIdInSnapshot = impl.normalizeReactUseIdInSnapshot
export const normalizeRnwViewClassToken = impl.normalizeRnwViewClassToken
export const normalizeRnwTextInputClassToken = impl.normalizeRnwTextInputClassToken
export const normalizeRnwAtomicClassTokens = impl.normalizeRnwAtomicClassTokens
export const normalizeTamaguiFontFingerprintClasses = impl.normalizeTamaguiFontFingerprintClasses
export const normalizeTamaguiVolatileThemeHashes = impl.normalizeTamaguiVolatileThemeHashes
export const normalizeSnapshotImageSrcValue = impl.normalizeSnapshotImageSrcValue
export const normalizeSnapshotImageSrcAttributes = impl.normalizeSnapshotImageSrcAttributes
export const normalizeTransparentBorderColors = impl.normalizeTransparentBorderColors
export const normalizeTamaguiWebDomSnapshotString = impl.normalizeTamaguiWebDomSnapshotString
