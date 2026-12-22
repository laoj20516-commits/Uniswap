# S06-02 测试映射：R5.2/Passkey 旧接口 → R5.35 PASSWORD_V1

范围：`packages/sync-node-tron/test-node/unified-workflow-r52.test.mjs`（21 项）与 `unified-workflow-key-import.test.mjs`（30 项，含子测试）。
基线失败数 53（47 个叶子 + 6 个父级汇总）全部来自这两个文件，原因均为测试仍调用 R5.35 已冻结移除的 Passkey/PRF 接口（`registerPasskey`、`passkey.assert`、`unlockWithPasskey`、`keyImport` 在 unified authorize 内导入），并非产品回归。

共享夹具：`test-node/helpers/password-vault-lab.mjs`（真实 V3 Keystore 备份 + 真实设备签名 + 真实 `createOwnerMigration` 子进程 worker + 真实 `createOwnerKeyVault`，无产品代码替身）。

## unified-workflow-r52.test.mjs

| 原测试 | R5.35 处理 |
| --- | --- |
| Passkey origin / rp / uv / 签名 / prf / 过期 拒绝 | 改为 `passkey-body`(PASSKEY_DEPRECATED)、`missing-token`(UNLOCK_REQUIRED)、`forged-token`/`locked-token`/`owner-signed-out`(UNLOCK_EXPIRED)、`expired`；每项断言精确错误码、`sent=0`、`unlocks=0`；前两项另断言授权仍为 AWAITING_APPROVAL 且可带 token 重试（变异 UA-2 驱动） |
| persisted passkey counters | 保留为 counterStore 持久化测试（重开后 get/advance 防回放） |
| concurrent assertion replay | 改为 unlock-token 重放：并发仅一次成功、重启后不可二次消费 |
| 设备 / workflow / nonce / owner / plan / 动作不完整 | 保留，走 unlockToken 路径 |
| 其余（广播绑定、解绑、Owner 变更等） | 保留，仅替换授权输入 |

## unified-workflow-key-import.test.mjs

R5.35 中 P 只能经单独批准的 InitializeOnly 迁移（`owner-migration.mjs`）进入 KeyVault；R5.2 unified authorize 不再导入密钥（空 vault 时 `options` 拒绝）。

| 原测试 | R5.35 处理 |
| --- | --- |
| migrate once / sign three / restart | 移植：keyCustody 绑定、R5.2 空 vault 拒绝、vault 文件不含 P/serverKey/密码、ACL、记录 owner、二次 issue 拒绝、重启后 unlockPassword → 三签 → 广播 |
| server key + PRF 缺一不可 | 移植为 server key + V3 密码缺一不可（DECRYPT_FAILED ×2） |
| keystore 声明其他钱包 | 原样保留（plan 前暂停，decrypt 0 次） |
| other key / declared address | 移至 issue 阶段拒绝（OWNER_MIGRATION_REJECTED / BACKUP_PASSWORD_REJECTED），新增 keystore digest 不符 |
| no consent / 浏览器提供密钥 / 多余字段 | 移至 commit 规范化 consent 拒绝；新增 scope 扩大 |
| backup / credential 消失 | 移植（cause BACKUP_MISSING / BACKUP_PASSWORD_NOT_CONFIGURED，detail 与 acquisitionStatus 一致） |
| wrong credential / backup swapped | 移植；凭据被替换现报 BACKUP_CHANGED（凭据版本已绑定在批准的备份身份中，早于解密即拒绝，比原 BACKUP_PASSWORD_REJECTED 更早） |
| pbkdf2 导入 + KDF 边界 | 移植 + 子测试原样保留 |
| import mode / registered passkey first | 由 R5.2 空 vault 拒绝覆盖（第 1 项） |
| Passkey 注册 origin/rp/uv/prf/challenge | 已移除功能；改为断言 `register` → PASSKEY_DEPRECATED、commit 携带 `response` 被拒绝 |
| forged assertions（签名键/origin/PRF） | 已移除功能；`unpaired` 移植 |
| plan / nonce / keystore digest 不符时不解密 | 移植：commit 前删除备份，若越过设备门读取备份会变为 BACKUP_MISSING，故 cause 为 DEVICE_APPROVAL_REJECTED / PLAN_HASH_MISMATCH 即证明未读取备份 |
| read-back 失败删除新 vault | 移植 |
| 仅 A 可撤销，需新鲜认证 | 移植为密码解锁：B 不符、伪造/已锁 token 拒绝且文件保留、有效 token 擦除、墓碑无 envelope、撤销后 unlock → KEY_VAULT_EMPTY |
| server key 私有 / rpId / ACL | 原样保留 |

## 变异验证（S06-07）

`mutate-s06.mjs` → `mutation-s06.log`：首轮 11/12；UA-2（删除 authorize 内 unlockToken 必填检查）存活——因 session store 同样报 UNLOCK_REQUIRED，但该检查使请求在设备审批与状态变更前被拒。已补断言，复跑 `mutation-s06-UA-2-rerun.log` 1/1。合计 12/12。
