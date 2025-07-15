// server/ormconfig.ts
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { PermitSigEntity } from './entities/PermitSig.js';
import { TransactionEntity } from './entities/Transaction.js';
import logger from './utils/logger.js';

const isProd = process.env.NODE_ENV === 'production';

// 强口令校验：生产环境下禁止使用默认弱密码
const dbPassword = process.env.DB_PASS ?? 'postgres';
if (isProd && /^postgres$/i.test(dbPassword)) {
  logger.error('Weak DB_PASS detected in production – aborting', { 
    error: 'SECURITY_VIOLATION',
    environment: 'production',
    weakPassword: 'postgres'
  });
  process.exit(1);
}

logger.debug('DB config', {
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
    logger.info('Database connected successfully', {
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      environment: process.env.NODE_ENV || 'development'
    });
  })
  .catch((error) => {
    logger.error('Database connection failed', {
      error: error.message,
      code: error.code,
      database: process.env.DB_NAME ?? 'coinbase_db',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT) || 5432
    });
    
    if (error.code === '28P01') {
      logger.error('Password authentication failed', {
        error: 'AUTH_FAILED',
        suggestion: 'Please check DB_PASS environment variable',
        hint: 'Try setting: DB_PASS=your_actual_password'
      });
    }
    process.exit(1);
  });

export default AppDataSource;
