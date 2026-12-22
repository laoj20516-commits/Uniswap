# P5-R09 第一阶段审核记录（A / B / C / D / E / H）

**重要限定**：本记录由实施者本人整理，只是**审核前自检与证据汇总**，不具备"独立"安全审核的资格。P5-R09 的独立性要求仍需由独立审核人复核后才能满足；第一阶段完成 ≠ P5-R09 通过。

## R09-A 原始基线及证据完整性

- `full-run-1.log`（259 / 249 / 10）、`P5-R07-full-run-after.log`、`P5-R08-before-after.patch` 的 SHA256 与登记值**一致**；新增 2 个测试文件哈希与登记值一致。
- 证据清单：`P5-R09-A-MANIFEST.sha256`（62 个文件，全量 SHA256）。
- 重新生成改动前后差异：与已保存补丁**逐行一致**（共 10 行变更）。
- **已知缺口**：① `P5-R01-BASELINE-SHA256.txt` 只记录了 `full-run-1.log`（登记命令对其余文件报错，当时未重做）；② `before/` 的改动前副本在复制当时未单独登记哈希，其真实性只能靠"补丁仅 10 行且与现状一致"间接佐证；③ `server/`、`test-v25/` 无 Git 历史，基线来源只能是同机日志与 12-14 审查包。以上缺口需独立审核人知悉。

## R09-B 族 B 夹具变更

- 4 个测试文件各 +1 行：给 `createV25App` 传入 `deviceRegistry:createV24DeviceRegistry({stateFile:device.stateFile})`，与该测试 `deviceGate` 使用同一 stateFile、同一已配对设备。
- 测试预期、生产代码、门禁均未变；4 项通过。
- 缺少设备注册的孤儿绑定仍被拒绝：`device-trust-gate-rejections` 首条用例覆盖（`registry=null` 和空 registry 两种）；沙箱变异（去掉孤儿拒绝）后该用例失败（已验证）。
- 观察：整组并发时曾出现 ECONNRESET，已在 R09-H 单独定位，与夹具修复无关。

## R09-C 族 D 静态资源变更与影响范围

- 变更：`/workflow/shared/:name` 白名单 `+ 'relay-clock.js'`（1 个条目）。
- `relay-clock.js`（45 行）只含时钟偏移计算与对 `/device/time` 的 `fetch`，无凭证、无存储；同文件已由 `mountPwaStatic` 在 `/pwa/` 下公开，**未新增暴露面**。白名单的拒绝行为由新测试锁定（未列名、`package.json`、路径穿越与编码穿越均不返回 200）。
- 页面模块图 404 修复；`explicit-migration-browser` 通过。
- **未验证风险（与本修复分开验收）**：`deposit-client.js` 的 `syncRelayClock()` 使用相对路径 `/device/time`，而 V25 应用（`v25-workflow.mjs`）没有该路由，仅中继 `app.mjs` 提供。因此账户页面现在能加载，但其"加密交接 V3"链路在 V25 同源下是否能完成时钟同步**未验证**；该链路涉及真实凭证交接，本轮按要求未启用、未测试。

## R09-D 新增 10 项守卫测试

- `workflow-static-module-graph`（3）：修复前 3 项均失败（仅因 `relay-clock.js` 404），修复后通过。局限：模块图用正则抽取相对 import，不解析模板字符串或拼接路径。
- `device-trust-gate-rejections`（7）：覆盖孤儿、合法配对绑定、撤销、跨账户、未绑定/未配对、同账户孤儿阻断、非法 ID（含数字/空/大小写变体）。只做了 1 处变异验证（孤儿分支）；其余用例的"能否失败"未逐一做变异。
- 均为合成数据，不触碰钱包、金库、上传链路。

## R09-E A-2 批准证据边界

- 见 `P5-R02-FAMILY-A-REVIEW.zh.md` 与 `P5-A2-LEGACY-BINDING-POLICY.zh.md`：A-1 撤回；默认拒绝；逐设备/逐账户/逐请求；A201–A210 判定表。
- 未决：审计文件作为证据源的可信边界（被截断/缺失时必须 fail-closed）需独立评审；尚无实现。

## R09-H 并发稳定性

- 见 `P5-STABILITY-01-REPORT.zh.md`：并发 20 轮有 6 轮 ECONNRESET（均在 R5.35），根因为测试客户端 keep-alive 复用竞态（沙箱复现：`reusedSocket=true`、空闲 6.2–6.5s > 服务器 5s keepAliveTimeout）；沙箱修复验证 0/14。**未达验收，OPEN。**

## 尚未启动

R09-F（C 族实验状态机评审：已有实现与 CT01–CT10，待审）、R09-G（全量回归独立复核）、R09-I（生产隔离检查）、R09-J（最终签核）。
