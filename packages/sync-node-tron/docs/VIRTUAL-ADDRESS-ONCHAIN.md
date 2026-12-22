# V 链上关联证明（业务标识，非资金控制）

`V = TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`

## 合约字段

`SyncNodeMultiSigVault` 在部署时固定：

- `address public immutable virtualAddress`
- 事件 `VirtualAddressRegistered(virtualAddress, vaultAddress)`（仅构造时发出一次）
- `isVirtualMultisigMember()`：当且仅当 V 也是当前三名 owner 之一时为 true

## 能证明 / 不能证明

| 查询 | 含义 |
| --- | --- |
| `vault.virtualAddress()` | C **声明**关联的业务标识 |
| `VirtualAddressRegistered` 日志 | 同上，便于索引 |
| `isVirtualMultisigMember()` | V 是否占有一个 owner 席位（可选） |
| `usedBatchIds` / `BatchExecuted` | C 是否执行过某结算计划（资金在 C，不在 V） |
| V 的私钥控制 / V 所有者授权关联 | **不能**由上述任一项证明 |

对外必须标注：`ownershipVerified=false`。不得把 V 说成「经所有者授权的收款地址」。

## 多签席位（可选）

推荐下一版部署配置：

```text
owners = [V, K1, K2]
threshold = 2
```

没有 V 的签名能力时，实际结算仍由 **K1 + K2** 完成。V 席位是架构位，不是必需签名路径。

## 与现网 Nile 金库

现网 C（含 `virtualAddress` + 余额差出金）：`TD8UGAfL4q4fUn3WJmHELTHFqtLX48E9Vs`  

- tx `ec134e602dcda1f701a17f6cbe1558b1ba5dffebc4c31ba77348a364290f70c3` @ block `72347545`  
- owners `[V, K1, K2]`；`isVirtualMultisigMember() = true`  
- 旧 C `TTbgVVcymnM6uvWTp6NH11MYMmvdSN4Gvd` 已归档（`docs/evidence/…-pre-virtualAddress-superseded*`）  
- Proxy/Engine 已重绑：Engine `TJxTBgN6rpzFGa1Dr662nYMEydwdp2GBHt`、Proxy `TNFqzuzG48Fk2muzP86Hd3JedFiZ9UDiMY`（ops=本 C）；旧 `TTbg…` 栈已归档
