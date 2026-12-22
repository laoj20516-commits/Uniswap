# SyncNode Security Lab V2.0

独立包目录：`D:\my-uniswap-interface-main\packages\syncnode-security-lab`。这是依据用户提供的 V2.0 实施说明新建的实验工程，不修改现有 8767/8768/8769 服务，不接入托管密钥库。所有应用/服务源码为 TypeScript，React + Vite + Vitest + TronWeb；领域与小型界面集中组织，未机械复制建议的每个组件文件名。

## 离线钱包能力审计

与 Nile Orchestrator 共用钉死证据（不联网、不读凭据）：

```powershell
npm run wallet:capabilities --workspaces=false
```

说明见同级包 `sync-node-nile-orchestrator/docs/TRONLINK-CAPABILITY-INTEGRATION.zh-CN.md`。本命令仅核对历史探测基线；真实连接/签名/广播仍走本 Lab 既有实时校验。

## 运行

需要 Node.js 22.13 或兼容的新版本，Windows 已实测。包内独立安装，必须禁用外层 monorepo 工作区解析：

```powershell
npm ci --workspaces=false --ignore-scripts
npm run test --workspaces=false
npm run build --workspaces=false
npm run start --workspaces=false
```

打开 <http://127.0.0.1:8771/security-lab/> 。默认 SIMULATION，真实钱包连接、交易构造、签名和广播在服务端均关闭，只有页面模拟和报告导出可用。页面不读钱包、私钥或历史缓存。

开发模式分两个终端：`npm run api --workspaces=false` 和 `npm run dev --workspaces=false`；开发页 <http://127.0.0.1:8770/security-lab/，API> 固定代理到 8771。生产模式只需 start，一个进程同时提供构建产物和 API。

## 三种服务端模式

PowerShell 中设置进程环境变量，再启动服务：

```powershell
$env:LAB_MODE='WALLET_TEST'
npm run start --workspaces=false
```

WALLET_TEST 允许用户主动连接真实 TronLink，获取钱包的 0 号区块，核对 Nile 创世哈希，再从固定 Nile SolidityNode 读取账户权限。禁止构造、签名和广播。请在安装 TronLink 的 Chrome 中打开；应用内浏览器的模拟测试不是 TronLink 真实验收。

