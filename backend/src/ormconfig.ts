// server/ormconfig.ts — 仅从 monorepo 根 .env.defaults 加载（loadRepoEnvDefaultsOnce 幂等）
// 开发环境：PostgreSQL 不可用时自动回退到 SQLite（better-sqlite3），便于 `yarn dev` 零本机 Postgres。
//
// Jest (ts-jest CJS) cannot parse top-level await — connect via ensureAppDataSource() at boot instead.
import fs from 'fs'
import path from 'path'
import { DataSource } from 'typeorm'
import { loadRepoEnvDefaultsOnce } from './config/loadRepoEnvDefaults.js'
import { PermitSigEntity } from './entities/PermitSig.js'
import { TransactionEntity } from './entities/Transaction.js'
import { getLogger } from './utils/logger.js'
import { getBackendRootDir } from './utils/runtimePaths.js'
import { applyTextStorageToUint256Columns, repairLossyPermitSigAmounts } from './utils/sqliteUint256Columns.js'

loadRepoEnvDefaultsOnce()

const isProd = process.env.NODE_ENV === 'production'

const dbPassword = process.env.DB_PASS ?? 'postgres'
if (isProd && /^postgres$/i.test(dbPassword)) {
  getLogger().error('Weak DB_PASS detected in production – aborting', {
    error: 'SECURITY_VIOLATION',
    environment: 'production',
    weakPassword: 'postgres',
  })
  process.exit(1)
}

getLogger().debug('DB config', {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  pass: process.env.DB_PASS ? '***' : undefined,
  name: process.env.DB_NAME,
  isProd,
})

const entities = [PermitSigEntity, TransactionEntity]

/** Dev / Playwright: skip Postgres probe when SQLite is sufficient (Permit2 routes). */
function shouldUseSqliteDev(): boolean {
  if (isProd) {
    return false
  }
  return process.env.BACKEND_FORCE_SQLITE === 'true' || process.env.PLAYWRIGHT_E2E === '1'
}

function devPostgresConnectTimeoutMs(): number {
  const parsed = Number(process.env.DB_CONNECT_TIMEOUT_MS)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 4000
}

function buildPostgresDataSource(): DataSource {
  const extra: Record<string, number> = {}
  if (!isProd) {
    // node-postgres default is 0 (wait indefinitely); cap so SQLite fallback is reachable during dev/E2E boot.
    extra.connectionTimeoutMillis = devPostgresConnectTimeoutMs()
  }
  return new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    username: process.env.DB_USER ?? 'postgres',
    password: dbPassword,
    database: process.env.DB_NAME ?? 'coinbase_db',
    synchronize: !isProd,
    logging: ['error', 'warn'],
    entities,
    migrations: ['dist/migration/**/*.js'],
    subscribers: [],
    ...(Object.keys(extra).length > 0 ? { extra } : {}),
  })
}

