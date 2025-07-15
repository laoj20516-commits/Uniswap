/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

const fs = require('fs')
const path = require('path')

// 自动加载根目录和apps/web目录下的.env文件
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') })
require('dotenv').config({ path: path.resolve(__dirname, '../.env') })

// 自动将实际域名注入 dev-csp.json 的 connectSrc
const cspPath = path.resolve(__dirname, '../public/dev-csp.json')
const domain = process.env.REACT_APP_DOMAIN || process.env.DOMAIN

if (!domain) {
  console.warn('[inject-domain-to-dev-csp] 未检测到 REACT_APP_DOMAIN 或 DOMAIN 环境变量，跳过注入')
  process.exit(0)
}

const csp = JSON.parse(fs.readFileSync(cspPath, 'utf-8'))
if (!csp.connectSrc) csp.connectSrc = []
if (!csp.connectSrc.includes(domain)) {
  csp.connectSrc.push(domain)
  fs.writeFileSync(cspPath, JSON.stringify(csp, null, 2))
  console.log(`[inject-domain-to-dev-csp] 已注入域名: ${domain}`)
} else {
  console.log('[inject-domain-to-dev-csp] 域名已存在，无需注入')
}
