# i.seadn.io 在前端与后端的实际用途

i.seadn.io 是 OpenSea 的图片 CDN。本仓库中实际用到的地方有两类。

---

## 1. Token Logo（数据源里的 logoURI）

**来源**：`unifiedDataSource.json`、`localTokens.json`、tokenlist 等里的 `logoURI` / `project.logoURI`，部分为 `https://i.seadn.io/...`。

**用途**：Token 详情、列表等处的 logo 展示。

**本地化方式**：使用现有脚本，按「链 + 地址」下载到本地，image-proxy 优先用本地文件：

```bash
cd server
npm run download:token-logos
```

- 下载到：`server/src/web/token-logos/{chainId}_{address}.png`（或 .svg/.webp/.jpg）
- 脚本会从 getLocalTokens() 等数据源收集所有外部 CDN（含 i.seadn.io）的 logo URL 并下载
- 若当前环境无法访问 i.seadn.io，可在能访问的机器上跑同一命令，再把 `token-logos/` 拷到服务器

---

## 2. Landing 页 NFT 图片（approvedTokens.ts）

**来源**：前端写死在  
`apps/web/src/pages/Landing/assets/approvedTokens.ts` 的 **approvedERC721** 数组里，共 **11 条** i.seadn.io 的 `logoUrl`。

**用途**：Landing 页 TokenCloud 组件里 NFT 的展示图（Unisocks、Shields、mfers、tubby cats、HyperLoot、Nouns、Binkies、Chain Runners、OKPC、The Blitnauts、Froggy Friends 等）。

**URL 形式**：

- `https://i.seadn.io/gae/...?auto=format&dpr=1&w=384`（多数）
- `https://i.seadn.io/gcs/files/...png?auto=format&dpr=1&w=512`（Froggy Friends）

**前端用法**：  
`apps/web/src/pages/Landing/components/TokenCloud/index.tsx` 里通过  
`getProxiedImageUrl(token.logoUrl) || token.logoUrl`  
把上述 URL 交给后端的 image-proxy 请求，即实际请求会打到后端，再由后端去拉 i.seadn.io。

**本地化方式**：把 Landing 用到的这 11 张图预先放到 `server/web/landing-assets/`，image-proxy 对 i.seadn.io 请求优先回本地文件，无需再解析/请求 i.seadn.io。

**方式 A（无需网络，推荐）**：直接生成占位图 + `url-to-file.json`，不访问 i.seadn.io：

```bash
cd server
npm run generate:landing-placeholders
```

- 生成：`server/web/landing-assets/nft-0.png` … `nft-10.png`（1×1 占位图）和 `url-to-file.json`
- 立即可用，无需代理或外网；后续如需真实图可再跑方式 B 覆盖

**方式 B（需能访问 i.seadn.io 或配置代理）**：从 i.seadn.io 下载真实图：

```bash
cd server
npm run download:landing-seadn
```

- 下载到：`server/web/landing-assets/nft-0.png` … `nft-10.png`（或按 Content-Type 的扩展名）
- 同时生成：`server/web/landing-assets/url-to-file.json`（`origin+pathname` → 文件名），供 image-proxy 查找本地文件
- image-proxy 在处理 `i.seadn.io` 的请求时会先查该 map，命中则直接读本地文件并返回，不再请求 i.seadn.io

若当前环境无法访问 i.seadn.io（如报错 `getaddrinfo ENOTFOUND i.seadn.io`），**优先用方式 A（无需网络）**：

- **方式 A（推荐）**：直接生成占位图，不访问 i.seadn.io：`npm run generate:landing-placeholders`（见上文「方式 A」）。
- **方式 B（本机走代理）**：设置 `HTTPS_PROXY` 后执行 `download:landing-seadn`。端口按实际，常见为 1080、8080、7890：
  - 宿主机：`HTTPS_PROXY=http://127.0.0.1:1080` 再 `npm run download:landing-seadn`
  - Docker 内：`HTTPS_PROXY=http://host.docker.internal:1080`（Linux 需 docker-compose 配 `extra_hosts: host.docker.internal:host-gateway`）。
- **方式 C**：在能访问 i.seadn.io 的机器上执行 `download:landing-seadn`，再把整个 `landing-assets/` 拷回。

---

## 小结

| 类型           | 来源                     | 前端位置                     | 本地化命令                      |
|----------------|--------------------------|------------------------------|---------------------------------|
| Token Logo     | 数据源 logoURI           | 各处 Token 展示              | `npm run download:token-logos`  |
| Landing NFT 图 | approvedTokens.ts 写死   | Landing 页 TokenCloud（NFT） | `npm run download:landing-seadn` |

两者都本地化后，可设置 `DNS_WARMUP_SKIP_HOSTS=i.seadn.io` 跳过对 i.seadn.io 的 DNS 预热，避免启动时报 DNS 失败（参见 `server/env.example` 中 DNS 预热相关说明）。