function buildSqliteDevDataSource(): DataSource {
  const root = getBackendRootDir()
  const dataDir = path.join(root, 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  const database = path.join(dataDir, 'backend-dev.sqlite')
  return new DataSource({
    type: 'better-sqlite3',
    database,
    // 由 initializeSqliteDev 在改写 uint256 列存储类型后再同步
    synchronize: false,
    logging: ['error', 'warn'],
    entities,
  })
}

async function initializeSqliteDev(ds: DataSource): Promise<DataSource> {
  await ds.initialize()
  applyTextStorageToUint256Columns(ds)
  await ds.synchronize()
  const repaired = await repairLossyPermitSigAmounts(ds)
  if (repaired > 0) {
    getLogger().warn('Repaired lossy permit2_signatures.amount from rawMessage (SQLite dev)', { repaired })
  }
  return ds
}

async function initializePostgres(ds: DataSource): Promise<DataSource> {
  try {
    await ds.initialize()
    getLogger().info('Database connected successfully', {
      driver: 'postgres',
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      environment: process.env.NODE_ENV || 'development',
    })
    return ds
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    if (err.message?.includes('不存在') && err.message?.includes('IDX_')) {
      getLogger().warn('Index sync warning (expected during column name changes)', {
        error: err.message,
        suggestion: 'This is usually safe to ignore if synchronize is enabled',
      })
      try {
        if (!ds.isInitialized) {
          await ds.initialize()
        }
        getLogger().info('Database reconnected after index sync issue')
        return ds
      } catch (retryError: unknown) {
        getLogger().error('Failed to recover from index sync error', {
          error: retryError instanceof Error ? retryError.message : String(retryError),
        })
      }
    }
    throw error
  }
}

async function connectDataSource(): Promise<DataSource> {
  if (shouldUseSqliteDev()) {
    const reason = process.env.PLAYWRIGHT_E2E === '1' ? 'PLAYWRIGHT_E2E' : 'BACKEND_FORCE_SQLITE'
    const sql = await initializeSqliteDev(buildSqliteDevDataSource())
    getLogger().info(`Database connected (SQLite dev: ${reason})`, {
      database: (sql.options as { database?: string }).database,
    })
    return sql
  }

  const pg = buildPostgresDataSource()
  if (!isProd) {
    getLogger().debug('Attempting PostgreSQL connection (dev)', {
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      connectTimeoutMs: devPostgresConnectTimeoutMs(),
    })
  }
  try {
    return await initializePostgres(pg)
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string }
    getLogger().error('Database connection failed', {
      error: err instanceof Error ? err.message : String(error),
      code: err.code,
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
    })

    if (err.code === '28P01') {
      getLogger().error('Password authentication failed', {
        error: 'AUTH_FAILED',
        suggestion: 'Please check DB_PASS environment variable',
        hint: 'Try setting: DB_PASS=your_actual_password',
      })
    }

    if (isProd) {
      process.exit(1)
    }

    getLogger().warn(
      'PostgreSQL unavailable — using SQLite file for local development (Permit2 / DB routes work without Docker Postgres)',
    )
    const sql = buildSqliteDevDataSource()
    try {
      await initializeSqliteDev(sql)
      getLogger().info('Database connected (SQLite dev fallback)', {
        database: (sql.options as { database?: string }).database,
      })
      return sql
    } catch (e2: unknown) {
      const msg = e2 instanceof Error ? e2.message : String(e2)
      getLogger().error(
        'SQLite fallback failed — install Postgres or fix permissions on backend/data/',
        {
          error: msg,
          stack: e2 instanceof Error ? e2.stack : undefined,
        },
      )
      process.exit(1)
      throw e2
    }
  }
}

let activeDataSource: DataSource | null = null
let connecting: Promise<DataSource> | null = null

/**
 * Connect Postgres (or SQLite fallback) once. Safe to call repeatedly.
 * Prefer this at process boot instead of top-level await (Jest CJS cannot parse TLA).
 */
export async function ensureAppDataSource(): Promise<DataSource> {
  if (activeDataSource?.isInitialized) {
    return activeDataSource
  }
  if (!connecting) {
    connecting = connectDataSource()
      .then((ds) => {
        activeDataSource = ds
        return ds
      })
      .catch((error: unknown) => {
        connecting = null
        throw error
      })
  }
  return connecting
}

/** Sync accessor after {@link ensureAppDataSource} (or legacy `initialize()`). */
export function getAppDataSource(): DataSource {
  if (!activeDataSource?.isInitialized) {
    throw new Error('AppDataSource not initialized; await ensureAppDataSource() first')
  }
  return activeDataSource
}

/**
 * Default export: Proxy to the live DataSource after connection.
 * Legacy `await AppDataSource.initialize()` is routed to {@link ensureAppDataSource}.
 */
const AppDataSource = new Proxy({} as DataSource, {
  get(_target, prop, receiver) {
    if (prop === 'then') {
      // Avoid accidental thenable treatment of the proxy.
      return undefined
    }
    if (prop === 'initialize') {
      return () => ensureAppDataSource()
    }
    if (prop === 'isInitialized') {
      return Boolean(activeDataSource?.isInitialized)
    }
    if (prop === 'destroy') {
      return async () => {
        if (activeDataSource?.isInitialized) {
          await activeDataSource.destroy()
        }
        activeDataSource = null
        connecting = null
      }
    }
    const ds = activeDataSource
    if (!ds?.isInitialized) {
      throw new Error(
        `AppDataSource.${String(prop)} used before database connection. Await ensureAppDataSource() at process start.`,
      )
    }
    const value = Reflect.get(ds, prop, receiver)
    return typeof value === 'function' ? value.bind(ds) : value
  },
}) as DataSource

export default AppDataSource
export { AppDataSource }
