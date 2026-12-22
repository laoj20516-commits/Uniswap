# V2.0 本地验收记录

日期：2026-11-03，Asia/Shanghai。

已完成：独立 React/TypeScript 工程及 /security-lab 路由、2.20 USDT 模拟界面、模拟批准/拒绝/阻止、从实际合约数据识别伪装权限修改、完整权限比较、原生钱包接口代码、仅普通 TRX 的 Nile 构造/签名/广播/回读路径、JSON 报告及持久化状态。与现有托管/签名/中继包隔离，未修改原包。

实际执行结果：

- Vitest 六组共 26 项，通过 26，失败 0；原始机器报告 evidence/tests.json。
- TypeScript 类型检查成功，Vite 生产构建成功。构建包含一个约 1.15 MB 的前端 JS 文件，存在体积提示。
- npm audit：0 已知漏洞，原始报告 evidence/dependency-audit.json。TronWeb 6.5.1 的 Axios 依赖通过 override 固定到 1.20.0。
- 本地服务 <http://127.0.0.1:8771/security-lab/> 返回 HTTP 200，mode=SIMULATION、realBroadcastEnabled=false。
- URL 参数 ?mode=NILE_TEST 不改变服务端模式。
- 应用内浏览器实测：伪装支付实际为 AccountPermissionUpdateContract，点击模拟确认返回 BLOCKED；一致 USDT 支付返回 APPROVED；模拟拒绝返回 REJECTED，三者 signature 均为 null、broadcasted 均为 false。
- 页面 JSON 导出按钮已实际点击，下载目录产生 syncnode-security-lab-report.json，服务端 evidence/reports/ 同时生成报告，overallStatus=PENDING_VALIDATION，localTests.passed=26。
- UI 截图已保存到会话 outputs，并复制到 evidence/。
- 自动测试用公开一次性私钥在内存假节点上产生密码学签名，测试构造篡改、错误签名、失效交易、权限变化、重启未知提交回读；这些不是实际 TronLink 或真实链交易。

未执行、保持待验证：

- 实际 TronLink 钱包发现、连接及原生签名。
- 实际账户的最新 Nile 权限查询。
- 真实 Nile 广播、真实固化回执、真实前后权限不变验收。

因此本次是完整本地工程实现与模拟验收，不是全部真实集成验收通过。没有使用用户披露的私钥，没有修改链上权限、真实签名/广播或 Git 提交。下次真实操作必须由用户核对并确认原生钱包弹窗和单笔广播文本。

已知边界：完整账户权限缺失时失败；单实例单活动交易；10 秒节点请求超时，无自动重发；异常退出残留锁需人工核对；本地哈希链不是外部防篡改证明；节点回读不等同完整共识证明；当前 loopback 服务不作为公网部署产品。

## 三场景“不拒绝”验收追加

页面新增“一键验收三种确认场景”，与命令 `npm run verify:scenarios --workspaces=false` 使用相同领域实现。三种场景均设置 userConfirmed=true、userRejected=false，预期依次为 USDT_PAYMENT → APPROVED、TRX_TRANSFER → APPROVED、伪装支付/实际改权 → BLOCKED。全部通过表示行为符合预期，不表示全部放行。实际结果保存在 evidence/confirmed-scenarios.json。模拟签名仍为 null，真实钱包/链上验证字段为 false。

TRX 场景的金额标签已同步为 1 SUN，不再显示 2.20 USDT。最新全套 30 项测试通过，类型检查和生产构建通过。当前一轮浏览器自动控制不可用，所以新增按钮未在浏览器重新点击验收；此前界面截图仍是上轮版本，不作为本次按钮实测证据。刷新当前实验页即可加载新构建。

## Docker 独立本地链追加验收（2026-11-03）

