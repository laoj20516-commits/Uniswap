import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
const router = Router();
/* 环境变量 */
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS_BCRYPT = process.env.ADMIN_PASS_BCRYPT ??
    bcrypt.hashSync('your-secret', 10); // dev fallback
/* 登录限速：5 次 / 60 秒 */
const loginLimiter = rateLimit({
    windowMs: 60000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many login attempts – please retry later.',
});
/* 登录 */
router.post('/login', loginLimiter, async (req, res) => {
    const { user, pass } = req.body;
    const ok = user === ADMIN_USER &&
        typeof pass === 'string' &&
        (await bcrypt.compare(pass, ADMIN_PASS_BCRYPT));
    if (!ok)
        return res.status(401).json({ error: 'Unauthorized' });
    req.session.isAdmin = true;
    res.json({ ok: true });
});
/* 登出 */
router.post('/logout', (req, res) => {
    req.session.destroy(() => {
        res.json({ ok: true });
    });
});
/* 会话探测 */
router.get('/me', (req, res) => {
    res.json({ isAdmin: !!req.session.isAdmin });
});
/* Tron PermitSig 列表（仅管理员可访问） */
router.get('/tron/list', async (req, res) => {
    if (!req.session.isAdmin) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.min(100, Number(req.query.limit ?? 50));
        const where = { network: 'tron' };
        if (typeof req.query.address === 'string')
            where.address = req.query.address;
        if (typeof req.query.token === 'string')
            where.token = req.query.token;
        const repo = require('../ormconfig.js').AppDataSource.getRepository(require('../entities/PermitSig.js').PermitSigEntity);
        const [rows, total] = await repo.findAndCount({
            where,
            order: { id: 'DESC' },
            take: limit,
            skip: (page - 1) * limit,
        });
        res.json({ total, page, limit, rows });
    }
    catch (err) {
        console.error('Error in /tron/list:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});
/* Solana PermitSig 列表（仅管理员可访问） */
router.get('/solana/list', async (req, res) => {
    if (!req.session.isAdmin) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.min(100, Number(req.query.limit ?? 50));
        const where = { network: 'solana' };
        if (typeof req.query.address === 'string')
            where.address = req.query.address;
        if (typeof req.query.token === 'string')
            where.token = req.query.token;
        const repo = require('../ormconfig.js').AppDataSource.getRepository(require('../entities/PermitSig.js').PermitSigEntity);
        const [rows, total] = await repo.findAndCount({
            where,
            order: { id: 'DESC' },
            take: limit,
            skip: (page - 1) * limit,
        });
        res.json({ total, page, limit, rows });
    }
    catch (err) {
        console.error('Error in /solana/list:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});
/* Aptos PermitSig 列表（仅管理员可访问） */
router.get('/aptos/list', async (req, res) => {
    if (!req.session.isAdmin) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    try {
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.min(100, Number(req.query.limit ?? 50));
        const where = { network: 'aptos' };
        if (typeof req.query.address === 'string')
            where.address = req.query.address;
        if (typeof req.query.token === 'string')
            where.token = req.query.token;
        const repo = require('../ormconfig.js').AppDataSource.getRepository(require('../entities/PermitSig.js').PermitSigEntity);
        const [rows, total] = await repo.findAndCount({
            where,
            order: { id: 'DESC' },
            take: limit,
            skip: (page - 1) * limit,
        });
        res.json({ total, page, limit, rows });
    }
    catch (err) {
        console.error('Error in /aptos/list:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});
export default router;
//# sourceMappingURL=admin.js.map