/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

import { readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'

// 自动加载根目录和apps/web目录下的.env文件
require('dotenv').config({ path: resolve(__dirname, '../../.env.defaults') })
require('dotenv').config({ path: resolve(__dirname, '../../env.defaults') })

// 自动将实际域名注入 dev-csp.json 的 connectSrc
const cspPath = resolve(__dirname, '../public/dev-csp.json')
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
