# sync-node-proxy

独立实现的冻结归集调用链（与 `packages/sync-node-tron` 中的 UUPS `SyncEngineV2` **不是同一合约**）。

``
V approve(NodeProxy)
V → NodeProxy.sync(token, amount)   // selector 0xef4fcafa, calldata 68 bytes
  → delegatecall SyncEngineV2
  → token.transferFrom(V, ops=C, amount)

``

- **V**：资金来源，外层交易 `owner_address`
- **NodeProxy**：allowance spender；不可升级；只转发精确 `sync(address,uint256)`
- **SyncEngineV2**：不可升级；`token` / `ops` 构造时固定；拒绝直接调用（须经 Proxy）
- **ops**：固定收款地址 = 多签金库 C（不是后台 OP）

## 与其他同名合约的区别

| 包 | 入口 | 可否扣他人资金 |
| --- | --- | --- |
| `packages/sync-node-tron`（UUPS） | `sync(token, sender, value)` 等 | 可指定任意已授权 sender |
| **本包** | 仅 `sync(token, amount)` | 只扣 `msg.sender` |

工作区 `build-tvm/SyncEngineV2.json` 属于 UUPS 原版，**不能**用于本路径。

## 本地测试与 TVM / 只读预检

```bash
cd packages/sync-node-proxy
forge test                 # EVM 语义（solc 0.8.24 / paris）
npm run compile:tvm        # 独立 TVM 产物 → build-tvm/（勿与 sync-node-tron/build-tvm 混用）
npm run nile:preflight     # Nile 只读：创世块+checkpoint、Engine 创建模拟；无 --execute
```

`nile:preflight` 需要 `nile-proxy-config.local.json`（从 example 复制）。`ops` 在金库 C 部署前只能是占位地址；`engineAddress` 仅在 Engine 上链后填写以模拟 Proxy 创建。本地 Foundry **不能**替代 TVM／Nile 验收。未部署、未广播；阶段 3 继续暂停。

## 自动化边界

仅有 V→Proxy 的 allowance **不能**后台自动执行。全自动还需 V 的有效账户签名权限，使外层交易 `owner_address=V`、目标=Proxy。账户权限与 allowance 不可互相替代。详见 [docs/INTEGRATION.md](docs/INTEGRATION.md)。
