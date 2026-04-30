import { Request, Response, NextFunction } from 'express';
import { config } from '../config/env.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';

// 静态文件缓存配置
export const staticCacheMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const path = req.path;

  // HTML 文件不缓存（SPA 路由）
  if (path.endsWith('.html') || path === '/') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return next();
  }

  // JavaScript 和 CSS 文件长期缓存（文件名包含 hash）
  if (path.match(/\.(js|css)$/) && path.includes('static/')) {
    res.setHeader('Cache-Control', `public, max-age=${config.cache.staticTtl}`);
    res.setHeader('ETag', `"${path}-${getCurrentTimestamp()}"`);
    return next();
  }

  // 图片、字体等静态资源长期缓存
  if (path.match(/\.(png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$/)) {
    res.setHeader('Cache-Control', `public, max-age=${config.cache.staticTtl}`);
    res.setHeader('ETag', `"${path}-${getCurrentTimestamp()}"`);
    return next();
  }

  // 其他静态文件短期缓存
  res.setHeader('Cache-Control', 'public, max-age=3600'); // 1小时
  return next();
};

// API 缓存配置
export const apiCacheMiddleware = (ttl: number = config.cache.ttl) => {
  return (req: Request, res: Response, next: NextFunction) => {
    // 只对 GET 请求启用缓存
    if (req.method !== 'GET') {
      return next();
    }

    // 设置缓存头
    res.setHeader('Cache-Control', `public, max-age=${ttl}`);
    res.setHeader('ETag', `"${req.originalUrl}-${getCurrentTimestamp()}"`);

    // 检查 ETag
    const ifNoneMatch = req.get('If-None-Match');
    if (ifNoneMatch && ifNoneMatch === res.getHeader('ETag')) {
      return res.status(304).end();
    }

    return next();
  };
};

// 内存缓存（简单实现）。约定：ttl 参数为秒，内部存储为毫秒；getCurrentTimestamp() 为毫秒。
const memoryCache = new Map<string, { data: any; timestamp: number; ttlMs: number }>();

export const memoryCacheMiddleware = (ttlSeconds: number = config.cache.ttl) => {
  const ttlMs = ttlSeconds * 1000;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') {
      return next();
    }

    const key = `${req.method}:${req.originalUrl}`;
    const cached = memoryCache.get(key);

    if (cached && getCurrentTimestamp() - cached.timestamp < cached.ttlMs) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached.data);
    }

    const originalSend = res.json;
    res.json = function(data: any) {
      memoryCache.set(key, {
        data,
        timestamp: getCurrentTimestamp(),
        ttlMs,
      });
      res.setHeader('X-Cache', 'MISS');
      return originalSend.call(this, data);
    };

    return next();
  };
};

// 清理过期缓存（timestamp 与 ttlMs 均为毫秒）
export const cleanupCache = () => {
  const now = getCurrentTimestamp();
  for (const [key, value] of memoryCache.entries()) {
    if (now - value.timestamp > value.ttlMs) {
      memoryCache.delete(key);
    }
  }
};

// 定期清理缓存（每小时）；测试环境不启动，避免 Jest worker 无法退出
if (process.env.NODE_ENV !== 'test') {
  setInterval(cleanupCache, 60 * 60 * 1000);
}

// 导出缓存大小
export const getCacheSize = () => memoryCache.size;
