import 'dotenv/config';
import 'reflect-metadata';
import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import helmet from 'helmet';
import morgan from 'morgan';
import csurf from 'csurf';
import csp from '../../apps/web/public/csp.json' with { type: 'json' };
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import cors from 'cors';
import { AppDataSource } from './ormconfig.js';
import { requireApiKey } from './middleware/auth.js';
import permit2Router from './routes/permit2.js';
import adminRouter from './routes/admin.js';
import { createGatewayProxy } from './proxy-gateway.js';
import { mockTradingApi } from './routes/mockTradingApi.js';
import { setupGracefulShutdown } from './utils/graceful.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
async function main() {
    // Initialize database
    await AppDataSource.initialize();
    console.log('[server] DB connected');
    const app = express();
    // Security and logging
    app.use(helmet({
        contentSecurityPolicy: { directives: csp }
    }));
    if (process.env.NODE_ENV !== 'production') {
        app.use(morgan('dev'));
    }
    app.use(express.json());
    app.use(cookieParser());
    app.use(session({
        secret: process.env.SESSION_SECRET || 'dev-secret',
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', // 生产环境跨域必须为 'none'
            secure: process.env.NODE_ENV === 'production', // 生产环境必须为 true
        },
    }));
    // CORS 必须在 session 之后，允许前端跨域带 cookie 访问
    app.use(cors({
        origin: 'http://localhost:3000',
        credentials: true
    }));
    // 1. 自定义路由优先处理
    app.use('/api/admin', adminRouter);
    // CSRF 相关和 permit2 路由
    const csrfProtect = csurf({ cookie: true, ignoreMethods: ['GET', 'HEAD', 'OPTIONS'] });
    // 确保 /api/csrf-token 路由存在且能返回 { token }
    app.get('/api/csrf-token', csrfProtect, (req, res) => {
        res.json({ token: req.csrfToken() });
    });
    app.use('/api/permit2', cookieParser(), csrfProtect, permit2Router);
    app.get('/api/permit2/list', requireApiKey, async (req, res) => {
        try {
            const page = Math.max(1, Number(req.query.page ?? 1));
            const limit = Math.min(100, Number(req.query.limit ?? 50));
            const where = {};
            if (typeof req.query.address === 'string')
                where.address = req.query.address.toLowerCase();
            if (typeof req.query.chainId === 'string')
                where.chainId = Number(req.query.chainId);
            if (typeof req.query.token === 'string')
                where.token = req.query.token.toLowerCase();
            const repo = AppDataSource.getRepository(require('./entities/PermitSig').PermitSigEntity);
            const [rows, total] = await repo.findAndCount({
                where,
                order: { id: 'DESC' },
                take: limit,
                skip: (page - 1) * limit,
            });
            res.json({ total, page, limit, rows });
        }
        catch (error) {
            console.error('[permit2] Error fetching permit signatures:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    });
    // ----- MOCK or 真网关 -----
    if (process.env.MOCK_TRADING === 'true') {
        console.log('[server] 🔄 MOCK_TRADING enabled — all /api/proxy/* are local');
        app.use('/api/proxy', mockTradingApi);
    }
    else {
        const gatewayProxy = await createGatewayProxy();
        app.use('/api/proxy', gatewayProxy);
    }
    // 3. 健康检查和静态资源
    app.get(['/health', '/healthz'], (_req, res) => res.json({ ok: true }));
    // 兜底：所有未命中的 /api/* 路由都返回标准 JSON 错误，防止 Express 返回 HTML
    app.use('/api', (req, res) => {
        res.status(404).json({ success: false, error: 'API route not found', path: req.originalUrl });
    });
    app.use(express.static(path.join(__dirname, 'public')));
    // Start server
    const port = Number(process.env.PORT) || 4000;
    const server = app.listen(port, () => console.log(`[server] ✅ listening on http://localhost:${port}`));
    // Graceful shutdown
    setupGracefulShutdown(async () => {
        server.close();
        await AppDataSource.destroy();
        console.log('[server] DB closed.');
    });
}
main().catch((err) => {
    console.error('[server] ❌ fatal error:', err);
    // 详细输出错误堆栈
    if (err?.stack) {
        console.error(err.stack);
    }
    process.exit(1);
});
//# sourceMappingURL=index.js.map