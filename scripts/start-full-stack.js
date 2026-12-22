#!/usr/bin/env node

/**
 * 全栈启动脚本（支持热更新）
 * - 后端：yarn dev → nodemon 监听 backend/src 下 .ts 变更并自动重启
 * - 前端：yarn start → craco 自带 Fast Refresh，改代码后页面不刷新即可生效
 * 使用：yarn start:fullstack 或 yarn dev
 *
 * Statsig：REACT_APP_STATSIG_DISABLED=false 时，后端暴露 GET /v1/statsig-proxy/health；
 * 前端 dev server 将 http://localhost:3000/v1/statsig-proxy 代理到 4000（apps/web/src/setupProxy.js）。
 *
 * 后端子进程的 AUTO_START_LOCAL_RPC_CHAIN：优先当前 shell 已 export 的值，否则与仓库根 `.env.defaults` 一致，若文件中亦无则默认为 true。
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');

/** 子进程默认 `NODE_ENV=development`（根 `.env.defaults` 不再写入 NODE_ENV，见该文件顶部说明）。 */
function withDefaultDevNodeEnv(env) {
  const e = { ...env }
  if (e.NODE_ENV === undefined || e.NODE_ENV === '') {
    e.NODE_ENV = 'development'
  }
  return e
}

/**
 * 从仓库根 `.env.defaults` 读取单行 KEY=value（忽略 # 注释行），与后端 dotenv 语义对齐。
 * @param {string} key
 * @returns {string | undefined}
 */
function readEnvDefaultsValue(key) {
  try {
    const filePath = path.join(REPO_ROOT, '.env.defaults');
    if (!fs.existsSync(filePath)) return undefined;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      if (k !== key) continue;
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      return val;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

// 配置选项
const CONFIG = {
  // 服务端口
  PORTS: {
    GRAPH_NODE: 8000,
    BACKEND: 4000,
    FRONTEND: 3000,
  },
  
  // 启动命令（后端用 dev 以启用 nodemon 热更新，前端 start 自带 Fast Refresh）
  COMMANDS: {
    GRAPH_NODE: 'docker-compose up -d',
    BACKEND: 'cd backend && yarn dev',
    FRONTEND: 'cd apps/web && yarn start',
  },
  
  // 健康检查 URL
  HEALTH_CHECKS: {
    GRAPH_NODE: 'http://localhost:8000/subgraphs/name/laotl5342/uniswap-v3-local',
    /** 主 Express 根健康检查（/api/stats 仅 worker dashboard，主服务用 /health） */
    BACKEND: 'http://localhost:4000/health',
    /** 本地 Statsig 实现（backend/src/routes/statsig.ts） */
    STATSIG_PROXY: 'http://localhost:4000/v1/statsig-proxy/health',
    FRONTEND: 'http://localhost:3000',
  },
};

/**
 * 检查端口是否可用
 */
function checkPort(port) {
  return new Promise((resolve) => {
    const net = require('net');
    const server = net.createServer();
    
    server.listen(port, () => {
      server.close();
      resolve(true);
    });
    
    server.on('error', () => {
      resolve(false);
    });
  });
}

/**
 * 等待服务启动
 */
function waitForService(url, serviceName, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const http = require('http');
    const https = require('https');
    
    function check() {
      const isHttps = url.startsWith('https');
      const client = isHttps ? https : http;
      
      client.get(url, (res) => {
        console.log(`✅ ${serviceName} 已启动 (${res.statusCode})`);
        resolve();
      }).on('error', (err) => {
        if (Date.now() - startTime > timeout) {
          reject(new Error(`${serviceName} 启动超时: ${err.message}`));
          return;
        }
        
        console.log(`⏳ 等待 ${serviceName} 启动...`);
        setTimeout(check, 2000);
      });
    }
    
    check();
  });
}

/**
 * 前端代理链路 smoke：`/v1/statsig-proxy/health` 需经 3000 转发到 backend。
 */
async function checkFrontendStatsigProxySmoke() {
  const frontendProxyHealth = `http://localhost:${CONFIG.PORTS.FRONTEND}/v1/statsig-proxy/health`
  try {
    await waitForService(frontendProxyHealth, 'Statsig 前端代理 smoke', 15000)
    console.log('✅ Statsig proxy OK')
  } catch (error) {
    console.error('❌ Statsig proxy FAIL')
    throw new Error(
      `Statsig 前端代理链路异常: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

/**
 * GraphQL：POST 经 3000（setupProxy）→ 4000，与浏览器 Apollo HttpLink 一致；避免首屏在代理未就绪时刷红。
 */
async function waitForGraphqlProxyPost(timeoutMs = 120000) {
  const url = `http://127.0.0.1:${CONFIG.PORTS.FRONTEND}/v1/graphql`
  const body = JSON.stringify({ query: '{ __typename }' })
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        console.log('✅ GraphQL 前端代理 POST smoke 通过')
        return
      }
    } catch {
      // 编译中或代理未挂好：继续轮询
    }
    console.log('⏳ 等待 GraphQL 经 3000 代理（POST /v1/graphql）就绪…')
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error(
    `GraphQL 前端代理 POST 超时（${timeoutMs}ms）。请确认 apps/web 已编译完成且 backend:${CONFIG.PORTS.BACKEND} 正常；可单独运行 yarn graphql:dev-smoke`,
  )
}

