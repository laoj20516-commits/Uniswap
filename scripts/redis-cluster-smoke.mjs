#!/usr/bin/env node
import Redis from 'ioredis'
import fs from 'node:fs'
import path from 'node:path'

function parseEnvDefaults() {
  try {
    const envPath = path.resolve(process.cwd(), '.env.defaults')
    if (!fs.existsSync(envPath)) return {}
    const text = fs.readFileSync(envPath, 'utf8')
    const map = {}
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const idx = line.indexOf('=')
      if (idx <= 0) continue
      const key = line.slice(0, idx).trim()
      map[key] = line.slice(idx + 1).trim()
    }
    return map
  } catch {
    return {}
  }
}

function parseNodes(nodesText) {
  return nodesText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const [host, portText] = item.split(':')
      const port = Number(portText)
      if (!host || Number.isNaN(port) || port <= 0) {
        throw new Error(`Invalid node: ${item}. Expected host:port`)
      }
      return { host, port }
    })
}

function parseNatMapFromEnv() {
  const natText = process.env.REDIS_CLUSTER_NAT_MAP || ''
  const natMap = {}
  if (!natText.trim()) return natMap

  for (const pair of natText.split(',')) {
    const [from, to] = pair.split('=')
    if (!from || !to) continue
    const [fromHost, fromPortText] = from.trim().split(':')
    const [toHost, toPortText] = to.trim().split(':')
    const fromPort = Number(fromPortText)
    const toPort = Number(toPortText)
    if (!fromHost || !toHost || Number.isNaN(fromPort) || Number.isNaN(toPort)) continue
    natMap[`${fromHost}:${fromPort}`] = { host: toHost, port: toPort }
  }
  return natMap
}

function buildAutoNatMap(nodes) {
  const autoEnabled = process.env.REDIS_CLUSTER_NAT_ENABLED !== 'false'
  if (!autoEnabled) return {}
  const startupOnLocal = nodes.some((n) => n.host === '127.0.0.1' || n.host === 'localhost')
  if (!startupOnLocal) return {}

  const prefixes = ['172.17.0', '172.18.0', '172.19.0', '172.20.0', '172.21.0', '172.22.0', '172.23.0', '172.24.0']
  const natMap = {}
  for (const node of nodes) {
    for (const prefix of prefixes) {
      for (let i = 2; i <= 254; i++) {
        natMap[`${prefix}.${i}:${node.port}`] = { host: '127.0.0.1', port: node.port }
      }
    }
    natMap[`redis-cluster-${node.port}:${node.port}`] = { host: '127.0.0.1', port: node.port }
  }
  return natMap
}

async function main() {
  const envDefaults = parseEnvDefaults()
  const nodesText =
    process.env.REDIS_CLUSTER_NODES ||
    '127.0.0.1:7000,127.0.0.1:7001,127.0.0.1:7002,127.0.0.1:7003,127.0.0.1:7004,127.0.0.1:7005'

  const nodes = parseNodes(nodesText)
  const timeoutMs = Number(process.env.REDIS_SMOKE_TIMEOUT_MS || 20000)
  const key = `smoke:backend:${Date.now()}`
  const payload = { ok: true, ts: Date.now(), source: 'redis-cluster-smoke.mjs' }
  const value = JSON.stringify(payload)

  const natMap = {
    ...buildAutoNatMap(nodes),
    ...parseNatMapFromEnv(),
  }
  const redisPassword =
    process.env.REDIS_PASSWORD ||
    process.env.REDIS_MASTER_PASSWORD ||
    process.env.redis_password ||
    envDefaults.REDIS_PASSWORD ||
    envDefaults.REDIS_MASTER_PASSWORD ||
    envDefaults.redis_password ||
    ''

  const cluster = new Redis.Cluster(nodes, {
    natMap,
    maxRedirections: Number(process.env.REDIS_CLUSTER_MAX_REDIRECTIONS || 8),
    redisOptions: {
      connectTimeout: Number(process.env.REDIS_CONNECT_TIMEOUT || 5000),
      maxRetriesPerRequest: Number(process.env.REDIS_MAX_RETRIES_PER_REQUEST || 1),
      enableOfflineQueue: process.env.REDIS_ENABLE_OFFLINE_QUEUE !== 'false',
      ...(redisPassword ? { password: redisPassword } : {}),
    },
  })

  const timer = setTimeout(async () => {
    console.error('SMOKE_FAIL timeout')
    try {
      await cluster.quit()
    } catch {
      // ignore
    }
    process.exit(1)
  }, timeoutMs)

  try {
    await cluster.ping()
    await cluster.set(key, value, 'EX', 30)
    const got = await cluster.get(key)
    const delCount = await cluster.del(key)

    clearTimeout(timer)
    await cluster.quit()

    const result = {
      success: got === value && delCount === 1,
      key,
      got,
      delCount,
      nodes,
      natMapSize: Object.keys(natMap).length,
    }
    console.log(JSON.stringify(result, null, 2))
    process.exit(result.success ? 0 : 1)
  } catch (error) {
    clearTimeout(timer)
    console.error('SMOKE_FAIL', error instanceof Error ? error.message : String(error))
    try {
      await cluster.quit()
    } catch {
      // ignore
    }
    process.exit(1)
  }
}

void main()
