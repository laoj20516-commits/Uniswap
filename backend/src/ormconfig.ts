// server/ormconfig.ts — 仅从 monorepo 根 .env.defaults 加载（loadRepoEnvDefaultsOnce 幂等）
// 开发环境：PostgreSQL 不可用时自动回退到 SQLite（better-sqlite3），便于 `yarn dev` 零本机 Postgres。
import fs from 'fs'
import path from 'path'
import { loadRepoEnvDefaultsOnce } from './config/loadRepoEnvDefaults.js'
import { DataSource } from 'typeorm'
import { PermitSigEntity } from './entities/PermitSig.js'
import { TransactionEntity } from './entities/Transaction.js'
import { getLogger } from './utils/logger.js'
import { getBackendRootDir } from './utils/runtimePaths.js'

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

function buildPostgresDataSource(): DataSource {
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
    synchronize: true,
    logging: ['error', 'warn'],
    entities,
  })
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
  if (!isProd && process.env.BACKEND_FORCE_SQLITE === 'true') {
    const sql = buildSqliteDevDataSource()
    await sql.initialize()
    getLogger().info('Database connected (SQLite: BACKEND_FORCE_SQLITE=true)', {
      database: (sql.options as { database?: string }).database,
    })
    return sql
  }

  const pg = buildPostgresDataSource()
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
      await sql.initialize()
      getLogger().info('Database connected (SQLite dev fallback)', {
        database: (sql.options as { database?: string }).database,
      })
      return sql
    } catch (e2: unknown) {
      const msg = e2 instanceof Error ? e2.message : String(e2)
      getLogger().error('SQLite fallback failed — install Postgres or fix permissions on backend/data/', {
        error: msg,
        stack: e2 instanceof Error ? e2.stack : undefined,
      })
      process.exit(1)
      throw e2
    }
  }
}

const AppDataSource = await connectDataSource()
export default AppDataSource
export { AppDataSource }