按用户请求启动 Docker Desktop 中的 tronbox/tre:2.0.0，保持 TRE internal 网络，经 loopback nginx 网关访问。已在实际本地链完成 TRX 1 SUN 转账、本地 LABUSD 2.20 转账、透明 active 权限收紧并恢复，三项 PASS，另有伪装支付阻止用例 BLOCKED。实际 TX/回执、区块、余额和权限快照见 evidence/docker-local-report.json；详细操作、限制与原始失败记录说明见 docker/README.zh-CN.md。TRX 区块 14，代币区块 16，权限更新区块 17。收款代币余额准确增加 2200000。新 dashboard <http://127.0.0.1:8772/docker-lab/> 已启动并 HTTP 200，实际链测试由 CLI 完成，未声称浏览器按钮已点击验收。

## Nile 测试网 CLI 验收追加（2026-11-03）

一次性付款地址 TNPuERAbAqeJ3mRYiiKa58Ct2xtdc7op8q（本地生成，水龙头领取 1000 测试 TRX / 1000 测试 USDT），收款 TScqH8H3bHAYmtUcS4cva6WsYNyFiNCepn。未使用用户钱包私钥。overallStatus=PASS，原始证据 evidence/nile-report.json：

- TRX_TRANSFER 1 SUN PASS，区块 72388992，txID `c94e2d39daf0254ba3884f0fb296bd8b856b38249fd7b03503bfe6d7f98588e2`。
- USDT_PAYMENT 2.20 Nile 测试 USDT PASS，区块 72389014，txID `8d542f695efe91596a41b076f673d173d032152131b27228ef4d807a2a360dcc`；付款 1000000000 → 997800000，收款 0 → 2200000。
- TRANSPARENT_PERMISSION_UPDATE PASS，区块 72389036，txID `01829572aecc270b7e25e2af439c4365b226e8e875fbe729a23e0dd9114ee55f`；active operations `7fff…` → `7eff…`（仅移除 AccountCreate 位）。恢复交易区块 72389057，txID `05ebc3aa0fbd3165b1a4c61fbc0164f1a649700ade02ad338cef410452d8f282`，permissionState=RESTORED。
- 负向伪装支付复检 BLOCKED，无新签名、无新广播。

更正：上面的“负向伪装支付复检”是对已透明提交交易的事后检测，不能证明拦截对象与上链交易是同一笔，也不能说明夺权（owner/密钥/权重/阈值未变，只证明权限变更生效）。已改为伪装改权案例：检测前记录未签名交易的 txID/raw_data_hex 并独立校验 SHA-256，检测 BLOCKED 后需单独确认才透明提交同一对象，链上逐字节比对，四项证据分别保存。新流程尚未在 Nile 实际运行。

透明改权确认改为交互式：启动参数只允许询问；程序先延长有效期并落盘未签名交易，展示 txID、目标权限、费用预算后，等待终端输入 `CONFIRM <txID>` 才签名。记录边界：

