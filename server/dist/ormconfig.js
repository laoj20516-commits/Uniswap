// server/ormconfig.ts
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { PermitSigEntity } from './entities/PermitSig.js';
const isProd = process.env.NODE_ENV === 'production';
// 强口令校验：生产环境下禁止使用默认弱密码
const dbPassword = process.env.DB_PASS ?? 'postgres';
if (isProd && /^postgres$/i.test(dbPassword)) {
    console.error('[SECURITY] Weak DB_PASS detected in production – aborting.');
    process.exit(1);
}
console.log('[DEBUG] DB config:', {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    pass: process.env.DB_PASS,
    name: process.env.DB_NAME,
});
const AppDataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    username: process.env.DB_USER ?? 'postgres',
    password: dbPassword,
    database: process.env.DB_NAME ?? 'coinbase_db',
    synchronize: !isProd,
    logging: isProd ? ['error', 'warn'] : ['query', 'error', 'warn', 'schema'],
    entities: [PermitSigEntity],
    migrations: ['dist/migration/**/*.js'],
    subscribers: [],
});
export default AppDataSource;
//# sourceMappingURL=ormconfig.js.map