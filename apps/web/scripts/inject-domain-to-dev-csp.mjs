/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { getRepoRootDir, getAppsWebRoot } from './utils/repoPaths.mjs'

// 仅从仓库根目录 .env.defaults 加载环境变量
const defaultsPath = join(getRepoRootDir(), '.env.defaults')
if (existsSync(defaultsPath)) {
  const content = readFileSync(defaultsPath, 'utf-8')
  content.split('\n').forEach((line) => {
    const trimmed = line.trim()
    if (trimmed && !trimmed.startsWith('#')) {
      const match = trimmed.match(/^([^=]+)=(.*)$/)
      if (match) {
        const key = match[1].trim()
        const value = match[2].trim().replace(/^["']|["']$/g, '')
        if (!(key in process.env)) process.env[key] = value
      }
    }
  })
}

const cspPath = join(getAppsWebRoot(), 'public/dev-csp.json')
const domain = process.env.REACT_APP_DOMAIN || process.env.DOMAIN

if (!domain) {
  console.warn('[inject-domain-to-dev-csp] 未检测到 REACT_APP_DOMAIN 或 DOMAIN 环境变量，跳过注入')
  process.exit(0)
}

const csp = JSON.parse(readFileSync(cspPath, 'utf-8'))
if (!csp.connectSrc) csp.connectSrc = []
if (!csp.connectSrc.includes(domain)) {
  csp.connectSrc.push(domain)
  writeFileSync(cspPath, JSON.stringify(csp, null, 2))
  console.log(`[inject-domain-to-dev-csp] 已注入域名: ${domain}`)
} else {
  console.log('[inject-domain-to-dev-csp] 域名已存在，无需注入')
}