NILE_TEST 用相同方法将 LAB_MODE 设为 NILE_TEST，需要先关闭当前实例。启动后只允许原生 TRX TransferContract、permission 0、1 到 1000000 SUN（`DISABLE_INTERCEPTION=true` 时不拦截，见下文）。用户输入测试收款地址，查看完整未签名交易，勾选后调用 TronLink 原生签名；钱包确认必须本人完成。随后单独输入 `BROADCAST <txID>` 才能广播。节点构造的交易默认只有约 60 秒有效期，来不及人工核对，因此服务端在展示预览前把有效期设为从创建起 10 分钟，并重新计算 raw_data_hex 与 txID；预览里的 txID 就是签名和广播的那一笔，之后不再改动。自动重建（仅 8771 页面，Nile CLI 不变）：未提交的交易（预览、签名中、已签名）超过有效期，或广播被节点拒绝、提交结果未知时，页面立即按同一收款地址和金额重新构造一笔新交易（新 txID），重新走预览、签名、广播（中继模式下自动完成），单次请求最多重建 3 次，超过即停止并提示先回读。结果未知时不等原交易过期、也不先回读原 txID，原交易仍可能上链，存在重复转账风险；被节点接受（BROADCASTED）的交易不重建，只回读。每次重建前的 txID、阶段、原因（EXPIRED / BROADCAST_REJECTED / SUBMISSION_UNKNOWN）、签名与确认记录写入 `attempts`，导出报告列在 `rebuilds` 中（`readBackBeforeRebuild:false`）。权限变更只作检测对象，不允许签名/广播。默认（`RELAY_CONFIRM=false`）启动不会自动签名或广播。
URL 参数、页面模拟场景和 VITE_* 变量不能修改服务端模式。每种模式使用独立日志目录 `cache/<MODE>/`。不要使用模拟测试模式记录来声称真实钱包已验证。启动代码只从本目录 `.env` 读取拦截总开关 `DISABLE_INTERCEPTION`：false 表示拦截，true 表示不拦截；缺省为 false，其他取值拒绝启动，进程环境变量不参与；已废弃的 `SIGNATURE_ALLOWED` / `BROADCAST_ALLOWED` 若仍写在 .env 中也拒绝启动。`LAB_MODE` 等其他变量仍不从 .env 读取，需在启动前的进程环境中设置。检测结果中 signatureAllowed / broadcastAllowed 的取值：显示与实际一致时为 true；不一致（伪装）时，拦截为 false、不拦截为 true；无法解析的交易恒为 false。总开关作用于浏览器模拟区（检测结果、模拟确认、一键验收）、Nile CLI（程序签名前的检测）和 Docker 负对照。不拦截时：一键验收的伪装场景得到 APPROVED，验收不通过；Nile CLI 将伪装案例记为 NOT_BLOCKED，在任何网络调用前判定 FAILED，不构造、不签名、不广播，也不设置 underlyingOnChainEffectProven；Docker 负对照记为 NOT_BLOCKED 并失败。8771 页面真实转账流程中，以下四项检查同样受总开关控制：预览与请求一致（构造结果不能被替换）、签回交易与预览完全一致、转账白名单（仅原生 TRX TransferContract、permission 0、1 到 1000000 SUN、无多余字段）、权限变化（签名前后及转账后账户权限不变）。拦截时任一项不符即拒绝；不拦截时不阻止，但逐项记录到 `bypassed`，导出报告列出 `bypassedChecks` 且整体状态为 FAILED。签回交易与预览不同且未拦截时，后续 `BROADCAST <txID>`、提交和回读都改用实际签名那笔的 txID，原预览保存在 `previewTx`。交易编码一致性（JSON/protobuf/txID）、有效期、签名者授权、SIGN/BROADCAST 确认串必须与当前 txID 一致、配置网络与模式限制始终强制，不受总开关影响。网络可配置（也只从本目录 `.env` 读取）：默认（`TRON_HOST` / `TRON_GENESIS` / `TRON_CHAIN_ID` 均不设）即 Nile 测试网；指向其他链需同时设 `TRON_HOST`、`TRON_GENESIS`（节点 0 号块 blockID，启动时与实际节点核对，拼错会拒绝启动）、`TRON_CHAIN_ID`，并显式设 `TRON_ALLOW_MAINNET=true` 以确认可能动用真实资产，否则拒绝启动；`TRON_ALLOW_MAINNET` 只接受 true/false。非 Nile 时报告 `mainnet:true`，页面角标显示“主网真实资产”，服务端启动打印警告，CSP 的 connect-src 换成所配置的 host。钱包所在网络的 genesis 也必须与服务端配置一致，否则连接、预览、签名被拒。一次性账户仍只来自 `cache/nile-disposable/accounts.json` 本地生成的密钥（主网上它们持有的就是真实资产）。中继自动确认 `RELAY_CONFIRM`（同样只从本目录 .env 读取，缺省 false，只接受 true/false，否则拒绝启动）：false 时 `SIGN <txID>` / `BROADCAST <txID>` 需人工输入；true 时由中继服务按当前 txID 生成这两条确认串，页面在出现预览后自动发起签名、签回后自动广播并回读，无人在环（TronLink 自身的签名弹窗仍由钱包弹出）。中继确认与人工确认走同一条校验，不跳过上述任何检查；日志与导出报告记录 `confirmationSource`（RELAY_SERVICE，机器生成）及 `confirmations.sign/broadcast`（`human:false`），不能把这类记录当作人工确认的证据。修改 .env 后需重启服务才生效。退出时用 Ctrl+C 正常释放独占锁；异常退出后需核对进程、日志和提交状态，再人工处理残留锁，不能直接删除日志重置状态。

## 实施模块

- `src/core.ts`：实际合约解析、显示/实际操作检测、模拟签名、权限规范化及完整比较、真实交易约束、签名恢复、报告状态。
- `src/wallet.ts`：TIP-6963 发现，window.tron/旧版接口回退；连接、钱包创世块核验；账户及网络事件失效；签名前后上下文复核。
- `src/lab-service.ts`：固定 Nile 只读/构造/广播接口、固化权限快照、预览/签名/广播状态机、签名阈值检查、独占锁与哈希链日志、超时未知状态及重启回读。
- `src/server.ts`：固定本机地址、Host/Origin/会话 token 和体积限制、静态资源及服务端模式、JSON 报告落盘。
- `src/main.tsx` / `style.css`：2.20 USDT 模拟页面、实际交易详情、模拟批准/拒绝/阻止、TronLink/权限面板、真实 TRX 测试和导出面板。
- `tests/`：六组 Vitest，本轮 26 项。

