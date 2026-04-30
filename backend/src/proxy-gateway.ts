import { Router, type Request, type Response, NextFunction } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import http from 'http';
import type { DocumentNode } from 'graphql';
import tradingApiRouter from './routes/tradingApi/index.js';
import fetch from 'node-fetch';
import { graphQLConfig } from './config/graphql.js';
import apolloClient from './graphql/client.js';

// 可通过 .env.defaults 定制
const UNISWAP_API_BASE = process.env.UNISWAP_API_BASE || 'https://interface.gateway.uniswap.org';
const UNISWAP_API_KEY  = (process.env.UNISWAP_API_KEY || '').trim();
const DOMAIN = process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000';

// 检查本地子图是否可用
async function checkLocalSubgraph(): Promise<boolean> {
  const subgraphUrl = graphQLConfig.UNISWAP_V3_SUBGRAPH_URL;
  console.log('[proxy-gateway] Checking local subgraph availability...');
  console.log('[proxy-gateway] Configured subgraph URL:', subgraphUrl);

  try {
    // 检查子图 URL 是否是本地地址
    const isLocal = subgraphUrl.includes('localhost') ||
                    subgraphUrl.includes('127.0.0.1') ||
                    subgraphUrl.includes('0.0.0.0');

    if (!isLocal) {
      console.log('[proxy-gateway] ⚠️  Subgraph URL is not local (contains remote domain)');
      console.log('[proxy-gateway] 💡 To use local subgraph, set UNISWAP_V3_SUBGRAPH_URL to http://localhost:8000/subgraphs/name/...');
      return false;
    }

    console.log('[proxy-gateway] ✓ Subgraph URL is local, checking health...');

    // 首先检查 Graph Node 是否响应
    try {
      const graphNodeBase = subgraphUrl.replace(/\/subgraphs\/.*$/, '');
      const healthCheck = await fetch(`${graphNodeBase}/graphql`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ _meta { block { number } } }' }),
        signal: AbortSignal.timeout(3000),
      });

      if (!healthCheck.ok) {
        console.warn(`[proxy-gateway] ⚠️  Graph Node responded with status ${healthCheck.status}`);
        if (healthCheck.status === 404) {
          console.warn('[proxy-gateway] 💡 Subgraph endpoint not found. Check if subgraph is deployed.');
        }
      }
    } catch (fetchError) {
      const fetchMsg = fetchError instanceof Error ? fetchError.message : String(fetchError);
      if (fetchMsg.includes('ECONNREFUSED') || fetchMsg.includes('timeout')) {
        console.warn('[proxy-gateway] ✗ Cannot connect to Graph Node');
        console.warn('[proxy-gateway] 💡 Start Graph Node: cd packages/uniswap-v3-subgraph && docker-compose up -d');
        return false;
      }
    }

    // 尝试查询子图健康状态（增加超时时间并添加重试机制）
    let result: any;
    let lastError: Error | null = null;
    const maxRetries = 3;
    const timeout = 10000; // 增加到 10 秒

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // 子图健康检查：_meta 为 subgraph API 字段，后端 schema 无此字段，故用字符串避免 IDE 按后端 schema 校验
        result = await Promise.race([
          apolloClient.query({
            query: '{ _meta { block { number } } }' as unknown as DocumentNode,
            fetchPolicy: 'network-only',
            errorPolicy: 'all',
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Health check timeout (${timeout}ms)`)), timeout)
          )
        ]) as any;
        break; // 成功则退出循环
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (attempt < maxRetries) {
          console.log(`[proxy-gateway] Health check attempt ${attempt} failed, retrying... (${lastError.message})`);
          await new Promise(resolve => setTimeout(resolve, 2000)); // 等待 2 秒后重试
        }
      }
    }

    if (!result && lastError) {
      throw lastError;
    }

    // 检查是否有错误
    if (result.errors && result.errors.length > 0) {
      const errorMsg = result.errors[0]?.message || 'Unknown error';
      console.warn('[proxy-gateway] ✗ Subgraph query returned errors:', errorMsg);

      // 检测 "deployment does not exist" 错误
      if (errorMsg.includes('deployment') && errorMsg.includes('does not exist')) {
        console.warn('[proxy-gateway] 💡 Subgraph deployment not found. Deploy it now:');
        console.warn('[proxy-gateway]   ');
        console.warn('[proxy-gateway]   1. Ensure Graph Node is running:');
        console.warn('[proxy-gateway]      docker-compose up -d graph-node ipfs postgres');
        console.warn('[proxy-gateway]   ');
        console.warn('[proxy-gateway]   2. Build and deploy subgraph:');
        console.warn('[proxy-gateway]      cd packages/uniswap-v3-subgraph');
        console.warn('[proxy-gateway]      yarn codegen');
        console.warn('[proxy-gateway]      yarn build');
        console.warn('[proxy-gateway]      graph create --node http://localhost:8000 uniswap/uniswap-v3');
        console.warn('[proxy-gateway]      graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v3');
        console.warn('[proxy-gateway]   ');
        console.warn('[proxy-gateway]   Or check existing deployments:');
        console.warn('[proxy-gateway]      curl http://localhost:8000/subgraphs/name/');
        return false;
      }

      // 检测其他 "not found" 错误
      if (errorMsg.includes('subgraph') && (errorMsg.includes('not found') || errorMsg.includes('does not exist'))) {
        console.warn('[proxy-gateway] 💡 Subgraph not found. Possible causes:');
        console.warn('[proxy-gateway]   1. Subgraph not deployed: yarn codegen && yarn build && yarn deploy:local');
        console.warn('[proxy-gateway]   2. Wrong subgraph name (expected: uniswap/uniswap-v3)');
        console.warn('[proxy-gateway]   3. Check deployed subgraphs: curl http://localhost:8000/subgraphs/name/');
      }
      return false;
    }

    const isHealthy = !!result.data?._meta?.block?.number;
    if (isHealthy) {
      const blockNumber = result.data._meta.block.number;
      console.log('[proxy-gateway] ✓ Local subgraph is healthy and available');
      console.log('[proxy-gateway]   Current block:', blockNumber);
      return true;
    } else {
      // 没有错误但也没有数据，可能是子图还在同步或未部署
      console.warn('[proxy-gateway] ⚠️  Subgraph health check returned no data');
      console.warn('[proxy-gateway] 💡 This usually means:');
      console.warn('[proxy-gateway]   1. Subgraph is not deployed yet');
      console.warn('[proxy-gateway]   2. Subgraph is still syncing (check Graph Node logs)');
      console.warn('[proxy-gateway]   3. Subgraph name mismatch');
      console.warn('[proxy-gateway]   Try: curl http://localhost:8000/subgraphs/name/uniswap/uniswap-v3');
      return false;
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.warn('[proxy-gateway] ✗ Local subgraph check failed:', errorMessage);

    // 提供更详细的诊断信息
    if (errorMessage.includes('timeout') || errorMessage.includes('ECONNREFUSED')) {
      console.warn('[proxy-gateway] 💡 Possible causes:');
      console.warn('[proxy-gateway]   1. Graph Node is not running (start with: docker-compose up -d)');
      console.warn('[proxy-gateway]   2. Subgraph is not deployed (deploy with: yarn deploy:local)');
      console.warn('[proxy-gateway]   3. Wrong port (check if Graph Node is on port 8000)');
    } else if (errorMessage.includes('404') || errorMessage.includes('not found')) {
      console.warn('[proxy-gateway] 💡 Subgraph not found at this URL');
      console.warn('[proxy-gateway]   Check if subgraph name matches: uniswap/uniswap-v3');
      console.warn('[proxy-gateway]   Deploy with: graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v3');
    }

    return false;
  }
}

export async function createGatewayProxy(): Promise<Router> {
  // 检查是否强制使用 mock 或本地实现
  if (process.env.MOCK_TRADING === 'true') {
    console.log('[proxy-gateway] MOCK_TRADING enabled, using local implementation (Trading API + quoteService)');
    return tradingApiRouter;
  }

  // 检查是否强制使用本地子图（即使健康检查失败）
  if (process.env.FORCE_LOCAL_SUBGRAPH === 'true') {
    const subgraphUrl = graphQLConfig.UNISWAP_V3_SUBGRAPH_URL;
    const isLocal = subgraphUrl.includes('localhost') ||
                    subgraphUrl.includes('127.0.0.1') ||
                    subgraphUrl.includes('0.0.0.0');
    if (isLocal) {
      console.log('[proxy-gateway] FORCE_LOCAL_SUBGRAPH enabled, using local implementation (Trading API + quoteService)');
      console.log('[proxy-gateway] Subgraph URL:', subgraphUrl);
      return tradingApiRouter;
    }
  }

  // 优先检查本地子图是否可用
  const localSubgraphAvailable = await checkLocalSubgraph();
  if (localSubgraphAvailable) {
    console.log('[proxy-gateway] Using local subgraph implementation (fully local, Trading API + quoteService)');
    console.log('[proxy-gateway] Subgraph URL:', graphQLConfig.UNISWAP_V3_SUBGRAPH_URL);
    return tradingApiRouter;
  }

  // 本地子图不可用，回退到远程 API
  console.log('[proxy-gateway] ⚠️  Local subgraph not available, falling back to remote API');
  console.log('[proxy-gateway] 📡 Remote API:', UNISWAP_API_BASE);
  console.log('[proxy-gateway] 💡 To enable local subgraph:');
  console.log('[proxy-gateway]   1. Start services: docker-compose up -d graph-node ipfs postgres');
  console.log('[proxy-gateway]   2. Deploy subgraph:');
  console.log('[proxy-gateway]      cd packages/uniswap-v3-subgraph');
  console.log('[proxy-gateway]      yarn codegen && yarn build');
  console.log('[proxy-gateway]      graph create --node http://localhost:8000 uniswap/uniswap-v3');
  console.log('[proxy-gateway]      graph deploy --node http://localhost:8000 --ipfs http://localhost:5001 uniswap/uniswap-v3');

  // 检查目标 API 是否需要 API Key
  let needMock = false;
  try {
    // 尝试访问一个简单的端点来检测 API 是否可用
    const testUrl = `${UNISWAP_API_BASE}/v1/swappable_tokens?tokenIn=0x0000000000000000000000000000000000000000&tokenInChainId=1`;
    const res = await fetch(testUrl, {
      method: 'GET',
      headers: {
        'User-Agent': `Uniswap-Proxy/1.0 (+${DOMAIN})`,
        ...(UNISWAP_API_KEY ? { 'Authorization': `Bearer ${UNISWAP_API_KEY}` } : {})
      },
      timeout: 10000, // 增加到 10 秒
    });

    if (res.status === 401 || res.status === 403) {
      needMock = true;
      console.warn('[proxy-gateway] Upstream API requires API Key, fallback to local implementation.');
      console.warn('[proxy-gateway] Please set UNISWAP_API_KEY in .env to use remote API, or use local subgraph');
    } else if (res.status === 409) {
      // 409 Conflict - 可能是速率限制或资源冲突，回退到本地实现
      needMock = true;
      console.warn('[proxy-gateway] Upstream API returned 409 (Conflict). This may indicate:');
      console.warn('[proxy-gateway] - Rate limiting or quota exceeded');
      console.warn('[proxy-gateway] - Resource conflict');
      console.warn('[proxy-gateway] - Missing or invalid API Key');
      if (!UNISWAP_API_KEY) {
        console.warn('[proxy-gateway] Consider setting UNISWAP_API_KEY in .env, or use local subgraph');
      }
      console.warn('[proxy-gateway] Falling back to local implementation...');
    } else if (!res.ok && res.status !== 404) {
      // 404 可能是正常的（端点不存在），但其他错误可能表示需要 API Key
      console.warn(`[proxy-gateway] Upstream API returned ${res.status}, but continuing...`);
      if (!UNISWAP_API_KEY && (res.status >= 400 && res.status < 500)) {
        console.warn('[proxy-gateway] Consider setting UNISWAP_API_KEY in .env.defaults if issues persist, or use local subgraph');
      }
    }
  } catch (e: unknown) {
    if (e instanceof Error) {
      // 网络错误或超时，但不一定需要 mock
      // 可能是临时网络问题，继续尝试使用真实 API
      console.warn('[proxy-gateway] Upstream API test failed, but will try to use real API:', e.message);
      console.warn('[proxy-gateway] If requests fail, they will be handled by error handler');
      console.warn('[proxy-gateway] Consider using local subgraph for better reliability');
    } else {
      console.warn('[proxy-gateway] Upstream API test failed:', String(e));
    }
    // 不设置 needMock = true，允许继续尝试使用真实 API
  }

  if (needMock) {
    console.log('[proxy-gateway] Using local implementation as fallback (Trading API + quoteService)');
    return tradingApiRouter;
  }

  // 创建一个混合路由器：先尝试代理，如果返回 409 则回退到本地实现
  const router = Router();

  // 添加一个中间件来捕获 409 错误并回退到本地实现
  router.use((req: Request, res: Response, next: NextFunction) => {
    // 保存原始 end 方法
    const originalEnd = res.end.bind(res);
    let hasHandled = false;

    // 拦截响应结束
    const wrappedEnd = function(chunk?: any, encoding?: any, cb?: any) {
      if (!hasHandled && res.statusCode === 409) {
        hasHandled = true;
        console.warn(`[proxy-gateway] Received 409 for ${req.path}, falling back to local implementation`);
        // 清除已发送的响应头
        res.statusCode = 200;
        res.removeHeader('content-length');
        res.removeHeader('content-type');
        // 重新路由到本地实现
        tradingApiRouter(req, res, next);
        return res;
      }
      return originalEnd(chunk, encoding, cb);
    };

    res.end = wrappedEnd as unknown as typeof res.end;
    return next();
  });

  // 添加前置中间件，排除 Trading API 路由和 /coingecko-tokenlist 路径
  // 注意：只排除 Trading API 的特定路由，不排除其他 /v1/* 路径（如 /v1/statsig-proxy）
  router.use((req: Request, _res: Response, next: NextFunction) => {
    // Trading API 路由列表（由 tradingApiRouter 处理）
    const tradingApiRoutes = [
      '/v1/quote',
      '/v1/swappable_tokens',
      '/v1/indicative_quote',
      '/v1/limit_order_quote',
      '/v1/check_approval',
      '/v1/swap',
      '/v1/swap_5792',
      '/v1/swap_7702',
      '/v1/order',
      '/v1/orders',
      '/v1/swaps',
      '/v1/lp/create',
      '/v1/lp/increase',
      '/v1/lp/decrease',
      '/v1/lp/claim',
      '/v1/lp/approve',
      '/v1/lp/migrate',
      '/v1/lp/claim_rewards',
      '/v1/wallet/check_delegation',
      '/v1/wallet/encode_7702',
    ]

    // 如果请求是 Trading API 路由或 /coingecko-tokenlist，跳过代理，让其他路由处理
    if (tradingApiRoutes.some(route => req.path.startsWith(route)) || req.path === '/coingecko-tokenlist') {
      return next('route') // 跳过当前路由组，继续匹配下一个
    }
    return next() // 继续到代理中间件
  })

  // 添加代理中间件
  router.use(
    createProxyMiddleware({
      target: UNISWAP_API_BASE,
      changeOrigin: true,
      pathRewrite: { '^/api/proxy': '' },
      timeout: 15_000,
      proxyTimeout: 15_000,
      // Note: 'onProxyReq' is not a valid property for the type expected by http-proxy-middleware v3+ with Express.
      // Instead, use 'on' to hook into proxyReq event (per https://github.com/chimurai/http-proxy-middleware#options).
      on: {
        proxyReq: (proxyReq: http.ClientRequest, _req: Request, _res: Response) => {
          if (UNISWAP_API_KEY) {
            proxyReq.setHeader('Authorization', `Bearer ${UNISWAP_API_KEY}`);
          }
          proxyReq.setHeader('User-Agent', `Uniswap-Proxy/1.0 (+${DOMAIN})`);
        },
        proxyRes: (proxyRes: http.IncomingMessage, req: Request, res: Response) => {
          // 如果远程 API 返回 409，回退到本地实现
          if (proxyRes.statusCode === 409) {
            console.warn(`[proxy-gateway] Received 409 for ${req.path}, falling back to local implementation`);
            // 阻止代理响应
            proxyRes.destroy();
            // 清除响应状态
            res.statusCode = 200;
            // 重新路由到本地实现
            return tradingApiRouter(req, res, () => {});
          }
          return undefined;
        },
        error: (err: Error, req: Request, res: Response) => {
          if (!res.headersSent) {
            console.warn(`[proxy-gateway] Proxy error for ${req.path}, falling back to local implementation:`, err.message);
            return tradingApiRouter(req, res, () => {});
          }
          return undefined;
        }
      }
    } as any)
  );

  return router;
}
