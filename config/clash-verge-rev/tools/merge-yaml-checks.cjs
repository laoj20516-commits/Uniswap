'use strict'

/**
 * Structure checks for Clash Verge Merge.yaml (aligned with clash-merge-connectivity.mjs smoke tests).
 */
function mergeYamlChecks(text) {
  const lines = text.split(/\r?\n/)
  const ruleLines = lines.filter((l) => /^\s*-\s/.test(l))
  const ruleLineNo = (s) => {
    const i = ruleLines.findIndex((l) => l.includes(s))
    return i >= 0 ? i + 1 : 0
  }
  const commentLineNo = (s) => {
    const i = lines.findIndex((l) => l.includes(s))
    return i >= 0 ? i + 1 : 0
  }
  const geoip = ruleLineNo('GEOIP,CN,DIRECT')
  const match = ruleLineNo('MATCH,狗狗加速.com')
  const force = commentLineNo('Force GLOBAL before GEOIP')
  const errs = []
  if (!text.includes('walletconnect.org')) errs.push('missing walletconnect.org rule')
  if (!text.includes('npmmirror.com')) errs.push('missing npmmirror.com rule')
  if (!geoip) errs.push('missing GEOIP,CN,DIRECT')
  if (!match) errs.push('missing MATCH,狗狗加速.com')
  if (geoip && match && geoip >= match) errs.push('GEOIP must appear before MATCH,狗狗加速.com')
  if (!force) errs.push('missing Force GLOBAL before GEOIP comment block')
  if (force && geoip) {
    const geoipFileLine = lines.findIndex((l) => /^\s*-\s/.test(l) && l.includes('GEOIP,CN,DIRECT'))
    if (geoipFileLine >= 0 && force >= geoipFileLine + 1) {
      errs.push('Force GLOBAL block must appear before GEOIP,CN,DIRECT')
    }
  }
  return errs
}

module.exports = { mergeYamlChecks }