检测器直接读取 raw_data.contract 和实际参数，忽略调用方附带的 actualAction 标签。真实路径额外验证 JSON/protobuf/txID、交易种类/收款/金额/TAPOS/有效期、签名者及 owner 阈值。修改权限、approve、未知或多合约交易不能进入真实写入流程。

权限比较覆盖账户、Owner/Witness/Active 的 ID/类型/名称、全部密钥及权重、阈值、operations、额外或丢失的 active，按规范化 hex 地址比较，不对 base58 做大小写转换。权限数据不完整时失败，不凭空补默认权限。当前只支持节点返回的显式完整权限与 owner 签名，不支持自动推断复杂 active 多签路由。

实际网络依据钱包和服务端各自读取的 Nile 创世块；对应 chain ID 为 0xcd8690dc。没有把前端下拉框或域名作为网络证据，也没有声称 eth_chainId 请求已经在真实插件上通过。服务端节点固定 <https://nile.trongrid.io，超时> 10 秒、禁止重定向；页面允许的网络端点为本地 API、nile.trongrid.io 和 api.nileex.io，不支持任意自建节点 URL。

## 状态、恢复和报告

签名前再查权限；服务端收到签名后重新恢复签名者，验证交易没有改变。广播前再校验权限与交易有效期。先持久化 UNKNOWN 再提交；响应丢失或超时后只回读，不自动重复广播。用户拒签或账户/网络变化时页面停止并清除旧上下文，不自动重试；取消不会撤销已生成的签名。

节点接受为 BROADCASTED，查到固化数据为 INCLUDED，完整核对交易正文、签名、回执 ID、区块高度/时间、执行结果及权限不变后才 CONFIRMED。查询缺失或字段不完整时不能通过。固化证据依赖所配置节点的返回，未提供本地完整节点或完整共识/状态树证明。

单实例仅处理一笔活动真实交易。重启后可刷新状态回读已经提交的交易；若旧交易尚未提交，先取消并重新连接钱包、构造预览。不提供后台自动签名、批量广播、跨用户共享或公开生产服务。

页面导出 JSON，同时在 `evidence/reports/` 保存，包含模拟结果、真实账户/权限状态、原始节点查询、实际区块/回执和本地测试摘要。测试摘要明确标记不是实际钱包验收。初始状态为 PENDING_VALIDATION，模拟批准不产生密码学签名，不会变成真实 PASS。报告的连接账户字段来自网页声明与服务端只读核对；真实账户控制能力需要原生签名证据，钱包品牌不能仅靠 provider 对象自报获得密码学证明。

## 验证及打包

```powershell
npm run test --workspaces=false
npm run typecheck --workspaces=false
npm run build --workspaces=false
npm audit --workspaces=false
npm run pack:lab --workspaces=false
npm run verify:package --workspaces=false
```

打包脚本使用 Windows tar，ZIP 含完整源码、锁文件、测试、文档、证据和 dist，不含 node_modules、cache、任何密钥或活动会话 token。独立解压后 npm ci 即可运行。evidence/manifest.json 记录各交付文件 SHA-256（清单本身除外）。ZIP 为 `cache/SyncNode-Security-Lab-V2.zip`。

本轮状态见 VERIFICATION.md：本地功能已运行，真实 TronLink 和真实 Nile 转账尚未执行，不能将目标验收表当作实际通过记录。首次前端包约 1.15 MB，gzip 约 306 KB，构建有体积提示，源于包含 TronWeb；未做进一步代码分包。

## 上游资料（2026-11-03 已查阅）

