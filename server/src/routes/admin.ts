import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';

declare module 'express-session' {
  interface SessionData {
    isAdmin?: boolean;
  }
}

const router = Router();

/* 环境变量 */
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS_BCRYPT =
  process.env.ADMIN_PASS_BCRYPT ??
  bcrypt.hashSync('your-secret', 10); // dev fallback

/* 登录限速：5 次 / 60 秒 */
const loginLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many login attempts – please retry later.',
});

/* 登录 */
router.post('/login', loginLimiter, async (req, res) => {
  const { user, pass } = req.body as { user?: string; pass?: string };

  const ok =
    user === ADMIN_USER &&
    typeof pass === 'string' &&
    (await bcrypt.compare(pass, ADMIN_PASS_BCRYPT));

  if (!ok) return res.status(401).json({ error: 'Unauthorized' });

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

export default router;
