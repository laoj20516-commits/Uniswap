/**
 * @fileoverview Redis 集群支持
 *
 * 提供 Redis Cluster 模式支持，实现高可用和水平扩展。
 *
 * ## 核心功能
 *
 * - ✅ Redis Cluster 模式支持
 * - ✅ 自动分片和故障转移
 * - ✅ 集群拓扑自动发现
 * - ✅ 节点健康检查
 * - ✅ 优雅降级（集群不可用时回退到单节点）
 *
 * ## 使用方式
 *
 * ```typescript
 * import { createRedisClusterClient } from './utils/redis-cluster.js'
 *
 * const client = createRedisClusterClient()
 * await client.set('key', 'value')
 * const value = await client.get('key')
 * ```
 *
 * @module utils/redis-cluster
 * @author GraphQL Resolvers Team
 * @since v1.0.0
 * @version 1.0.0
 */

import { Cluster } from 'ioredis'

import { logDebug, logError, logInfo, logWarn } from '../../utils/logger.js'

/**
 * Redis 集群配置接口
 */
export interface RedisClusterConfig {
  /** 集群节点列表 */
  nodes: Array<{ host: string; port: number }>
  /** 最大重定向次数 */
  maxRedirections?: number
  /** 集群刷新间隔（毫秒） */
  refreshInterval?: number
  /** 故障转移重试延迟（毫秒） */
  retryDelay?: number
  /** 密码 */
  password?: string
  /** 连接超时（毫秒） */
  connectTimeout?: number
  /** 命令超时（毫秒） */
  commandTimeout?: number
  /** 启用离线队列 */
  enableOfflineQueue?: boolean
  /** NAT 映射：把集群返回的节点地址重写到宿主机可达地址 */
  natMap?: Record<string, { host: string; port: number }>
}

function parseHostPort(value: string): { host: string; port: number } | null {
  const [host, portStr] = value.trim().split(':')
  const port = Number(portStr)
  if (!host || Number.isNaN(port) || port <= 0) {
    return null
  }
  return { host, port }
}

/**
 * 支持两种 NAT 映射来源：
 * 1) REDIS_CLUSTER_NAT_MAP=172.18.0.2:7000=127.0.0.1:7000,redis-cluster-7001:7001=127.0.0.1:7001
 * 2) 自动推导（当 startup nodes 使用 127.0.0.1/localhost 时，把常见容器内地址映射回 127.0.0.1:同端口）
 */
function buildClusterNatMap(nodes: Array<{ host: string; port: number }>): Record<string, { host: string; port: number }> {
  const natMap: Record<string, { host: string; port: number }> = {}

  const natMapEnv = process.env.REDIS_CLUSTER_NAT_MAP
  if (natMapEnv && natMapEnv.trim() !== '') {
    for (const pair of natMapEnv.split(',')) {
      const [from, to] = pair.split('=')
      if (!from || !to) {
        continue
      }
      const fromParsed = parseHostPort(from)
      const toParsed = parseHostPort(to)
      if (!fromParsed || !toParsed) {
        continue
      }
      natMap[`${fromParsed.host}:${fromParsed.port}`] = toParsed
    }
  }

  const natEnabled = process.env.REDIS_CLUSTER_NAT_ENABLED !== 'false'
  if (!natEnabled) {
    return natMap
  }

  const startupOnLocalhost = nodes.some((n) => n.host === '127.0.0.1' || n.host === 'localhost')
  if (!startupOnLocalhost) {
    return natMap
  }

  // 自动映射常见 Docker bridge 地址和容器名，避免 ioredis 跟随 MOVED 到宿主机不可达地址。
  // 仅映射 172.17.0.x–172.24.0.x（常见 user-defined bridge /24），与 scripts/start-redis-cluster.mjs 创建的网络一致；
  // 若子网仍不同，请设置 REDIS_CLUSTER_NAT_MAP。
  const dockerBridgePrefixes = ['172.17.0', '172.18.0', '172.19.0', '172.20.0', '172.21.0', '172.22.0', '172.23.0', '172.24.0']
  for (const node of nodes) {
    for (const prefix of dockerBridgePrefixes) {
      for (let i = 2; i <= 254; i++) {
        const dockerBridgeKey = `${prefix}.${i}:${node.port}`
        if (!natMap[dockerBridgeKey]) {
          natMap[dockerBridgeKey] = { host: '127.0.0.1', port: node.port }
        }
      }
    }
    const containerHostKey = `redis-cluster-${node.port}:${node.port}`
    if (!natMap[containerHostKey]) {
      natMap[containerHostKey] = { host: '127.0.0.1', port: node.port }
    }
  }

  return natMap
}

/**
 * 从环境变量获取 Redis 集群配置
 * ✅ 使用服务端环境变量 REDIS_CLUSTER_ENABLED，不依赖前端 FeatureFlags
 *
 * @returns {RedisClusterConfig | null} 集群配置或 null（如果未启用）
 */