/**
 * 执行 docker compose pull（拉取镜像），失败时重试一次
 */
function runDockerComposePull() {
  return new Promise((resolve, reject) => {
    const child = spawn('docker-compose', ['pull'], {
      stdio: 'inherit',
      shell: true
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`docker compose pull 退出码: ${code}`));
    });
  });
}

/**
 * 启动 Graph Node（可选 pull 再 up；pull 失败时重试并提示镜像加速或跳过拉取）
 */
async function startGraphNode() {
  const skipPull = process.env.SKIP_DOCKER_PULL === '1' || process.env.SKIP_DOCKER_PULL === 'true' || process.env.DOCKER_SKIP_PULL === '1';
  if (!skipPull) {
    console.log('🚀 启动 Graph Node（先拉取镜像，请耐心等待）...');
    const maxPullRetries = 2;
    for (let attempt = 1; attempt <= maxPullRetries; attempt++) {
      try {
        await runDockerComposePull();
        break;
      } catch (e) {
        if (attempt < maxPullRetries) {
          console.log(`⏳ 拉取失败，10 秒后重试 (${attempt}/${maxPullRetries})...`);
          await new Promise((r) => setTimeout(r, 10000));
        } else {
          console.error('\n❌ Docker 拉取镜像超时或失败（多为网络或当前镜像源不可达）。');
          console.error('可选方案：');
          console.error('  1) 换一个镜像源：Docker Engine JSON 中改为 "registry-mirrors": ["https://docker.1ms.run"] 或 ["https://docker.mirrors.ustc.edu.cn"]');
          console.error('  2) 若本地已有全部所需镜像，可跳过拉取直接启动：');
          console.error('     set SKIP_DOCKER_PULL=1 && yarn dev');
          console.error('  更多说明见 scripts/DOCKER-REGISTRY-MIRROR.md\n');
          throw e;
        }
      }
    }
  } else {
    console.log('🚀 启动 Graph Node（已设置 SKIP_DOCKER_PULL，跳过拉取，仅使用本地镜像）...');
  }
  return new Promise((resolve, reject) => {
    const child = spawn('docker-compose', ['up', '-d'], {
      stdio: 'inherit',
      shell: true
    });
    child.on('close', (code) => {
      if (code === 0) {
        console.log('✅ Graph Node 启动命令执行完成');
        resolve();
      } else {
        reject(new Error(`Graph Node 启动失败，退出码: ${code}`));
      }
    });
  });
}

/**
 * 启动后端服务（yarn dev = nodemon 监听 src 变更自动重启，热更新）
 * AUTO_START_LOCAL_RPC_CHAIN：shell 已设置则沿用；否则读 `.env.defaults`；再否则默认为 true（见 bootstrapLocalRpcChain.ts）。
 */
async function startBackend() {
  console.log('🚀 启动后端服务（dev 模式，文件变更自动重启）...');

  const backendEnv = { ...process.env };
  const cur = backendEnv.AUTO_START_LOCAL_RPC_CHAIN;
  const shellExplicit =
    cur === 'false' || cur === '0' || cur === 'true' || cur === '1';
  if (!shellExplicit) {
    const fromDefaults = readEnvDefaultsValue('AUTO_START_LOCAL_RPC_CHAIN');
    if (fromDefaults !== undefined) {
      backendEnv.AUTO_START_LOCAL_RPC_CHAIN = fromDefaults;
    } else {
      backendEnv.AUTO_START_LOCAL_RPC_CHAIN = 'true';
    }
  }

  return new Promise((resolve, reject) => {
    const child = spawn('yarn', ['dev'], {
      cwd: path.resolve('backend'),
      stdio: 'inherit',
      shell: true,
      env: backendEnv,
    });
    
    child.on('error', (err) => {
      reject(new Error(`后端启动失败: ${err.message}`));
    });
    
    // 等待一段时间让服务启动
    setTimeout(() => {
      console.log('✅ 后端服务启动命令执行完成');
      resolve();
    }, 5000);
  });
}

/**
 * 启动前端服务
 */
