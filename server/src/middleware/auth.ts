import { Request, Response, NextFunction } from 'express';

export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const expectedKey = process.env.API_KEY;
  const providedKey = req.header('x-api-key');

  if (!expectedKey) {
    console.error('[requireApiKey] Fatal error: API_KEY is not defined in environment variables');
    return res.status(500).json({ error: 'Internal server error: API_KEY not configured' });
  }

  if (providedKey !== expectedKey) {
    console.error('[requireApiKey] Unauthorized access:', {
      providedKey,
      expectedKey,
    });
    return res.status(401).json({ error: 'UNAUTHORIZED', expectedKey });
  }

  next();
}
