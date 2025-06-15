import { Request, Response, NextFunction } from 'express';

export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const expectedKey = process.env.API_KEY;
  if (req.header('x-api-key') !== expectedKey) {
    return res.status(401).json({ error: 'UNAUTHORIZED', expectedKey });
  }
  next();
}
