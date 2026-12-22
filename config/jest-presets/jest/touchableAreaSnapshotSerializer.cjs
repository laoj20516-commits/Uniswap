/**
 * MOB-2826: 稳定含 Tamagui `TouchableArea`（`is_TouchableArea`）的 DOM 快照 — 去掉 moti 注入的 `transform` / `will-change`。
 * CommonJS：供 web、extension 等任意 Jest 工程 `require`，避免各 app 重复实现。
 *
 * 类型见 `pretty-format` 包 `build/types.d.ts` 中的 `NewPlugin`（与 Jest `SnapshotSerializerPlugin` 一致）。
 */
'use strict'

const format = require('pretty-format').format
const plugins = require('pretty-format').plugins

const TOUCHABLE_AREA_CLASS = /is_TouchableArea/

function normalizeTouchableAreaStyleValue(style) {
  return style
    .replace(/\btransform:\s*[^;"]+;?\s*/gi, '')
    .replace(/\bwill-change:\s*[^;"]+;?\s*/gi, '')
    .replace(/\s*;\s*;/g, ';')
    .replace(/^\s*;\s*|\s*;\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function normalizeTouchableAreaSnapshotString(snapshot) {
  const segments = snapshot.split('<div')
  if (segments.length <= 1) {
    return snapshot
  }
  let result = segments[0] ?? ''
  for (let k = 1; k < segments.length; k++) {
    const chunk = segments[k] ?? ''
    const closeIdx = chunk.indexOf('>')
    if (closeIdx === -1) {
      result += '<div' + chunk
      continue
    }
    let openBody = chunk.slice(0, closeIdx)
    const afterClose = chunk.slice(closeIdx)
    if (TOUCHABLE_AREA_CLASS.test(openBody) && openBody.includes('style="')) {
      openBody = openBody.replace(/style="([^"]*)"/, (_m, sv) => {
        return `style="${normalizeTouchableAreaStyleValue(String(sv))}"`
      })
    }
    result += '<div' + openBody + afterClose
  }
  return result
}

function toSnapshotString(val) {
  if (typeof val === 'string') {
    return val
  }
  return format(val, {
    plugins: [plugins.DOMElement],
    printFunctionName: false,
  })
}

/** @type {import('pretty-format/build/types').NewPlugin} */
const touchableAreaSnapshotSerializer = {
  test(val) {
    const s = toSnapshotString(val)
    return s.includes('is_TouchableArea') && s.includes('style=')
  },
  serialize(val, _config, _indentation, _depth, _refs, _printer) {
    return normalizeTouchableAreaSnapshotString(toSnapshotString(val))
  },
}

module.exports = {
  normalizeTouchableAreaSnapshotString,
  touchableAreaSnapshotSerializer,
}
