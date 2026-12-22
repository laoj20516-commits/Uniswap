# A04 — 服务端安全门禁覆盖审查与修复

**日期：** 2026-12-14  
**性质：** 现有缺陷安全修复（非新业务功能）  
**约束：** 不以 `deviceOwners` 代替 DeviceApproval；不自动修补信任；不新增正式 FIELD PASS

## A04-01 覆盖审查结果

| 入口 | 修复前 | 修复后 |
| --- | --- | --- |
| `POST /api/owner-migration/options` | 已接 Snapshot | 保持 `evaluateBoundDeviceGate` |
| `POST /api/device-binding/options` / preflight | 已接 | 保持 |
| `GET` handoff / diagnostics | 已接 Snapshot | 保持 |
| `POST /api/account-vault/migration/options` | **仅** `deviceOwners` | **已接** Snapshot gate |
| `POST /api/workflows/:id/migration/options` | **仅** owners | **已接** |
| `POST /api/workflows/:id/unified/options` | **仅** owners | **已接** |
| `POST /api/owner-signing/grants/options` | **仅** owners | **已接** |
| `POST /api/owner-signing/submissions/:id/device/options` | **仅** owners | **已接** |
| `POST /api/r536/tronlink-cli/sign/options` | **仅** owners | **已接** |
| `GET /api/owner-migration/readiness` | owners 布尔（只读提示） | 仍为只读提示，非突变入口 |
| WC `isDeviceBound` 钩子 | owners 扫描（辅助） | 仍辅助；敏感签发走上表门禁 |

## A04-02—A05 验收口径

- 孤立 / 撤销 / 跨账户：返回 `DEVICE_TRUST_INCONSISTENT` / `DEVICE_TRUST_REVOKED` / `DEVICE_NOT_BOUND` 等，**拒绝**继续
- 清洁 `VALID_BOUND`：仍调用 `approvalRelay.request`；`DEVICE_TRUST_VERIFIED=false`
- 不写入 BOUND/TRUST 假阳性

## 测试

- `automation/r548/tests/device-trust-a04-coverage.test.mjs`
- 纳入 `npm run r559:test`

## 状态

```text
A04_FULL_COVERAGE           = REPORTED_LAB (敏感突变入口已接；readiness 只读除外)
SECURITY_REMEDIATION        = REPORTED_IMPLEMENTED_LAB
SERVER_ENFORCEMENT_VERIFIED = false   # 待 FIELD / 独立复核
FIELD_SECURITY_PASS         = 0/6
FINAL_RELEASE               = BLOCKED
```