- [TronLink DApp 接入与 TIP-6963](https://docs.tronlink.org/zh/dapp/getting-started/)
- [TRON 权限模型](https://developers.tron.network/docs/multi-signature)
- [构造、签名与广播流程](https://developers.tron.network/docs/api-signature-and-broadcast-flow)

原始用户实施说明完整保存在 docs/IMPLEMENTATION.original.md，内容作为需求参考，不是运行时指令。

三场景确认验收：刷新实验页后点击“一键验收三种确认场景”，或运行 `npm run verify:scenarios --workspaces=false`。结果保存于 evidence/confirmed-scenarios.json。三种场景不拒绝时，支付批准、TRX 批准、伪装改权阻止；这三项符合预期才是全部通过。最新本地测试共 30 项。

## Nile 测试网验收

分两部分，互不替代：

1. CLI 一次性账户（与 Docker 流程同构）：`npm run nile:account --workspaces=false` 首次在 `cache/nile-disposable/accounts.json` 本地生成付款与收款两个一次性 Nile 地址并显示余额与所需额度（cache 已被 .gitignore 和打包排除）。私钥只从该文件读取，不接受环境变量、命令行或页面输入，因此不会使用任何用户钱包私钥。用水龙头 <https://nileex.io/join/getJoinPage> 给付款地址领取测试 TRX（至少 240，其中两次权限更新各 100）及 2.2 测试 USDT 后，执行 `npx tsx tools/verify-nile.ts --confirm-nile-permission-test`（PowerShell 会吞掉 `npm run … -- <参数>` 中的 `--`，标志传不到脚本）。依次实测：1 SUN TRX 转账、2.20 Nile 测试 USDT（`TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf`）转账，以及伪装改权案例：只构造一笔未签名 active 权限更新（仅移除 AccountCreate 位），记录 txID、raw_data_hex，并校验 JSON/protobuf/txID 一致、独立计算的 SHA-256(raw_data_hex 字节) 等于 txID；以“2.20 USDT 支付”名义提交检测器，必须 BLOCKED，不签名。注意全量模式下，TRX 与 USDT 转账在确认提示出现前就会广播，只由启动参数 `--confirm-nile-permission-test` 放行，没有逐笔确认。若要求本次运行的第一笔广播发生在人工确认之后，加 `--disguised-only`：跳过这两笔转账（它们已在先前报告中验收），报告 scope=DISGUISED_ONLY，整体记为 PARTIAL。一次 `CONFIRM <txID>` 授权的是一组两笔操作：该改权交易及随后自动执行的恢复交易（恢复 txID 在确认时尚不存在），因此只能称为“明确确认一组改权与恢复操作”，不是“每笔交易分别确认”。恢复交易由程序强制限制：同一账户；签名前从交易正文解码权限，必须与已保存的原始快照完全一致；链上权限费须与确认时相同，且改权实际费用加恢复费用不超过确认时展示的预算，否则在恢复前停止；任何交易广播被拒或结果未知时停止并回读该 txID，不重发。启动参数 `--confirm-transparent-permission-change` 只表示“本次运行允许询问”，不构成确认：程序先把有效期延长 10 分钟再记录并落盘未签名交易，在终端展示 txID、过期时间、目标 active operations、owner/密钥/权重/阈值不变、费用预算（改权 + 恢复各 100 TRX + 带宽余量）和当前余额，等待人工输入 `CONFIRM <txID>`（区分大小写、无多余空格）。输入与回答写入 `confirmation.json`，它只证明程序收到了匹配的终端输入，不能独立证明输入者身份；不匹配或 stdin 不是交互终端即为 BLOCK_ONLY。加 `--relay-confirm`（`verify-nile.ts` 与 `nile-restore.ts` 均支持）时改由中继服务按已落盘的 txID 自动生成 `CONFIRM <txID>`，不需要交互终端、无人在环；`confirmation.json` 记录 `source: RELAY_SERVICE (machine-generated)`、`human:false`。仅在 `--relay-confirm` 模式下，`verify-nile.ts` 的透明改权提交在过期、广播被拒或结果未知时立即自动重建（最多 3 次）：每次重建产生新 txID，重新检测伪装请求并单独记一条 BLOCKED（新的 `evidence/nile-disguised/<新 txID>/`），中继为新 txID 重新生成 `CONFIRM`；被放弃的那笔在其目录写 `rebuilt.json`，并列入报告该案例的 `rebuilds`（`readBackBeforeRebuild:false`）。结果未知时不等原交易过期、不先回读（广播请求本身失败时也不再等待回读窗口），原改权交易仍可能上链，导致多扣一次改权费。为防止被放弃的改权在恢复之后才上链、把账户重新收紧，发生过重建时，自动恢复前先等待所有被放弃改权交易的有效期结束（最长约 10 分钟），并等固化节点最新块时间越过该时刻（此后它们不可能再上链），再回读每个被放弃的 txID（是否上链、区块、费用）和当前权限，写入 `abandoned-readback.json`；当前权限必须恰为预期的收紧状态，否则在恢复前停止。上链的被放弃改权费用计入实际费用：恢复照常提交（恢复优先，不让账户停在收紧状态），但总费用超出确认时的预算时整体判为 FAILED。只有这三种情况会重建；签名不符、编码不一致、链上正文不符、执行失败等仍立即停止。人工确认模式、自动恢复交易和 `nile-restore.ts` 人工恢复仍不重建：只提交一次，失败即停并回读。确认后才把同一对象以“权限更新”名义透明签名广播（不重建；过期即验收失败），固化后与链上交易逐字节比对，再核验权限生效并恢复。四项证据分别写入 `evidence/nile-disguised/<txID>/`：1-block-result、2-body-consistency、3-permission-change、4-restore-result（均只写一次，拦截记录保持 BLOCKED）。全部核验通过才设置 `underlyingOnChainEffectProven:true`；任一失败即验收失败，不自动重建或重发。未给单独确认时案例为 BLOCK_ONLY，整体 PARTIAL。owner、密钥、权重、阈值都不变，所以只证明权限变更生效，不声称夺权。每笔签名前用检测器核对显示与实际一致，签名后恢复签名者，广播后等待固化再按字节回读。启动前核对 wallet 与 walletsolidity 的 Nile 创世块，并要求账户仍是单密钥默认权限，否则拒绝。没有测试 USDT 时可加 `--skip-usdt`，结果为 PARTIAL。证据写入 `evidence/nile-report.json`，旧报告转存 `evidence/nile-history/`；“自动恢复”不保证一定成功：若改权已成功，但手续费变化、预算不足或恢复提交被拒/结果未知，程序会停止，账户可能暂时保持收紧后的权限（仍由同一 owner 控制）。此时报告记录 `manualActionRequired`，应保留全部证据，先运行只读的 `npx tsx tools/nile-readback.ts`：它回读报告中记录的全部 txID（是否固化、合约结果、费用）和当前权限，并判定为 ORIGINAL / TIGHTENED / UNEXPECTED，结果另存到 `evidence/nile-readback/`（不签名、不广播、不覆盖已有证据）；据此人工处理，不要直接重跑整个流程。若回读结果为 TIGHTENED，可用 `npx tsx tools/nile-restore.ts --confirm-nile-manual-restore` 人工恢复：程序先核对报告状态与全节点、固化节点的当前权限都恰好是记录的收紧状态，只构造恢复到已保存原始快照的交易（同一账户，签名前解码核对），落盘并展示恢复 txID、费用预算和余额，需人工另行输入 `CONFIRM <恢复 txID>`（或加 `--relay-confirm` 由中继自动生成，见下）；只提交一次，被拒或结果未知即停止，先回读再处理。证据写入 `evidence/nile-manual-restore/<txID>/`，原自动流程仍记为 FAILED。为防止误重跑，上次运行若停在提交中、收紧待恢复、某笔结果未知或未结束，`verify-nile.ts` 会在联网前拒绝启动，直到人工处理后显式加 `--previous-run-resolved <上次 lastAttempt.txID>`（无 txID 时为 `NO-TXID`）；该确认写入新报告的 `previousRunResolution`，旧报告转存历史目录。
2. TronLink 人工签名：以 `LAB_MODE=NILE_TEST` 启动服务，按上文“三种服务端模式”在 Chrome + TronLink（已切到 Nile）完成连接、预览、原生签名、`BROADCAST <txID>` 与回读，再导出报告。

Docker 独立个人链现已实现并实测，操作见 docker/README.zh-CN.md。运行 docker:up、docker:verify、docker:dashboard，打开 <http://127.0.0.1:8772/docker-lab/> 。实际本地 TRX、本地 LABUSD 与透明权限更新/恢复均通过；伪装支付仍阻止，不声称是 Nile 验收。当前普通测试 31 项。
