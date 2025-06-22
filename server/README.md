# server

## CSP 配置文件自动同步

后端服务依赖 `public/csp.json` 作为 CSP 白名单配置，需保证部署时该文件内容与前端一致。

### 自动同步机制

已集成自动同步脚本 `scripts/copy-csp.mjs`，在每次执行 `yarn build` 时会自动将前端的 `apps/web/public/csp.json` 拷贝到后端 `server/public/csp.json`，无需手动操作。

#### 本地或 CI/CD 构建流程

只需正常执行：

```shell
yarn build
```

即可自动同步 CSP 配置，无需额外命令。

---
如有其它环境变量、配置文件同步需求，请补充说明。
