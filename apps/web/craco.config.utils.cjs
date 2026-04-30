/**
 * Pure helpers extracted from `craco.config.cjs` for unit testing (no webpack / git / fs side effects).
 * @see craco.config.cjs
 */
'use strict'

/**
 * Parse KEY=value lines from a `.env.defaults`-style string (skips blanks and # comments).
 * @param {string} content
 * @returns {Record<string, string>}
 */
function parseEnvDefaultsContent(content) {
  const envDefaults = {}
  content.split('\n').forEach((line) => {
    const trimmed = line.trim()
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...rest] = trimmed.split('=')
      if (key) {
        const value = rest.join('=').trim()
        envDefaults[key.trim()] = value.replace(/^["']|["']$/g, '')
      }
    }
  })
  return envDefaults
}

/**
 * CRA / monorepo `PUBLIC_URL` → webpack `output.publicPath` (production).
 * Mirrors `getProductionWebpackPublicPath` in craco.config.cjs.
 * @param {string | undefined | null} pub
 * @returns {string}
 */
function getProductionWebpackPublicPathFromPublicUrl(pub) {
  if (pub === undefined || pub === null || String(pub).trim() === '') {
    return '/'
  }
  const s = String(pub).trim()
  if (/^https?:\/\//i.test(s)) {
    return s.endsWith('/') ? s : `${s}/`
  }
  const base = s.replace(/\/$/, '')
  if (base === '' || base === '.') {
    return './'
  }
  return `${base}/`
}

/**
 * CRA uses `module.rules[1].oneOf` for the main loader chain; Storybook may nest differently.
 * @param {import('webpack').Configuration} webpackConfig
 * @returns {{ oneOf: unknown[] } | null}
 */
function resolveCraOneOfContainer(webpackConfig) {
  const rules = webpackConfig?.module?.rules
  if (!Array.isArray(rules)) {
    return null
  }
  if (rules[1] && typeof rules[1] === 'object' && Array.isArray(rules[1].oneOf)) {
    return rules[1]
  }
  const withOneOf = rules.find((r) => r && typeof r === 'object' && Array.isArray(r.oneOf))
  if (withOneOf) {
    return withOneOf
  }
  for (const r of rules) {
    if (r && typeof r === 'object' && Array.isArray(r.rules)) {
      const inner = r.rules.find((x) => x && typeof x === 'object' && Array.isArray(x.oneOf))
      if (inner) {
        return inner
      }
    }
  }
  return null
}

module.exports = {
  parseEnvDefaultsContent,
  getProductionWebpackPublicPathFromPublicUrl,
  resolveCraOneOfContainer,
}