async function startFrontend() {
  console.log('🚀 启动前端服务...');
  
  return new Promise((resolve, reject) => {
    const child = spawn('yarn', ['start'], {
      cwd: path.resolve('apps/web'),
      stdio: 'inherit',
      shell: true,
      env: withDefaultDevNodeEnv({ ...process.env }),
    });
    
    child.on('error', (err) => {
      reject(new Error(`前端启动失败: ${err.message}`));
    });
    
    // 等待一段时间让服务启动
    setTimeout(() => {
      console.log('✅ 前端服务启动命令执行完成');
      resolve();
    }, 5000);
  });
}

/**
 * 主函数
 */
async function main() {
  console.log('🎯 开始启动 Uniswap 全栈系统...\n');
  
  try {
    // 1. 检查端口占用
    console.log('🔍 检查端口占用...');
    const portChecks = await Promise.all([
      checkPort(CONFIG.PORTS.GRAPH_NODE),
      checkPort(CONFIG.PORTS.BACKEND),
      checkPort(CONFIG.PORTS.FRONTEND)
    ]);
    
    if (!portChecks[0]) {
      console.log(`⚠️  端口 ${CONFIG.PORTS.GRAPH_NODE} 已被占用，Graph Node 可能已在运行`);
    }
    if (!portChecks[1]) {
      console.log(`⚠️  端口 ${CONFIG.PORTS.BACKEND} 已被占用，后端服务可能已在运行`);
    }
    if (!portChecks[2]) {
      console.log(`⚠️  端口 ${CONFIG.PORTS.FRONTEND} 已被占用，前端服务可能已在运行`);
    }
    
    // 2. 启动 Graph Node
    await startGraphNode();
    
    // 3. 等待 Graph Node 启动
    console.log('⏳ 等待 Graph Node 启动...');
    await waitForService(CONFIG.HEALTH_CHECKS.GRAPH_NODE, 'Graph Node');
    
    // 4. 启动后端服务
    await startBackend();
    
    // 5. 等待后端服务启动
    console.log('⏳ 等待后端服务启动...');
    await waitForService(CONFIG.HEALTH_CHECKS.BACKEND, '后端服务');

    // 5b. 确认 Statsig 本地路由已挂载（REACT_APP_STATSIG_DISABLED=false 时前端会打此路径）
    console.log('⏳ 等待 Statsig 本地代理 /v1/statsig-proxy ...');
    await waitForService(CONFIG.HEALTH_CHECKS.STATSIG_PROXY, 'Statsig 本地代理');
    
    // 6. 启动前端服务
    await startFrontend();
    
    // 7. 等待前端服务启动
    console.log('⏳ 等待前端服务启动...');
    await waitForService(CONFIG.HEALTH_CHECKS.FRONTEND, '前端服务');

    // 7b. 前端代理链路自检：localhost:3000 -> /v1/statsig-proxy -> backend:4000
    console.log('⏳ 运行 Statsig 前端代理 smoke check ...');
    await checkFrontendStatsigProxySmoke();

    // 7c. GraphQL POST 经 dev server（与浏览器 Apollo 一致），避免仅首页可开但 /v1/graphql 仍失败
    console.log('⏳ 等待 GraphQL POST 经前端代理 ...');
    await waitForGraphqlProxyPost();
    
    console.log('\n🎉 全栈系统启动完成！');
    console.log('\n📋 服务状态:');
    console.log(`   - Graph Node: http://localhost:${CONFIG.PORTS.GRAPH_NODE}`);
    console.log(`   - 后端 API: http://localhost:${CONFIG.PORTS.BACKEND}`);
    console.log(`   - 前端应用: http://localhost:${CONFIG.PORTS.FRONTEND}`);
    
    console.log('\n🔍 测试命令:');
    console.log(`   - 测试子图: curl ${CONFIG.HEALTH_CHECKS.GRAPH_NODE}`);
    console.log(`   - 测试后端: curl ${CONFIG.HEALTH_CHECKS.BACKEND}`);
    console.log(`   - Statsig 直连后端: curl ${CONFIG.HEALTH_CHECKS.STATSIG_PROXY}`);
    console.log(
      `   - Statsig 经前端代理（需 3000 已起）: curl http://localhost:${CONFIG.PORTS.FRONTEND}/v1/statsig-proxy/health`,
    );
    console.log(`   - 测试前端: 访问 ${CONFIG.HEALTH_CHECKS.FRONTEND}`);
    
  } catch (error) {
    console.error('❌ 启动失败:', error.message);
    process.exit(1);
  }
}

// 运行脚本
if (require.main === module) {
  main();
}

module.exports = {
  startGraphNode,
  startBackend,
  startFrontend,
  waitForService,
  checkFrontendStatsigProxySmoke,
  waitForGraphqlProxyPost,
  checkPort,
}; 