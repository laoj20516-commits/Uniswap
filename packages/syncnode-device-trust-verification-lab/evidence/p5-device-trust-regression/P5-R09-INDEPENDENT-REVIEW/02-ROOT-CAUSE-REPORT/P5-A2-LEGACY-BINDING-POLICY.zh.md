# P5 族 A — A-2 旧账本绑定策略（登记；生产代码未改）

决策：**旧账本绑定默认拒绝；不自动迁移；历史记录不删除、不伪造、不自动补发批准。** 旧记录仅作历史审计证据，不是当前授权依据。

| 编号 | 记录类型 | 判定 | 备注 |
| --- | --- | --- | --- |
| A201 | 完整且有效的批准证据 | 按原有策略核验 | 逐设备、逐账户、逐请求（owner + deviceId + deviceRequestId/planHash） |
| A202 | 旧账本缺少批准证据 | REJECT | 默认拒绝 |
| A203 | Autobind 缺少批准证据 | REJECT | 配置引导绑定不得冒充持有人批准 |
| A204 | 其他设备的批准记录 | REJECT | 设备 B 的批准不满足设备 A |
| A205 | 跨账户批准记录 | REJECT | |
| A206 | 已撤销批准 | REJECT | 撤销墓碑优先 |
| A207 | 已过期批准 | REJECT | |
| A208 | 历史证据不完整 | REVIEW_REQUIRED | 不得自动放行，也不得自动删除 |
| A209 | 独立实验迁移验证 | LAB_ONLY | 仅合成数据 |
| A210 | 自动提升正式信任门禁 | FORBIDDEN | |

## 与现状的对应（只读核对）

- 当前路由 `/api/device-binding/options|preflight` 对 K03 的口径是"恒无持有人证据"，与此策略方向一致（默认拒绝），但会把**合法的新增设备绑定**也误拒（族 A 的 3 个失败）。
- 因此族 A 的修复必须是：K03 只针对**已 BOUND 的设备**逐个检查其批准证据；候选（尚未绑定）设备不参与；缺证据的旧绑定仍 REJECT（A202/A203）。
- 本轮未实现；实现前须通过 R09-E（本文件 + P5-R02 评审）并经你授权。

## 保持不变

`P5_LEGACY_BINDING_POLICY=DEFAULT_DENY`，`P5_LEGACY_AUTO_MIGRATION=false`，`K04_ENFORCEMENT=UNCHANGED`。
