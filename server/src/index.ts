import 'dotenv/config';
import 'reflect-metadata';
import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import helmet from 'helmet';
import morgan from 'morgan';
import csurf from 'csurf';

import { AppDataSource } from '../ormconfig';
import { requireApiKey } from './middleware/auth';
import permit2Router from './routes/permit2';
import adminRouter from './routes/admin';
import { gatewayProxy } from './proxy-gateway';
import { setupGracefulShutdown } from './utils/graceful';

async function main() {
  // Initialize database
  await AppDataSource.initialize();
  console.log('[server] DB connected');

  const app = express();

  // Security and logging
  app.use(helmet());
  if (process.env.NODE_ENV !== 'production') {
    app.use(morgan('dev'));
  }
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-secret',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      },
    })
  );

  // 1. 自定义路由优先处理
  app.use('/api/admin', adminRouter);

  // CSRF 相关和 permit2 路由
  const csrfProtect = csurf({ cookie: true, ignoreMethods: ['GET', 'HEAD', 'OPTIONS'] });
  app.get(
    '/api/csrf-token',
    cookieParser(),
    csrfProtect,
    (req, res) => {
      res.cookie('csrf-token', req.csrfToken(), { httpOnly: true, sameSite: 'strict' });
      res.json({ token: req.csrfToken() });
    }
  );
  app.use('/api/permit2', cookieParser(), csrfProtect, permit2Router);
  app.get('/api/permit2/list', requireApiKey, async (req, res) => {
    // TODO: Implement listing logic
    res.status(501).json({ error: 'Not implemented' });
  });

  // 2. 兜底代理，自动转发所有未被自定义路由处理的 /api/*
  app.use('/api', gatewayProxy);

  // 3. 健康检查和静态资源
  app.get(['/health', '/healthz'], (_req, res) => res.json({ ok: true }));
  app.use(express.static(path.join(__dirname, 'public')));

  // Start server
  const port = Number(process.env.PORT) || 4000;
  const server = app.listen(port, () =>
    console.log(`[server] ✅ listening on http://localhost:${port}`)
  );

  // Graceful shutdown
  setupGracefulShutdown(async () => {
    server.close();
    await AppDataSource.destroy();
    console.log('[server] DB closed.');
  });
}

main().catch((err) => {
  console.error('[server] ❌ fatal error:', err);
  process.exit(1);
});
