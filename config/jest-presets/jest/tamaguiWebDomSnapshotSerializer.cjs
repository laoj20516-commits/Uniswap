/**
 * Jest snapshot serializer: normalize Tamagui Web + RN Web DOM for stable `.snap` diffs.
 * Registered after `touchableAreaSnapshotSerializer` so this plugin is tried first (Jest reverses order).
 */
'use strict'

const format = require('pretty-format').format
const plugins = require('pretty-format').plugins
const { normalizeTamaguiWebDomSnapshotString } = require('./tamaguiWebDomSnapshotNormalizer.cjs')

function toSnapshotString(val) {
  if (typeof val === 'string') {
    return val
  }
  return format(val, {
    plugins: [plugins.DOMElement],
    printFunctionName: false,
  })
}

/** Tamagui / RN Web markers commonly present in apps/web interface snapshots. */
const TAMAGUI_WEB_SNAPSHOT_RE =
  /css-view-g5y9jx|css-textinput-[a-z0-9]+|\br-[a-zA-Z][a-zA-Z0-9]*-[a-z0-9]+\b|is_Button|is_Input|is_Anchor|is_Paragraph|is_TouchableArea|is_Dialog(?:Overlay|Content|Title)?|_display-flex|font_button|t_group_item|_fontSize-f-size-[a-z]+\d|_lineHeight-f-lineHeigh\d|_fontWeight-f-weight-[a-z]{2}\d|_outlineColor-0focus-visible-outlineColo|t-space-spa\d|t-space-non\d|t-radius-ro\d|t-size-spac\d|space-evenl\d|\b_color-[a-z][a-zA-Z0-9]*\d{5,}\b|Hov\d{4,}|Hove\d{4,}/

/** @type {import('pretty-format/build/types').NewPlugin} */
const tamaguiWebDomSnapshotSerializer = {
  test(val) {
    const s = toSnapshotString(val)
    if (typeof s !== 'string' || !s.includes('<')) {
      return false
    }
    return TAMAGUI_WEB_SNAPSHOT_RE.test(s)
  },
  serialize(val, _config, _indentation, _depth, _refs, _printer) {
    return normalizeTamaguiWebDomSnapshotString(toSnapshotString(val))
  },
}

module.exports = {
  tamaguiWebDomSnapshotSerializer,
}
