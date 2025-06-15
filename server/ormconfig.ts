import { DataSource } from 'typeorm';
import { PermitSigEntity } from './src/entities/PermitSig';

const isProd = process.env.NODE_ENV === 'production';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  username: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASS || 'Wa&168168168',
  database: process.env.DB_NAME || 'coinbase_db',
  synchronize: !isProd, // 生产环境关闭，开发环境开启
  logging: isProd ? ['error', 'warn'] : ['query', 'error', 'warn', 'schema'], // 生产环境精简日志，开发详细
  entities: [PermitSigEntity],
  migrations: ['src/migration/**/*.ts'], // 只扫描源码迁移
  subscribers: [],
});
