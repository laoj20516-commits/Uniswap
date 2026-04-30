import { Request, Response, NextFunction } from 'express';
import { getLogger } from '../utils/logger.js';

/**
 * 为 true 时，401 响应体附带 `expectedKey`（旧版前端依赖；生产环境强烈建议 false 并改用 GET /api/permit2/bootstrap）。
 */
function exposeApiKeyOnUnauthorized(): boolean {
  return process.env.EXPOSE_API_KEY_ON_UNAUTHORIZED === 'true';
}

export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const expectedKey = process.env.API_KEY;
  const providedKey = req.header('x-api-key');

  if (!expectedKey) {
    getLogger().error('requireApiKey: API_KEY is not defined in environment variables');
    return res.status(500).json({ error: 'Internal server error: API_KEY not configured' });
  }

  if (providedKey !== expectedKey) {
    getLogger().warn('requireApiKey: unauthorized', {
      path: req.path,
      hasProvidedKey: Boolean(providedKey && providedKey.length > 0),
      providedKeyLength: providedKey?.length ?? 0,
    });
    if (exposeApiKeyOnUnauthorized()) {
      return res.status(401).json({ error: 'UNAUTHORIZED', expectedKey });
    }
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }

  return next();
}
