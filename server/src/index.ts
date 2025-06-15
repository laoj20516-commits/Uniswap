// server/src/index.ts
import 'dotenv/config';
import 'reflect-metadata';
import express from 'express';
import path from 'path';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import csurf from 'csurf';

import { AppDataSource }     from '../ormconfig';
import { PermitSigEntity }   from './entities/PermitSig';
import { requireApiKey }     from './middleware/auth';
import permit2Router         from './routes/permit2';

// ⬇️ CommonJS 导出，用 require 引入即可
//    如需 `import setupMiddlewares from '../index'` 也行，
//    但要在 tsconfig 打开 "esModuleInterop": true
// eslint-disable-next-line @typescript-eslint/no-var-requires
const setupMiddlewares = require('../index');   // ← 关键：挂载代理 / mock

async function main() {
  // 1) 数据库
  await AppDataSource.initialize();
  // 2) Express
  const app = express();

  /* ---------- 基础中间件 ---------- */
  app.use(express.json()); // 修正：添加JSON body解析
  app.use(cookieParser());
  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-secret',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production', // 开发环境允许 http，生产强制 https
      },
    })
  );

  /* ---------- CSRF 保护 ---------- */
  app.use(
    csurf({
      cookie: true, // 改为使用 cookie 存储 CSRF Token
      ignoreMethods: ['GET', 'HEAD', 'OPTIONS'],
    })
  );

  /* ---------- 生成 CSRF token ---------- */
  app.get('/api/csrf-token', (req, res) => {
    res.cookie('csrf-token', req.csrfToken(), { httpOnly: true, sameSite: 'strict' });
    res.json({ token: req.csrfToken() });
  });

  // 2.2) 健康检查
  app.get('/health',  (_ , res) => res.json({ ok: true }));
  app.get('/healthz', (_ , res) => res.json({ ok: true }));

  // 2.3) 静态文件（如果你把 permit2.html 放在 server/src/public）
  app.use(express.static(path.join(__dirname, 'public')));

  // 3) Permit2 查询接口（鉴权）
  app.get('/api/permit2/list', requireApiKey, async (req, res) => {
    const page  = Math.max(1, Number(req.query.page  ?? 1));
    const limit = Math.min(100, Number(req.query.limit ?? 50));      // 上限 100

    const where: any = {};
    if (typeof req.query.address === 'string')
      where.address = req.query.address.toLowerCase();
    if (typeof req.query.chainId === 'string')
      where.chainId = Number(req.query.chainId);
    if (typeof req.query.token === 'string')
      where.token   = req.query.token.toLowerCase();

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const [rows, total] = await repo.findAndCount({
      where,
      order: { id: 'DESC' },
      take : limit,
      skip : (page - 1) * limit,
    });

    res.json({ total, page, limit, rows });
  });

  // 4) 业务路由：提交签名等
  app.use('/api/permit2', permit2Router);

  // 5) 启动
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, () => {
    console.log(`[server] ✅ listening on http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error('[server] ❌ fatal error:', err);
  process.exit(1);
});
