import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

// 通用限流配置
export const generalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs, // 15分钟
  max: config.rateLimit.maxRequests, // 限制每个IP 15分钟内最多100个请求
  message: {
    success: false,
    error: 'Too many requests, please try again later.',
    retryAfter: Math.ceil(config.rateLimit.windowMs / 1000),
  },
  standardHeaders: true, // 返回 `RateLimit-*` 头
  legacyHeaders: false, // 禁用 `X-RateLimit-*` 头
  handler: (_req, res) => {
    return res.status(429).json({
      success: false,
      error: 'Too many requests, please try again later.',
      retryAfter: Math.ceil(config.rateLimit.windowMs / 1000),
    });
  },
});

// API 限流（更严格）
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 50, // 限制每个IP 15分钟内最多50个API请求
  message: {
    success: false,
    error: 'API rate limit exceeded, please try again later.',
    retryAfter: 900,
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // 跳过健康检查和指标端点
    return req.path === '/health' || req.path === '/healthz' || req.path === '/metrics';
  },
});

// 登录限流（防止暴力破解）
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 5, // 限制每个IP 15分钟内最多5次登录尝试
  message: {
    success: false,
    error: 'Too many login attempts, please try again later.',
    retryAfter: 900,
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// 代理限流（防止滥用外部API）
export const proxyLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟
  max: 30, // 限制每个IP 1分钟内最多30个代理请求
  message: {
    success: false,
    error: 'Proxy rate limit exceeded, please try again later.',
    retryAfter: 60,
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// 静态文件限流（防止资源滥用）
export const staticLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟
  max: 100, // 限制每个IP 1分钟内最多100个静态文件请求
  message: {
    success: false,
    error: 'Static file rate limit exceeded, please try again later.',
    retryAfter: 60,
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // 跳过小文件（如 favicon）
    return req.path.includes('favicon') || req.path.includes('robots.txt');
  },
});

// 白名单IP（跳过限流）
const whitelistIPs = [
  '127.0.0.1',
  '::1',
  'localhost',
  // 可以添加更多白名单IP
];

// 创建白名单限流中间件
export const createWhitelistLimiter = (limiter: any) => {
  return (req: any, res: any, next: any) => {
    const clientIP = req.ip || req.connection.remoteAddress;

    // 检查是否在白名单中
    if (whitelistIPs.includes(clientIP)) {
      return next();
    }

    // 应用限流
    return limiter(req, res, next);
  };
};

// 导出带白名单的限流器
export const whitelistedGeneralLimiter = createWhitelistLimiter(generalLimiter);
export const whitelistedApiLimiter = createWhitelistLimiter(apiLimiter);
export const whitelistedProxyLimiter = createWhitelistLimiter(proxyLimiter);
