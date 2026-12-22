# 金库出金与 TRON USDT `transfer` 返回值

状态：合约逻辑已按余额差判定修订（`SyncNodeMultiSigVault._callToken`）。Nile 现网 C `TD8UGAfL4q4fUn3WJmHELTHFqtLX48E9Vs` 已按新字节码部署；主网仍需单独重部署才能吃到修复。

## 问题

主网 USDT（`TR7NHq…`）的 `transfer` 会转账成功，但返回 `false`（32 字节 `0`）。旧逻辑：

```solidity
if (ret.length != 32 || abi.decode(ret, (uint256)) != 1) revert TokenReturnedFalse();
```

导致 `executeBatch` → `_push` 在资金已动的情况下仍整体回滚（或在模拟中直接失败）。`transferFrom` 返回 `true`，route A `collect` 不受影响。

## 修订规则

1. `token.call` 必须 `ok`；否则 `TokenCallFailed`。
2. returndata 为空（legacy）或恰好 32 字节：ABI 层通过（允许 `false`）。
3. 非空且长度不是 32：`TokenReturnedFalse`（畸形返回）。
4. **`collect` / `_push` 的精确余额差仍是唯一成功门闩**：手续费代币、未实际转账却返回 false、黑名单导致 call 失败，都会回滚整笔。

## 测试

- `test_tronUsdtLikeFalseReturnSettlesWhenBalancesMove`：仿 USDT，出金成功。
- `test_collectRejectsFalseReturningTokenThatDoesNotMoveFunds`：返回 false 且不动账 → `BalanceMismatch`。
- `test_tokenWithoutReturnDataIsJudgedByBalances`：空返回仍按余额判定。

## 部署注意

- 冻结的 `packages/sync-node-proxy` Proxy/Engine **不需要**改。
- 旧 Nile C `TTbgVVcymnM6uvWTp6NH11MYMmvdSN4Gvd` 仍是旧出金逻辑（已归档）。新 C `TD8UGAfL4q4fUn3WJmHELTHFqtLX48E9Vs` 含余额差判定；TEST-USDT 的 `transfer` 返回 true，Nile 演练仍不构成主网 USDT 兼容证据。
- `NILE_VAULT_C` / VirtualAddressRegistry 已指向新 C；Proxy/Engine 已按 ops=新 C 重部署（见 `packages/sync-node-proxy`）。
