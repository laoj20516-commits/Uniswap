#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = new Set(process.argv.slice(2))
const stopMode = args.has('--stop') || args.has('-s')
const statusMode = args.has('--status')
const recreateMode = args.has('--recreate') || args.has('-r')

const nodes = [7000, 7001, 7002, 7003, 7004, 7005]
const network = 'uniswap-redis-cluster-net'
const image = 'redis:7-alpine'

function parseEnvDefaults() {
  try {
    const envPath = path.resolve(process.cwd(), '.env.defaults')
    if (!fs.existsSync(envPath)) {
      return {}
    }
    const text = fs.readFileSync(envPath, 'utf8')
    const map = {}
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const idx = line.indexOf('=')
      if (idx <= 0) continue
      const key = line.slice(0, idx).trim()
      let value = line.slice(idx + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      map[key] = value
    }
    return map
  } catch {
    return {}
  }
}

function resolveRedisPassword() {
  const envDefaults = parseEnvDefaults()
  return (
    process.env.REDIS_PASSWORD ||
    process.env.REDIS_MASTER_PASSWORD ||
    process.env.redis_password ||
    envDefaults.REDIS_PASSWORD ||
    envDefaults.REDIS_MASTER_PASSWORD ||
    envDefaults.redis_password ||
    ''
  )
}

function runDocker(dockerArgs, options = {}) {
  const result = spawnSync('docker', dockerArgs, {
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
  })
  return result
}

function listExistingClusterContainers() {
  const result = runDocker(['ps', '-a', '--format', '{{.Names}}'], { capture: true })
  if (result.status !== 0) {
    return new Set()
  }
  return new Set(
    (result.stdout || '')
      .split('\n')
      .map((name) => name.trim())
      .filter((name) => name.startsWith('redis-cluster-'))
  )
}

function ensureDockerRunning() {
  const result = runDocker(['ps'], { capture: true })
  if (result.status !== 0) {
    console.error('Docker is not running. Start Docker Desktop first.')
    process.exit(1)
  }
}

function removeCluster() {
  const existing = listExistingClusterContainers()
  for (const port of nodes) {
    const name = `redis-cluster-${port}`
    if (existing.has(name)) {
      runDocker(['rm', '-f', name])
    }
  }
  runDocker(['network', 'rm', network])
}

function showStatus() {
  const result = runDocker(['ps', '--format', '{{.Names}}\t{{.Status}}\t{{.Ports}}'], { capture: true })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
  const lines = (result.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.includes('redis-cluster-'))

  if (lines.length === 0) {
    console.log('No redis-cluster containers are running.')
    return
  }

  for (const line of lines) {
    console.log(line)
  }
}

function ensureNetwork() {
  const list = runDocker(['network', 'ls', '--format', '{{.Name}}'], { capture: true })
  const names = (list.stdout || '').split('\n').map((n) => n.trim())
  if (!names.includes(network)) {
    const created = runDocker(['network', 'create', network], { capture: true })
    if (created.status !== 0) {
      console.error(created.stderr || 'Failed to create docker network')
      process.exit(created.status ?? 1)
    }
  }
}

function startContainers() {
  const redisPassword = resolveRedisPassword()
  const existing = listExistingClusterContainers()
  for (const port of nodes) {
    const name = `redis-cluster-${port}`
    if (existing.has(name)) {
      runDocker(['rm', '-f', name])
    }
    const dockerArgs = [
      'run',
      '-d',
      '--name',
      name,
      '--net',
      network,
      '-p',
      `${port}:${port}`,
      image,
      'redis-server',
      '--port',
      String(port),
      '--cluster-enabled',
      'yes',
      '--cluster-config-file',
      'nodes.conf',
      // 本地开发负载高时 5s 易误判节点失效；15s 与常见生产默认值更接近，减少 ioredis 断连风暴
      '--cluster-node-timeout',
      '15000',
      ...(redisPassword ? ['--requirepass', redisPassword, '--masterauth', redisPassword] : []),
      '--appendonly',
      'yes',
      '--protected-mode',
      'no',
      '--bind',
      '0.0.0.0',
    ]
    const result = runDocker(dockerArgs)
    if (result.status !== 0) {
      process.exit(result.status ?? 1)
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function createCluster() {
  const redisPassword = resolveRedisPassword()
  await sleep(4000)
  const nodeArgs = nodes.map((port) => `redis-cluster-${port}:${port}`)
  const dockerArgs = [
    'exec',
    ...(redisPassword ? ['-e', `REDISCLI_AUTH=${redisPassword}`] : []),
    '-i',
    'redis-cluster-7000',
    'redis-cli',
    '--cluster',
    'create',
    ...nodeArgs,
    '--cluster-replicas',
    '1',
    '--cluster-yes',
  ]
  const result = runDocker(dockerArgs)
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

async function main() {
  ensureDockerRunning()

  if (stopMode) {
    removeCluster()
    console.log('Redis cluster containers removed.')
    return
  }

  if (statusMode) {
    showStatus()
    return
  }

  if (recreateMode) {
    removeCluster()
  }

  ensureNetwork()
  startContainers()
  await createCluster()

  console.log('')
  console.log('Redis Cluster started (3 masters + 3 replicas).')
  console.log('Cluster nodes:')
  for (const port of nodes) {
    console.log(`  - 127.0.0.1:${port}`)
  }
  console.log('')
  console.log('Recommended .env.defaults:')
  console.log('  REDIS_CACHE_ENABLED=true')
  console.log('  REDIS_CLUSTER_ENABLED=true')
  console.log('  REDIS_CLUSTER_NODES=127.0.0.1:7000,127.0.0.1:7001,127.0.0.1:7002,127.0.0.1:7003,127.0.0.1:7004,127.0.0.1:7005')
  console.log('')
  console.log('Verify cluster:')
  console.log('  docker exec -it redis-cluster-7000 redis-cli -p 7000 cluster nodes')
  console.log('')
  console.log('Stop cluster:')
  console.log('  yarn stop:redis:cluster')
}

void main()