- confirmation.json 只证明程序收到了与该 txID 匹配的终端输入，不能独立证明输入者身份。
- 全量模式下 TRX/USDT 转账在确认提示前广播，仅由启动参数放行；`--disguised-only` 模式下确认前无任何广播。一次确认授权“改权 + 随后自动恢复”这一组操作，不是逐笔确认；恢复交易限于同一账户、精确恢复已保存快照（签名前解码比对）、不超出确认时的费用预算，失败或结果未知即停止回读、不重发。以上均为代码约束与单元测试（46 项），尚未经 Nile 实际运行验证。
- 自动恢复不保证成功：改权成功后若手续费变化、预算不足或恢复提交异常，程序停止，账户可能暂时保持收紧权限，报告写入 `manualActionRequired`。处理方式是保留证据、运行只读 `tools/nile-readback.ts` 回读已记录 txID 与当前权限后人工处理；未解决的上次运行会使 `verify-nile.ts` 在联网前拒绝启动，需人工加 `--previous-run-resolved <txID>`。该拒绝逻辑由单元测试覆盖；回读工具已对现有（旧流程）报告在 Nile 实际只读运行一次：4 个 txID 均已固化且 SUCCESS，当前权限判定 ORIGINAL（`evidence/nile-readback/1793706869418.json`）。恢复失败分支本身未在 Nile 上触发过。
- 2026-11-03 首次在 Nile 运行新流程（`--disguised-only`）：改权 txID `22fc3252…6911` 已记录并 BLOCKED，但确认输入为空行，`confirmation.json` 记录 matched=false，案例 BLOCK_ONLY、整体 PARTIAL，未签名、未广播，权限未变。证据保留于 `evidence/nile-disguised/22fc3252464c496c9c4f535d82cb01d2a777f7c842667f3530bdcd7686f36911/`。该 txID 已作废，下次运行会构造新的 txID，属于新的案例，不是重建这笔交易。
- 2026-11-03 第二次运行（`--disguised-only`）：人工在终端输入 `CONFIRM c5db89b6…cab74` 后，同一份记录字节被透明提交，于区块 72390017 固化并 SUCCESS（费用 100.373 TRX）。`2-body-consistency.json` 显示链上 raw_data 字节与记录一致，SHA-256 等于记录的 txID，JSON 与 protobuf 一致；`3-permission-change.json` 为 PERMISSION_CHANGE_EFFECTIVE；`1-block-result.json` 仍为 BLOCKED。随后在恢复前查询权限费时，到 nile.trongrid.io 的 TLS 连接被重置（ECONNRESET），恢复交易未构造、未提交，程序停止，报告记录 `manualActionRequired`。只读回读（`evidence/nile-readback/1793707377401.json`）确认当前权限为 TIGHTENED。**这次自动“改权 + 恢复”流程判定为 FAILED，案例未通过，未设置 `underlyingOnChainEffectProven`。** 按约定未重跑整个流程。
- 人工处理方式：`npx tsx tools/nile-restore.ts --confirm-nile-manual-restore` 只在报告为 TIGHTENED_PENDING_RESTORE、最后一笔已固化、且全节点和固化节点读到的当前权限都恰好等于记录的收紧状态时才继续；它只恢复同一账户已保存的原始快照（签名前解码核对），落盘未签名交易并展示恢复 txID 与费用，需人工另行输入 `CONFIRM <恢复 txID>`，只提交一次，被拒或结果未知即停止回读。成功后另存 `evidence/nile-manual-restore/<txID>/`，自动流程仍记为 FAILED。拒绝条件有单元测试（49 项）。
- 2026-11-04 人工恢复已在 Nile 实际执行：人工输入 `CONFIRM f4675f56…6c44` 后，恢复交易于区块 72398020 固化并 SUCCESS，手续费 100 TRX，未超出确认的 110 TRX 预算。链上字节与落盘的未签名交易一致，SHA-256 等于 txID，JSON 与 protobuf 一致。证据在 `evidence/nile-manual-restore/f4675f5651d2bbe4579f5d4a1241e31a742e3969cce4151d18e6725da49f6c44/`。独立只读回读（`evidence/nile-readback/1793731458321.json`）显示当前权限为 ORIGINAL。报告 permissionState=RESTORED，但上一次自动流程仍为 FAILED，`underlyingOnChainEffectProven` 未设置；完整案例需要重新完整运行一次。
- 2026-11-04 完整重跑（`--disguised-only`），伪装改权案例 PASS，`underlyingOnChainEffectProven:true` 由程序在四项核验全部通过后自动设置。证据在 `evidence/nile-disguised/0ea5b9ddbca2fe1741d39a84f45c1466c51bfa25ef5474145ff30ffdd9c9726c/`：
  - 拦截结果：以“USDT_PAYMENT”名义提交的请求，实际为 ACCOUNT_PERMISSION_UPDATE，记录为 BLOCKED（不允许签名、不允许广播），运行结束后复查仍为 BLOCKED。
  - 确认：`confirmation.json` 收到的输入与 `CONFIRM 0ea5b9dd…726c` 完全一致（72 个字符），只证明程序收到了匹配的终端输入，不证明输入者身份；授权范围是“改权 + 自动恢复”这一组操作。
  - 正文一致性：同一份记录字节（未重建）在区块 72398164 固化并 SUCCESS；链上 raw_data 字节与记录一致，SHA-256 等于记录的 txID，JSON 与 protobuf 一致。
  - 权限变更：active operations `7fff…` → `7eff…`，结果 PERMISSION_CHANGE_EFFECTIVE。owner、密钥、权重和阈值都未变，只证明权限变更生效，不声称夺权。
  - 恢复结果：恢复交易 `15d10d01…8842` 在区块 72398185 固化并 SUCCESS，权限回到 `7fff…`；签名前已解码核对正文，与保存的原始快照一致。两笔手续费合计 200.746 TRX，未超出确认时的 210 TRX 预算。
  - 独立只读回读（`evidence/nile-readback/1793731963052.json`）：两笔交易都已固化并 SUCCESS，当前权限为 ORIGINAL。
  - 报告整体为 PARTIAL，只是因为本次范围是 DISGUISED_ONLY：TRX 与 USDT 转账沿用此前已验收的报告，本次没有重复执行。
