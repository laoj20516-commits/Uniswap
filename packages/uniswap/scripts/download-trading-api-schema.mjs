#!/usr/bin/env node

/**
 * 下载 Trading API Schema (OpenAPI JSON)
 * 支持通过环境变量或配置文件自定义 API 端点
 * 优先级：
 * 1. 环境变量 TRADING_API_SCHEMA_URL
 * 2. 配置文件中的 REACT_APP_TRADING_API_URL_OVERRIDE / TRADING_API_URL_OVERRIDE
 * 3. 默认的 Uniswap API
 */

import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
} from 'fs'
import http from 'http'
import https from 'https'
import { dirname, join } from 'path'
import { getRepoRootDir, getUniswapPackageRoot } from './utils/repoPaths.mjs'

/**
 * 校验已写入的 api.json 是否非空且为合法 JSON（含 openapi 或 swagger 字段）
 */
function validateApiJson(filePath) {
  if (!existsSync(filePath)) {return false}
  const raw = readFileSync(filePath, 'utf-8').trim()
  if (!raw) {return false}
  try {
    const obj = JSON.parse(raw)
    return obj && (obj.openapi || obj.swagger)
  } catch {
    return false
  }
}

/**
 * 从 .env 文件读取环境变量
 */
function readEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {}
  }

  const content = readFileSync(filePath, 'utf-8')
  const env = {}

  content.split('\n').forEach((line) => {
    const trimmed = line.trim()
    if (trimmed && !trimmed.startsWith('#')) {
      const match = trimmed.match(/^([^=]+)=(.*)$/)
      if (match) {
        const key = match[1].trim()
        const value = match[2].trim().replace(/^["']|["']$/g, '') // 移除引号
        env[key] = value
      }
    }
  })

  return env
}

/**
 * 获取 Trading API Schema URL
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getTradingApiSchemaUrl() {
  // 1. 优先使用环境变量
  if (process.env.TRADING_API_SCHEMA_URL) {
    return process.env.TRADING_API_SCHEMA_URL
  }

  // 2. 从配置文件读取（仅仓库根目录 .env.defaults）
  const rootDir = getRepoRootDir()
  const envFiles = [join(rootDir, '.env.defaults')]

  for (const envFile of envFiles) {
    const env = readEnvFile(envFile)

    // 优先使用直接指定的 schema URL（避免 gateway 返回 409）
    if (env.TRADING_API_SCHEMA_URL) {
      return env.TRADING_API_SCHEMA_URL
    }

    // 尝试从 override 构建 schema URL
    const tradingApiUrl =
      env.REACT_APP_TRADING_API_URL_OVERRIDE ||
      env.TRADING_API_URL_OVERRIDE ||
      env.REACT_APP_UNISWAP_BASE_API_URL

    if (tradingApiUrl) {
      const baseUrl = tradingApiUrl.replace(/\/$/, '') // 移除尾部斜杠
      // Trading API schema 通常在 /v2/trade/api.json
      return `${baseUrl}/v2/trade/api.json`
    }
  }

  // 3. 默认值
  return 'https://api.uniswap.org/v2/trade/api.json'
}

const FALLBACK_URL = 'https://api.uniswap.org/v2/trade/api.json'
const tradingApiUrl = getTradingApiSchemaUrl()
const outputPath = join(getUniswapPackageRoot(), 'src/data/tradingApi/api.json')
/** 仓库内提交的 schema 副本，供本地模式下载失败时使用（请勿删除，保持有效 OpenAPI JSON） */
const committedSchemaPath = join(getUniswapPackageRoot(), 'src/data/tradingApi/api.schema.json')

function restoreSchemaAfterFailedDownload(backupPath) {
  if (existsSync(backupPath)) {
    copyFileSync(backupPath, outputPath)
    unlinkSync(backupPath)
    console.warn('⚠️ 使用已有的 api.json，postinstall 继续')
    return
  }
  if (isLocalSchemaUrl(tradingApiUrl) && existsSync(committedSchemaPath)) {
    copyFileSync(committedSchemaPath, outputPath)
    if (validateApiJson(outputPath)) {
      console.log(`✅ 已使用仓库内 schema: ${committedSchemaPath}`)
      return
    }
    unlinkSync(outputPath)
  }
  if (isLocalSchemaUrl(tradingApiUrl)) {
    console.error(
      '❌ 本地 schema 不可用。请确保后端已启动并正确提供 /v2/trade/api.json，或确保仓库中 api.schema.json / api.json 存在且为有效 OpenAPI schema。',
    )
  } else {
    console.error('❌ 无法下载 Trading API schema 且本地无缓存')
  }
  process.exit(1)
}

/** 是否为“本地” schema 地址（localhost / 127.0.0.1 / file://），本地模式下不回退到 api.uniswap.org */
function isLocalSchemaUrl(url) {
  if (!url || typeof url !== 'string') {return false}
  const u = url.toLowerCase()
  return u.startsWith('file://') || u.includes('localhost') || u.includes('127.0.0.1')
}

function downloadSchema(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http
    // Write to a temp file then rename so concurrent openapi readers never see a truncated api.json.
    const tempPath = `${outputPath}.${process.pid}.tmp`
    const file = createWriteStream(tempPath)

    const cleanupTemp = () => {
      if (existsSync(tempPath)) {
        try {
          unlinkSync(tempPath)
        } catch {
          /* ignore */
        }
      }
    }

    const request = client.get(url, (response) => {
      if (response.statusCode !== 200) {
        file.close()
        cleanupTemp()
        reject(new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`))
        return
      }
      response.pipe(file)
      file.on('finish', () => {
        file.close(() => {
          try {
            copyFileSync(tempPath, outputPath)
            cleanupTemp()
            resolve()
          } catch (err) {
            cleanupTemp()
            reject(err)
          }
        })
      })
    })

    request.on('error', (err) => {
      file.close()
      cleanupTemp()
      reject(err)
    })
    file.on('error', (err) => {
      cleanupTemp()
      reject(err)
    })
  })
}

async function main() {
  const outputDir = dirname(outputPath)
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true })
  }

  const backupPath = outputPath + '.bak'
  if (existsSync(outputPath)) {
    copyFileSync(outputPath, backupPath)
  }

  const urlsToTry = [tradingApiUrl]
  // 本地 schema 地址时不回退到 api.uniswap.org，保证完全本地化
  if (!isLocalSchemaUrl(tradingApiUrl)) {
    urlsToTry.push(FALLBACK_URL)
  }

  for (const url of urlsToTry) {
    try {
      console.log(`📥 正在从 ${url} 下载 Trading API schema...`)
      await downloadSchema(url)
      if (!validateApiJson(outputPath)) {
        if (existsSync(outputPath)) {unlinkSync(outputPath)}
        throw new Error('下载内容无效或非 JSON（可能为空或非 OpenAPI schema）')
      }
      if (existsSync(backupPath)) {unlinkSync(backupPath)}
      console.log(`✅ Trading API schema 已保存到: ${outputPath}`)
      return
    } catch (err) {
      console.warn(`⚠️ 下载失败: ${err.message}`)
      if (existsSync(outputPath)) {unlinkSync(outputPath)}
      if (url === urlsToTry[urlsToTry.length - 1]) {
        restoreSchemaAfterFailedDownload(backupPath)
      }
    }
  }
}

main()
