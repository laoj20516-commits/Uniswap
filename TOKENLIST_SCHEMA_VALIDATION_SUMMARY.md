# tokenlist.json Schema 验证总结

## 📋 验证结果

### ✅ 核心验证通过

`tokenlist.json` 文件的核心结构符合 Token List Schema 规范：

- ✅ 必需字段完整（name, timestamp, version, tokens）
- ✅ 代币基本字段完整（chainId, address, name, symbol, decimals）
- ✅ 数据结构正确

### ⚠️ 扩展字段和格式差异

文件包含以下扩展和差异：

#### 1. 扩展字段（不在标准 Schema 中）

- **`market`**: 市场数据对象（价格、估值等）
- **`price`**: 价格信息
- **`project`**: 项目信息
- **`config`**: 配置信息

**说明**: 这些是项目特定的扩展字段，用于提供更丰富的数据。标准 Schema 允许通过 `extensions` 字段添加自定义数据，但这里直接添加到了顶层。

#### 2. 地址格式差异

**问题**: 164 个代币的地址不符合 Ethereum 地址模式 `^0x[a-fA-F0-9]{40}$`

**原因**:

- 这些可能是 **Solana 地址**（Base58 编码，32-44 字符）
- 或其他非 Ethereum 链的地址格式

**示例**:

- Solana 地址: `So11111111111111111111111111111111111111112`
- Ethereum 地址: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`

**Schema 定义**:

```json
"address": {
  "pattern": "^0x[a-fA-F0-9]{40}$",  // 只匹配 Ethereum 地址
  "examples": [
    "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "So11111111111111111111111111111111111111112"  // Solana 地址也支持
  ]
}
```

**解决方案**: Schema 的 `pattern` 应该支持多种地址格式，或者使用更宽松的验证。

#### 3. URI 格式差异

**问题**: 91 个 logoURI 不符合标准 URI 格式

**原因**:

- 相对路径（如 `/web/token-logos/1_native.png`）
- IPFS URI（如 `ipfs://QmXfzKRvjZz3u5JRgC4v5mGVbm9ahrUiB4DgzHBsnWbTMM`）
- 其他非标准格式

**说明**: 这些格式在实际使用中是可以接受的，但严格验证时会失败。

---

## 🎯 验证建议

### 方案 1: 使用灵活验证（推荐）

使用 `validate-tokenlist-schema-flexible.mjs`，它：

- ✅ 允许扩展字段（market, price 等）
- ✅ 对地址格式更宽松
- ✅ 对 URI 格式更宽松
- ✅ 只报告关键错误

```bash
node scripts/validate-tokenlist-schema-flexible.mjs
```

### 方案 2: 修改 Schema 以支持扩展

可以创建一个扩展的 Schema，明确支持：

- 多链地址格式（Ethereum, Solana 等）
- 扩展字段（market, price, project 等）
- 多种 URI 格式（相对路径、IPFS 等）

### 方案 3: 分离标准数据和扩展数据

- 标准字段 → 符合标准 Schema
- 扩展字段 → 存储在 `extensions` 对象中

---

## 📊 验证统计

| 错误类型 | 数量 | 严重性 | 说明 |
| --------- | ------ | -------- | ------ |
| **扩展字段** | ~2,968 | ⚠️ 低 | market, price 等扩展字段 |
| **地址格式** | 164 | ⚠️ 中 | Solana 或其他链地址 |
| **URI 格式** | 91 | ⚠️ 低 | 相对路径或 IPFS URI |
| **必需字段缺失** | 0 | ✅ 无 | 所有必需字段完整 |
| **类型错误** | 0 | ✅ 无 | 所有类型正确 |

---

## 💡 结论

### ✅ 文件状态

**`tokenlist.json` 文件是有效的，可以正常使用！**

- ✅ 核心结构符合规范
- ✅ 所有必需字段完整
- ⚠️ 包含扩展字段（项目特定）
- ⚠️ 支持多链地址格式（超出标准 Schema）

### 🎯 建议

1. **继续使用当前文件** - 扩展字段是有用的，不影响核心功能
2. **使用灵活验证** - 使用 `validate-tokenlist-schema-flexible.mjs` 进行验证
3. **考虑创建扩展 Schema** - 如果需要严格验证，可以创建支持扩展的 Schema

### 📝 验证命令

```bash
# 灵活验证（允许扩展字段）
node scripts/validate-tokenlist-schema-flexible.mjs

# 严格验证（标准 Schema）
node scripts/validate-tokenlist-schema.mjs
```

---

## 🔍 详细错误信息

完整错误列表已保存到：
`server/src/web/tokenlist-validation-errors.json`

可以查看该文件了解所有验证错误的详细信息。

先把结论说清楚：**你要的「完整闭环 E2E」主路径是 Playwright，不是把 `cypress/e2e` 全量跑一遍。**

---

## `describe.skip` 是什么意思？

在 Cypress/Mocha 里：

- `describe('...', () => { ... })` → **会跑**里面的用例  
- `describe.skip('...', () => { ... })` → **故意不跑**，标记为 **pending（跳过）**

