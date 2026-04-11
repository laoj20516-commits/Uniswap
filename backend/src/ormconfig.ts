// server/ormconfig.ts — 与 index.ts 一致：仅从 monorepo 根 .env.defaults 加载（loadRepoEnvDefaultsOnce 幂等）
import { loadRepoEnvDefaultsOnce } from './config/loadRepoEnvDefaults.js'
import { DataSource } from 'typeorm'
import { PermitSigEntity } from './entities/PermitSig.js'
import { TransactionEntity } from './entities/Transaction.js'
import { getLogger } from './utils/logger.js'

loadRepoEnvDefaultsOnce()

const isProd = process.env.NODE_ENV === 'production';

// 强口令校验：生产环境下禁止使用默认弱密码
const dbPassword = process.env.DB_PASS ?? 'postgres';
if (isProd && /^postgres$/i.test(dbPassword)) {
  getLogger().error('Weak DB_PASS detected in production – aborting', {
    error: 'SECURITY_VIOLATION',
    environment: 'production',
    weakPassword: 'postgres'
  });
  process.exit(1);
}

getLogger().debug('DB config', {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  pass: process.env.DB_PASS ? '***' : undefined, // 隐藏密码
  name: process.env.DB_NAME,
  isProd,
});

const AppDataSource = new DataSource({
  type: 'postgres',
  host:     process.env.DB_HOST ?? 'localhost',
  port:     Number(process.env.DB_PORT) || 5432,
  username: process.env.DB_USER ?? 'postgres',
  password: dbPassword,
  database: process.env.DB_NAME ?? 'coinbase_db',

  synchronize: !isProd,
  logging:      ['error', 'warn'], // 统一日志级别，避免查询日志混乱

  entities:    [PermitSigEntity, TransactionEntity],
  migrations:  ['dist/migration/**/*.js'],
  subscribers: [],
});

// 添加连接错误处理
AppDataSource.initialize()
  .then(() => {
    getLogger().info('Database connected successfully', {
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      environment: process.env.NODE_ENV || 'development'
    });
  })
  .catch(async (error) => {
    // 处理索引不存在的错误（可能是列名变更导致的）
    if (error.message && error.message.includes('不存在') && error.message.includes('IDX_')) {
      getLogger().warn('Index sync warning (expected during column name changes)', {
        error: error.message,
        suggestion: 'This is usually safe to ignore if synchronize is enabled'
      });

      // 尝试修复：查询并清理不存在的索引引用
      try {
        if (AppDataSource.isInitialized) {
          // 如果已经初始化，尝试继续
          return;
        }

        // 重新尝试初始化（可能会跳过不存在的索引）
        await AppDataSource.initialize();
        getLogger().info('Database reconnected after index sync issue');
        return;
      } catch (retryError: unknown) {
        getLogger().error('Failed to recover from index sync error', {
          error: retryError instanceof Error ? retryError.message : String(retryError)
        });
      }
    }

    getLogger().error('Database connection failed', {
      error: error instanceof Error ? error.message : String(error),
      code: error.code,
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432
    });

    if (error.code === '28P01') {
      getLogger().error('Password authentication failed', {
        error: 'AUTH_FAILED',
        suggestion: 'Please check DB_PASS environment variable',
        hint: 'Try setting: DB_PASS=your_actual_password'
      });
    }
    process.exit(1);
  });

export default AppDataSource;
