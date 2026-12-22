# 阶段 B：OP 自动执行机制设计（B1 / B2 对比）

状态：设计与只读核验。未签名、未广播、未改动冻结的 `NodeProxy` / `SyncEngineV2`。

## 1. 已在 Nile 只读核实的事实

证据：`docs/evidence/nile-op-permission-readonly-2026-11-02.json`，脚本 `scripts/nile-op-permission-readonly.mjs`。

- V（`TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD`）当前是默认结构：owner（阈值 1，仅 V）＋ active id 2（阈值 1，仅 V，默认操作位图含 TRX 转账和 TriggerSmartContract）。
- 下一个可用的 Active Permission id 是 **3**。
- 链参数：多签已开启；修改账户权限 **100 TRX/次**；多签交易费 **1 TRX/笔**；能量单价 100 sun。
- 节点能构建并校验两种权限提案（未签名、未广播）：
  - B1a：id 3 `sync-op`，OP 单钥，阈值 1，操作位图仅 TriggerSmartContract（`00000080…`）；
  - B1b：id 3 `sync-op-2of2`，OP ＋ 策略共签者，阈值 2。
  - 对照：阈值大于权重和的提案被节点拒绝，说明构建步骤确实做了校验。
- 签名路径：`Proxy.sync(token, 1000000)` 交易可按 `owner_address = V`、`Permission_id = 3` 构建；`Permission_id` 在 txID 计算之前写入 raw_data，必须在构建时指定。
- 当前用 OP 签名：id 3 返回 `Permission for this, does not exist!`，id 2 返回 “not contained of permission”；节点从签名中恢复出的地址正确，签名格式无误。

## 2. B1：OP 作为 V 的 Active Permission 签名者

调用链不变：`OP 以 V 的 Permission 3 签名 → owner_address=V 调用 Proxy.sync → delegatecall Engine → transferFrom(V, C)`。Engine 看到的 `msg.sender` 仍是 V，冻结合约无需任何改动。

成本与资源：

- 每个 V 一次权限更新 100 TRX，由 V 的 owner 签名。
- 交易的能量、带宽由 **V（owner_address）** 支付，不是 OP。V 需持有 TRX，或由项目方按 Stake 2.0 委托能量/带宽给 V。
- B1b 每笔两个签名，按 java-tron 实现会额外收 1 TRX 多签费（待 Nile 实测确认）。

**关键风险：权限位图只能按交易类型过滤，不能限制目标合约、函数或金额。** 只开放 TriggerSmartContract 时，OP 仍可以 V 的身份：

- 调用 `USDT.transfer(任意地址, 全部余额)`；
- `approve(任意地址, 无限额)`；
- 通过 `call_value` 把 V 的 TRX 打给任意合约。

因此 B1a 下 OP 私钥泄露，等于 V 上的全部 TRC20 和 TRX 都暴露。B1b 把限制放到链下共签者：它只对以下交易共签——目标为 Proxy、data 恰为 `sync(token, amount)` 68 字节、`call_value = 0`、无 token_id、`Permission_id = 3`、fee_limit 不超上限、amount 不超未归集的到账额、txID 未签过、过期时间在窗口内。两把钥匙同时泄露时，风险与 B1a 相同。V 的 owner 权限保持独占，可随时撤销 OP 权限（再付 100 TRX）。

## 3. B2：OP 直接触发的代理归集

冻结的 `NodeProxy` 只转发 `0xef4fcafa`（`sync(address,uint256)`）且不可升级，Engine 又只扣 `msg.sender`。所以 B2 必须是**一对新的合约**（新 Engine ＋ 新 Proxy，或单一合约），并单独评审；现有这对保持原样，继续可用。

接口草案（未实现）：

```solidity
function syncFor(address source, uint256 amount, bytes32 depositId) external; // only immutable OP
```

- `msg.sender` 必须等于部署时固定的 OP；收款方固定为 C（immutable）。
- `depositId` 写入已消费映射，防止同一笔到账重复归集。链上无法核对 depositId 与实际到账金额，这层绑定由后端负责；链上只能保证金额不超过 allowance 和余额。
- 沿用冻结 Engine 的严格返回值检查、精确余额差检查和重入锁。
- 可选：单笔、日、终身额度。`packages/tron-policy` 的 `Permit2PolicySpender` 已在 Nile 上实现过同类模式（固定 operator、固定 treasury、多级额度）。

OP 私钥泄露时，攻击者只能把 V 已授权的额度**提前**转到固定的 C，不能转走。V 只需签一次 `approve`，不需要权限更新；归集交易的手续费由 OP 支付。

## 4. 对比

| 项目 | B1a 单钥 | B1b 2/2 共签 | B2 新合约 syncFor |
| --- | --- | --- | --- |
| 冻结 Proxy / Engine | 不变 | 不变 | 不变（另部署新的一对） |
| 新合约评审 | 不需要 | 不需要（需评审共签服务） | 需要 |
| V 一次性操作 | approve ＋ 权限更新（100 TRX） | 同左 | 仅 approve |
| 每笔手续费付款方 | V | V（＋1 TRX 多签费） | OP |
| OP 私钥泄露 | V 的全部资产暴露 | 需两钥同时泄露 | 只能把已授权额度转到 C |
| 限制在哪里执行 | 无 | 链下共签服务 | 链上合约 |

## 5. 影响选择的前提问题

V 是谁持有的？

- **用户自己的钱包**（TronLink 等）：B1 要求用户签一笔把自己账户几乎全部合约调用权限交给 OP 的权限更新，钱包会显著警示，信任和合规成本高；B2 只需一次有限额 approve。
- **项目生成的托管充值地址**：后端本来就持有 V 的钥匙，B1 的额外风险较小；但每个地址 100 TRX 的权限费和 V 自付手续费，在地址多时成本明显。

## 6. 下一步（每项需单独授权）

B1 在 Nile 演练（需要用户提供**真实 OP 地址**，私钥由用户生成和保管）：

1. V 的 owner 签 AccountPermissionUpdate，添加 id 3（100 TRX，广播）。
2. V `approve(Proxy, 1000000)`。
3. OP 以 `Permission_id = 3` 签 `Proxy.sync(token, 1000000)`，核验：owner_address = V、签名者为 OP、`Transfer(V,C)`、Proxy 的 `Synced`、手续费由 V 扣除。
4. 反向核验：OP 签 TRX 转账（类型 1）被拒；OP 在 id 2 上签名被拒。

B2：先出新合约草案和测试，评审通过后再走 TVM 编译与 Nile 预检。