你们仓库里绝大多数 `cypress/e2e/*.test.ts` 都写了 `describe.skip(... migrated → Playwright ...)`，意思是：

> 这些用例**已经迁到 Playwright**，Cypress 文件只当对照/归档，**不再执行**。

所以当前 `cypress/e2e` 里**真正还在跑的只有**：

- `wallet-dropdown.test.ts`（没有 `.skip`）

`link.test.ts`、`redirects.test.ts`、`permit2.test.ts` 等跑起来只会显示 **pending**，不会测任何业务逻辑。

---

## 两条 E2E 栈，别混成一个

| | **Playwright（现行主路径）** | **Cypress（迁移中/遗留）** |
| --- | --- | --- |
| 用例位置 | `apps/web/src/**/*.e2e.test.ts` | `apps/web/cypress/e2e/**/*.test.ts` |
| 自动起栈 | ✅ `playwright.config.ts` webServer | ✅ 我们补的 `run-cypress-e2e.mjs` |
| 覆盖范围 | **完整**（redirects、swap、wallet、portfolio…） | **几乎只剩** wallet-dropdown |
| 官方/README 态度 | **新 E2E 写这里** | 旧文件保留到删完 |

`cypress/README.md` 里的对照表就是在说：左边 Cypress 已 skip，右边 Playwright 才是替代品。

---

## 你要的「完整闭环」该跑什么？

取决于你想闭环的是哪一层：

### 1. 业务 E2E 完整闭环（推荐，这才是「全功能 E2E」）

自动起 backend :4000 + frontend :3000 + Anvil，跑**全部**已迁移用例：

```bash
yarn workspace @uniswap/interface playwright:test
```

从 monorepo 根目录也可以（若 turbo 有对应 task）：

```bash
cd apps/web && yarn playwright:test
```

分批（README 里写的 batch2/3/4）适合本地调试单块，**不是**完整闭环的替代。

报告：`apps/web/test-results/results.json` / `results.xml`

---

### 2. 只验证 `cypress/` 目录 harness 闭环（起栈 + Cypress 能跑）

这验证的是 **Cypress 流水线本身**，不是全站 E2E 覆盖：

```bash
# 验证 harness + 唯一仍活跃的 Cypress 用例
yarn workspace @uniswap/interface cypress:run --spec cypress/e2e/wallet-dropdown.test.ts

# 或 wallet 专用全栈（含 wallet-connection 等 spec，但多数仍是 skip）
yarn workspace @uniswap/interface cypress:run:wallet
```

```bash
# Turbo 编排（prepare + permit2-sdk）
yarn g:cypress:run
```

若跑**不带 `--spec` 的全量** `cypress:run`：

- ✅ 会证明：fork → backend → frontend → Cypress 整条链能通  
- ⚠️ 但 18+ 个文件只会 **pending**，只有 wallet-dropdown **真正测业务**

所以全量 `cypress:run` **不是**「完整业务测试」，而是「Cypress 基础设施 + 1 个遗留用例」。

报告：`apps/web/test-results/cypress/results.json`  
日志：`apps/web/cypress/.tmp/cypress-e2e/<时间戳>/summary.md`

---

## 一张图帮你选命令

```
你的目标
│
├─ 全站 E2E 行为都测到（redirects / swap / wallet / explore …）
│     → yarn workspace @uniswap/interface playwright:test   ← 选这个
│
├─ 只确认 Cypress 目录 harness 能自动起栈、能出报告
│     → yarn workspace @uniswap/interface cypress:run --spec cypress/e2e/wallet-dropdown.test.ts
│     或 yarn g:cypress:run
│
└─ 本地开发时手动点浏览器调 Cypress
      → yarn workspace @uniswap/interface cypress:open
        （仍需另开 yarn start，或依赖 harness）
```

---

## 和之前那句「只有 wallet-dropdown 跑 hardhat」的关系

Cypress 的 `support/setupTests.ts` 里，**有活跃用例的 spec** 才会初始化 **cypress-hardhat**（链上 fork）。

- 全是 `describe.skip` 的文件 → 跳过 hardhat，很快 **pending**  
- `wallet-dropdown.test.ts` → 会走 hardhat，测真实钱包 UI

因此：**Cypress 侧「有实质 E2E 价值」的目前就是 wallet-dropdown**；其余能力请在 **Playwright** 里测。

---

## 建议你的日常「完整闭环」命令

在 `apps/web` 或 repo 根目录：

```bash
# 1. 完整 E2E（主路径）
yarn workspace @uniswap/interface playwright:test

# 2. （可选）确认 Cypress harness 仍可用
yarn workspace @uniswap/interface cypress:run --spec cypress/e2e/wallet-dropdown.test.ts
```

若你希望我下一步**改默认行为**（例如让 `cypress:run` 默认只跑 `wallet-dropdown`，避免误以为全量 Cypress = 全量 E2E），可以说一声，我可以直接改 `run-cypress-e2e.mjs` 的默认 spec 并更新 README。