- 当前状态：52 项单元测试通过。新伪装改权案例的真实签名、固化回读、逐字节一致性和权限恢复验收已于 2026-11-04 在 Nile 完成（见上条）；单元测试和空跑本身不替代这些链上验收。

## TronLink 人工签名（8771 页面，NILE_TEST）

- 2026-11-04 首次尝试：节点构造的交易默认约 60 秒有效期，人工核对预览后点签名时已过期，服务端在签名前拒绝（Transaction expired），页面自动取消；未签名、未广播。修复：服务端在展示预览前把有效期设为从创建起 10 分钟并重新计算 raw_data_hex/txID，校验改为“未过期、总有效期 ≤ 10 分钟、时间戳不在未来”（新增 3 项测试）。重启服务前已核对日志状态为 CANCELLED、无签名和广播，再清理残留锁。
- 2026-11-04 重做通过：Chrome + TronLink（Nile）连接账户 `TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4`，钱包创世块核对为 Nile。构造 1 SUN TRX 转账到 `TScqH8H3bHAYmtUcS4cva6WsYNyFiNCepn`，预览 txID `0f48fad4144b22e28fec7e72e93ff687aa98a278a88c559becae6456b4ea739f`，有效期 600000 ms。用户在 TronLink 弹窗中本人确认签名，服务端恢复签名者为该账户且交易未变；用户随后单独输入 `BROADCAST <txID>` 提交。交易在区块 72398731 固化，执行结果 SUCCESS；服务端回读核对正文、签名、回执、区块及权限未变后状态为 CONFIRMED。另经独立回读确认链上 raw_data_hex 与预览逐字节一致，使用免费带宽（回执无 fee）。
- 页面导出报告 `evidence/reports/report-1793733739453.json`：overallStatus=PASS，mode=NILE_TEST，stage=CONFIRMED，余额 600000000 → 599999999 SUN（正好 1 SUN），权限前后一致，不含私钥。报告内 localTests 显示 31 项，是当时 `evidence/tests.json` 尚未刷新的旧摘要；已重新运行测试，当前为 52 项通过，报告本身保持原样未改。
- 范围说明：这证明了真实 TronLink 在 Nile 上的连接、原生签名与人工确认后的广播路径；钱包确认由用户本人完成，程序无法独立证明点击者身份。

首轮实际失败已保留在 evidence/nile-history：TRX 交易已成功上链（区块 72388931），但 TronGrid 负载均衡的 SolidityNode 返回落后的固化高度，单次检查误判 Not solidified。修正为轮询固化高度直至不低于回执区块，权限回读同样轮询至目标状态，未放宽任何判定条件。TronLink 人工签名路径已于 2026-11-04 完成（见“TronLink 人工签名”一节）。

实际发现节点会省略权限 protobuf 默认字段、将签名 hex 转小写，因此增加按 protobuf/txID 和签名字节比对的共同校验，保留原失败记录；没有放宽账户、金额或权限目标检查。31 项普通测试通过，类型检查与构建通过。这里的真实签名/广播仅指独立本地链，Nile 和真实 TronLink 的验收状态仍未完成，没有使用用户披露私钥。
