#!/usr/bin/env node

/**
 * 下载 GraphQL Schema
 * 仅写入 schema.downloaded.graphql，绝不覆盖 schema.graphql。
 * schema.graphql 为仓库内保留的只读源（与 api.schema.json 同理），codegen 使用该文件；本地下载失败时会使用该文件继续。
 * 如需更新 schema.graphql，请手动将 schema.downloaded.graphql 内容复制过去并提交。
 * 优先级：
 * 1. 环境变量 GRAPHQL_SCHEMA_URL / GRAPHQL_SCHEMA_ORIGIN
 * 2. 配置文件中的 REACT_APP_UNISWAP_BASE_API_URL / DOMAIN
 * 3. 默认的 Uniswap API
 */

import { execFileSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { join } from 'path'
import { getRepoRootDir, getUniswapPackageRoot } from './utils/repoPaths.mjs'

/** Resolve the package CLI so depcheck sees a real import (not a bare PATH binary). */
const require = createRequire(import.meta.url)
const getGraphqlSchemaCli = require.resolve('get-graphql-schema')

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
 * 获取 GraphQL API URL
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getGraphQLUrl() {
  // 1. 优先使用环境变量
  if (process.env.GRAPHQL_SCHEMA_URL) {
    return process.env.GRAPHQL_SCHEMA_URL
  }

  // 2. 从配置文件读取（仅仓库根目录 .env.defaults）
  const rootDir = getRepoRootDir()
  const envFiles = [join(rootDir, '.env.defaults')]

  for (const envFile of envFiles) {
    const env = readEnvFile(envFile)
    if (env.REACT_APP_UNISWAP_BASE_API_URL) {
      const baseUrl = env.REACT_APP_UNISWAP_BASE_API_URL.replace(/\/$/, '') // 移除尾部斜杠
      return `${baseUrl}/v1/graphql`
    }
    if (env.GRAPHQL_SCHEMA_URL) {
      return env.GRAPHQL_SCHEMA_URL
    }
  }

  // 3. 默认值
  return 'https://api.uniswap.org/v1/graphql'
}

/** 是否为“本地” schema 地址（localhost / 127.0.0.1），本地模式下不使用外网回退 */
function isLocalSchemaUrl(url) {
  if (!url || typeof url !== 'string') {return false}
  const u = url.toLowerCase()
  return u.includes('localhost') || u.includes('127.0.0.1')
}

/** 校验是否为有效 GraphQL schema 内容 */
function validateGraphQLSchema(content) {
  if (!content || typeof content !== 'string') {return false}
  const trimmed = content.trim()
  return trimmed.length >= 100 && /type\s+\w+|schema\s*\{/m.test(trimmed)
}

/**
 * 获取 Origin 头
 * 优先级：环境变量 > 配置文件 > 默认值
 */
function getOrigin() {
  // 1. 优先使用环境变量
  if (process.env.GRAPHQL_SCHEMA_ORIGIN) {
    return process.env.GRAPHQL_SCHEMA_ORIGIN
  }

  // 2. 从配置文件读取（仅仓库根目录 .env.defaults）
  const rootDir = getRepoRootDir()
  const envFiles = [join(rootDir, '.env.defaults')]

  for (const envFile of envFiles) {
    const env = readEnvFile(envFile)
    if (env.DOMAIN) {
      return `https://${env.DOMAIN}`
    }
    if (env.REACT_APP_DOMAIN) {
      return `https://${env.REACT_APP_DOMAIN}`
    }
    if (env.GRAPHQL_SCHEMA_ORIGIN) {
      return env.GRAPHQL_SCHEMA_ORIGIN
    }
  }

  // 3. 默认值
  return 'https://app.uniswap.org'
}

const graphqlUrl = getGraphQLUrl()
const origin = getOrigin()
const outputDir = join(getUniswapPackageRoot(), 'src/data/graphql/uniswap-data-api')
const outputPath = join(outputDir, 'schema.downloaded.graphql')
const tempPath = join(outputDir, 'schema.graphql.tmp')
/** 仓库内提交的 schema，供本地下载失败时使用（与 api.schema.json 同理） */
const committedSchemaPath = join(outputDir, 'schema.graphql')

console.log(`📥 正在从 ${graphqlUrl} 下载 GraphQL schema...`)
console.log('   （仅写入 schema.downloaded.graphql，不修改 schema.graphql）\n')

try {
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true })
  }

  const schemaStdout = execFileSync(
    process.execPath,
    [getGraphqlSchemaCli, graphqlUrl, '-h', `Origin=${origin}`],
    { encoding: 'utf-8' },
  )
  writeFileSync(tempPath, schemaStdout)

  const content = readFileSync(tempPath, 'utf-8').trim()
  if (!content || content.length < 100) {
    throw new Error(`下载结果过短或为空 (${content.length} 字符)，可能 API 未返回有效 schema`)
  }
  if (!/type\s+\w+|schema\s*\{/m.test(content)) {
    throw new Error('下载内容不像有效 GraphQL schema（未包含 type 或 schema 定义）')
  }

  renameSync(tempPath, outputPath)
  console.log(`✅ 已保存到: ${outputPath}`)
  console.log('   如需更新 schema.graphql，请手动复制上述文件内容到 schema.graphql')
} catch (error) {
  if (existsSync(tempPath)) {
    try {
      unlinkSync(tempPath)
    } catch (_) {}
  }
  // 本地模式：使用仓库内已提交的 schema.graphql
  if (isLocalSchemaUrl(graphqlUrl) && existsSync(committedSchemaPath)) {
    const committed = readFileSync(committedSchemaPath, 'utf-8')
    if (validateGraphQLSchema(committed)) {
      console.log(`✅ 使用仓库内 schema: ${committedSchemaPath}`)
      process.exit(0)
    }
  }
  console.error('❌ 下载 GraphQL schema 失败:', error.message)
  if (isLocalSchemaUrl(graphqlUrl)) {
    console.error(
      '   请确保后端已启动并正确提供 /v1/graphql introspection，或确保仓库中 schema.graphql 存在且为有效 GraphQL schema。',
    )
  }
  process.exit(1)
}