export function getRedisClusterConfig(): RedisClusterConfig | null {
  const clusterEnabled = process.env.REDIS_CLUSTER_ENABLED === '1' || process.env.REDIS_CLUSTER_ENABLED === 'true'
  if (!clusterEnabled) {
    void logDebug('[Redis Cluster] REDIS_CLUSTER_ENABLED is not set, skipping configuration')
    return null
  }

  const nodesStr = process.env.REDIS_CLUSTER_NODES
  if (!nodesStr) {
    void logWarn('[Redis Cluster] Redis Cluster mode is enabled, but no node list configured')
    return null
  }

  // 解析节点列表（格式：host:port,host:port,...）
  const nodes = nodesStr.split(',').map((nodeStr) => {
    const [host, portStr] = nodeStr.trim().split(':')
    const port = parseInt(portStr || '6379', 10)
    return { host: host || '127.0.0.1', port }
  })

  if (nodes.length < 3) {
    void logWarn('[Redis Cluster] Redis Cluster mode requires at least 3 nodes', { nodesCount: nodes.length })
    return null
  }

  return {
    nodes,
    maxRedirections: Number(process.env.REDIS_CLUSTER_MAX_REDIRECTIONS || 3),
    refreshInterval: Number(process.env.REDIS_CLUSTER_REFRESH_INTERVAL || 30000),
    retryDelay: Number(process.env.REDIS_CLUSTER_RETRY_DELAY || 1000),
    password: process.env.REDIS_PASSWORD || process.env.REDIS_MASTER_PASSWORD || undefined,
    connectTimeout: Number(process.env.REDIS_CONNECT_TIMEOUT || 10000),
    // ✅ 优化：统一超时配置，与其他 Redis 模块保持一致（120秒，降低预热写入超时）
    commandTimeout: Number(process.env.REDIS_COMMAND_TIMEOUT || 120000),
    enableOfflineQueue: process.env.REDIS_ENABLE_OFFLINE_QUEUE !== 'false',
    natMap: buildClusterNatMap(nodes),
  }
}

/**
 * 创建 Redis 集群客户端
 *
 * @param {Partial<RedisClusterConfig>} [customConfig] - 自定义配置
 * @returns {Cluster | null} Redis 集群客户端或 null（如果未启用或配置无效）
 *
 * @example
 * ```typescript
 * const cluster = createRedisClusterClient()
 * if (cluster) {
 *   await cluster.set('key', 'value')
 * }
 * ```
 */
export function createRedisClusterClient(customConfig?: Partial<RedisClusterConfig>): Cluster | null {
  const config = customConfig || getRedisClusterConfig()
  if (!config) {
    return null
  }

  if (!config.nodes || config.nodes.length === 0) {
    void logError('[Redis Cluster] Node list is empty')
    return null
  }

  try {
    const cluster = new Cluster(config.nodes, {
      redisOptions: {
        ...(config.password && { password: config.password }),
        connectTimeout: config.connectTimeout,
        commandTimeout: config.commandTimeout,
        ...(config.enableOfflineQueue !== undefined && { enableOfflineQueue: config.enableOfflineQueue }),
        maxRetriesPerRequest: 3,
      },
      maxRedirections: config.maxRedirections,
      natMap: config.natMap,
      clusterRetryStrategy: (times: number) => {
        const delay = Math.min(times * config.retryDelay!, 3000)
        return delay
      },
    })

    // 监听集群事件（ioredis 在拓扑抖动时可能传入缺少 options 的 node，避免读 host 触发 uncaughtException）
    const nodeEndpoint = (node: { options?: { host?: string; port?: number } } | undefined) => ({
      host: node?.options?.host ?? 'unknown',
      port: node?.options?.port,
    })

    cluster.on('+node', (node) => {
      void logInfo('[Redis Cluster] Node connected', nodeEndpoint(node))
    })

    cluster.on('-node', (node) => {
      void logWarn('[Redis Cluster] Node disconnected', nodeEndpoint(node))
    })

    cluster.on('node error', (err, node) => {
      void logError('[Redis Cluster] Node error', {
        ...nodeEndpoint(node),
        error: err instanceof Error ? err.message : String(err ?? 'unknown'),
      })
    })

    // 避免 ClusterAllFailedError 等以「Unhandled error event」刷 stderr（ioredis 在槽位刷新失败时会 emit）
    cluster.on('error', (err) => {
      void logError('[Redis Cluster] Cluster error', {
        error: err instanceof Error ? err.message : String(err),
      })
    })

    cluster.on('+move', (slot, key) => {
      void logDebug('[Redis Cluster] Key moved', {
        slot,
        key: key.substring(0, 50),
      })
    })

    cluster.on('+redirect', (slot, key) => {
      void logDebug('[Redis Cluster] Redirect', {
        slot,
        key: key.substring(0, 50),
      })
    })

    void logInfo('[Redis Cluster] Cluster client created', {
      nodesCount: config.nodes?.length || 0,
      nodes: config.nodes?.map((n) => `${n.host}:${n.port}`) || [],
      natMapSize: config.natMap ? Object.keys(config.natMap).length : 0,
    })

    return cluster
  } catch (error) {
    void logError('[Redis Cluster] Failed to create cluster client', {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * 检查 Redis 集群健康状态
 *
 * @param {Cluster} cluster - Redis 集群客户端
 * @returns {Promise<boolean>} 是否健康
 */
export async function checkRedisClusterHealth(cluster: Cluster): Promise<boolean> {
  try {
    await cluster.ping()
    return true
  } catch (error) {
    void logWarn('[Redis Cluster] Health check failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

/**
 * 获取 Redis 集群信息
 *
 * @param {Cluster} cluster - Redis 集群客户端
 * @returns {Promise<object>} 集群信息
 */
export async function getRedisClusterInfo(cluster: Cluster): Promise<{
  nodes: number
  slots: number
  state: string
}> {
  try {
    const nodes = cluster.nodes()
    const slots = cluster.slots?.length || 0
    const state = cluster.status || 'unknown'

    return {
      nodes: nodes.length,
      slots,
      state,
    }
  } catch (error) {
    void logError('[Redis Cluster] Failed to get cluster info', {
      error: error instanceof Error ? error.message : String(error),
    })
    return {
      nodes: 0,
      slots: 0,
      state: 'unknown',
    }
  }
}
