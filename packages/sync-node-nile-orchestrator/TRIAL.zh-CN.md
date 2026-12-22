# 真实 Nile 验收工具（新增、尚未实机执行）

用户已要求推进真实签名与广播。新增工具与原 NileFlow/NileNode 隔离；原有默认 API 仍禁止真实广播。钱包能力目录中的广播方法仍保持 blocked；这个工具只在本地服务中显式调用固定 Nile 节点的 broadcasttransaction，不调用钱包的 sendTransaction / sendRawTransaction。页面的「能力逐项验证」区可由用户逐项点击请求消息签名、TIP-712 与 multiSign，仅用于记录 `verify-only` 证据：签名送到本地 `/api/verify-signature` 恢复签名者、比对固定账户并保存到本地 cache/signatures，不广播，也不交给任何其他服务。

当前独立工具支持原生 TRX、固定 Nile USDT 合约 `TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf` 的 1 USDT（1000000 最小单位），以及保留 owner/witness/active 密钥权重的权限收紧提案。用户指定的本地账户和此前收款地址均为 `TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4`：页面要求明确勾选自转账确认，不推断用户想改变收款人。工具不使用发行者合约作为收款人或授权对象。

2026-11-03 只读复核：Nile 创世块一致；指定合约链上名称 Tether USD、symbol USDT、decimals 6，未暂停/废弃，发送账户未列黑名单，basisPointsRate 为 0。附件字节码逐字节匹配链上 bytecode，SHA-256 为 `2866816060782939f36b0f42dd695c197b72d4ea133f433a08575c9a528a93b5`。附件 ABI 均可解析为 46 项；没有声称重新编译并验证附件 Solidity 源码。此为 Nile 测试代币，不将测试网名称或余额当作主网资产价值证据。

当时账户持有 100 Nile USDT，getaccount 未返回 balance（protobuf 默认 0 SUN）。目前费用预检会拦截；权限更新需支付固定费用，工具不会自动领取、转入测试币或动用其他账户。用户截图的 owner/active 与当前链上一致，不构成收紧目标。页面先加载现状，只有用户取消勾选操作后才产生提案；完全保持现状时拒绝构造无变化改权交易。真实签名、真实广播仍未执行。

## 已实现的基础设施

- `src/nile-transfer-trial.mjs`：独立 Nile 交易验证服务、单账户签名校验、受控的 TRX/固定 USDT/收紧权限广播、固化回读、持久化请求去重及写前日志。USDT 使用精确 transfer calldata，不使用 approve/transferFrom。每次签名与提交前复核代码指纹、余额、权限、代币状态及模拟结果。
- `TrialJournal` 使用独占文件锁，所有提交结果未知状态均在网络 I/O 之前持久写入并 fsync。重启后恢复同一 txID，只可回查，不自动重发。崩溃留下的锁不会被自动抢占；应确认旧进程已退出、检查日志并人工恢复，不能直接重建交易绕过未知结果。
- `tools/nile-transfer-trial.html`：发现与连接钱包、完整预览、输入 `SIGN txID` 后请求 TronLink 签名、输入 `BROADCAST txID` 后单独提交。钱包弹窗由用户操作。服务只绑定 127.0.0.1:8767，检查 Host、Origin、随机会话 token 和 JSON 请求大小，没有通用 RPC 转发。
- `tools/nile-capability-console.mjs` + `src/wallet/capability-flow.mjs` + `src/wallet/fixed-evidence-flow.mjs`：能力目录逐项请求流程（见 README「逐项验证页」）。广播类能力没有按钮。消息签名、TIP-712、`wallet_watchAsset` 和 multiSign 走各自独立的 `EVIDENCE` 确认串，钱包只请求一次，结果只存本地。`trx.sign` / adapter `signTransaction` 仍只走「核对预览 → 勾选 → 点击」后的单次签名，服务已有的 TRX、权限收紧和 1 USDT 预览；adapter 通道不会隐式连接。签名者不符记为失败，拒签不重试。TronLinkAdapter 以本地打包文件下发，清单 SHA-256 不符时服务拒绝启动或下发。资源提案在 `src/wallet/resource-proposal.mjs`，使用 `RESOURCE-SIGN` 确认串，只签名，不进入上述三条验收状态。
- 费用预检采用当前每字节带宽价格，按全部带宽烧费保守计算。只有预算及余额通过才允许提交。原生 TRX 没有链上 fee_limit；预算不构成绝对链上费用上限，页面明确要求确认这一点。收款账户须已激活，不进行账户激活或自动补资。

## 真实 Nile 验收工具命令

```powershell
# 仅允许准备交易与钱包签名，广播关闭
npm run trial:wallet --workspaces=false

# 显式开启真实 Nile 广播（经 NileRelay，仅 nile.trongrid.io、仅固定账户）
node tools/serve-nile-transfer-trial.mjs --enable-nile-broadcast
```

不带参数启动时页面第 3 区显示“中继广播关闭”，所有中继按钮禁用，服务端中继接口返回 `REAL_BROADCAST_DISABLED`。带参数启动后，签名完成的交易按以下顺序处理，每一步都需用户点击：

1. 勾选费用说明与中继确认（确认串 `RELAY <txID> <预期内容哈希>` 由服务端按本次预览生成）→「入队，不提交」。服务端重新做签名、内容、过期、实时账户/权限/预算预检后写入 `cache/relay/` 队列，验收状态变为 `relayed`；此后不能取消，也不能生成新预览。
2. 输入 `BROADCAST <txID>` →「提交到 Nile」。中继先写入 `submission-unknown` 再提交，节点接受记为 `pending`；超时或响应丢失保持 `submission-unknown`，绝不自动重发。
3. 「回查中继交易与固化结果」：按固化交易、回执与固化高度判定 `verified`/`failed`；验收状态随后按原有固化校验更新。

TronGrid 构造的交易约 60 秒后过期，签名、入队、提交须在窗口内完成，过期的交易在入队和提交时都会被拒绝。已入队但未上链的交易在过期 300 秒后回查会记为 `expired`，之后可重新预览。

在装有 TronLink 的 Chrome 打开 <http://127.0.0.1:8767/> 。页面显示本次明确提供的收款地址、1 USDT 和 200 TRX 总预算；服务也固定验证本地账户与收款地址。每笔预算按剩余总预算收紧，已固化费用从后续预算扣除。USDT 的 Energy fee_limit 预留 1 TRX 给带宽；权限费与带宽也在预检中计算。预算不是链上绝对总费用上限，不足时必须停止，不能自动提高预算。

先选择权限收紧、只读加载现状，取消勾选确实要移除的操作，核对完整 before/after，再独立签名与广播并固化回查；然后选择 1 USDT，勾选明确的自转账确认，重新预览/签名/广播/回查。已验证权限被并发修改时拒绝继续。没有将两笔交易合并为原子操作。仅 native TRX 与 USDT 的资产类型在页面明确区分。

USDT 兼容验收不会把 Solidity 返回 false 单独视为失败或成功：历史代码可能发出正确 Transfer 但返回 false，因此必须同时具备固化 SUCCESS、精确原交易与固定代币的唯一匹配 Transfer 日志。自转账的净余额应保持不变，不能以收款余额增加验收自转账。

签名交易只写入被忽略的 cache/nile-transfer-trial.jsonl，不通过状态接口导出原始签名；导出的验收状态包含 txID、恢复签名地址、固化回执、实际费用和预算是否超出。verified 只能在固化交易与 SUCCESS 回读通过后产生。证据中的旧 realSignatureVerified:false 不会因为工具实现或模拟测试通过而自动改为 true。

## 本轮实际验证

- 本地测试：45 项通过，0 失败；含固定 USDT 的完整模拟签名/提交/固化日志、自转账确认、1 USDT 单位、代码与余额检查、缺失/错误 Transfer 拒绝、权限无变化拒绝、权限固化后再转账、总预算扣除、0 TRX 拦截、恢复后的账户绑定，以及原有重启/并发/签名验证。
- TypeScript 检查：退出码 0。
- 本地 HTTP 冒烟：页面加载、token 替换、无 token 的 API 返回 403；页面脚本和服务端脚本语法检查通过。只加载本地页面与状态拒绝接口，没有请求钱包或 Nile RPC，没有调用写入接口。测试服务已停止。
- 真实 TronLink 签名：未执行；真实广播：未执行；Git 提交：未执行。

（历史记录，已过时：现在默认无广播入口，真实广播只经 `--enable-nile-broadcast` 启用的 NileRelay。）早前曾将专用验收页启动在 <http://127.0.0.1:8767/，启动状态实查> broadcastEnabled:true，state:idle；开启的是受逐笔确认和预检约束的独立工具，不是解除原 NileFlow/NileNode 的禁止广播。服务启动和读取本地状态不会触发钱包或链上写入。Windows 本机本轮通过直接 node 命令传入开关，并核对实际状态，不以 npm 输出推断开关生效。

协议参考：[TronLink 转账流程](https://docs.tronlink.org/dapp/transfer/)、[TRON 广播语义](https://developers.tron.network/reference/broadcasttransaction)、[资源与费用规则](https://developers.tron.network/docs/resource-model)。广播接口返回成功与固化执行成功是不同状态。

## 服务端签名保存（2026-11-03）

`src/signature-store.mjs` 负责恢复签名地址、与服务端固定账户比对，并保存完整签名及消息/交易原文到 `cache/signatures/<SHA-256>.json`。支持消息、TIP-712、交易签名；格式有效但账户不匹配的签名也保存，标记 `matches:false`，不计为验收成功。无效格式不保存。不接收私钥字段。

相同输入生成相同证据 ID，重复请求不覆盖原文件；重复读取时核验内容哈希。保存使用独占创建和 fsync。签名文件保留在被 git 忽略的 cache 下，不通过静态页面提供下载。文件系统权限取决于本机 Windows ACL，未加密，不是防篡改第三方证明。

`/api/verify-signature` 现在返回 `saved`、`evidenceId`、`expectedAccount`、`matches`。预览交易的 `/api/signed` 也保存签名证据，保留原交易流程的字节、权限和链上预检。签名记录本身只证明密码学校验结果，不证明 Nile 网络身份、权限阈值或链上执行成功。

本轮验收服务固定 `enableBroadcast:false`，`/api/broadcast` 直接拒绝，旧启动开关不再启用该服务的广播。底层历史试验模块仍存在，但本次签名保存模块没有任何广播或网络调用。

## 持久化中继本地模拟（2026-11-03）

`src/simulation-relay.mjs` 导出 `SimulationRelay`，目前仅接受内置 `MemoryNile`，拒绝真实节点和任意广播回调。与验收网页及 `cache/signatures/` 隔离，不扫描或自动提交签名文件。

调用 `enqueue({tx, expected, confirmation})` 前由调用方展示可信预览并取得每笔明确确认，确认文本为 `RELAY <txID> <hash(expected)>`。这不是用户身份认证；未来 HTTP 接入仍须沿用同源会话检查和页面点击确认。模块验证 Nile 身份、交易内容、protobuf/txID、有效期和当前 owner 签名阈值。仅支持现有校验器允许的 owner 权限交易，不声称支持任意 active/multiSign。

队列使用独立目录的 TrialJournal，校验哈希链并独占进程锁。`enqueue` 保存后返回；同 txID 相同内容去重，不同内容拒绝。`dispatch(txID)` 在提交前重新验证，先持久化 submission-unknown 再调用内存模拟链。超时后不自动重发。重启后 queued 可显式 dispatch，pending/submission-unknown 只能回读。`reconcile(txID)` 核对交易原文、签名、回执 ID 和固化高度后标记 verified/failed；未查询到交易维持原状态，不自动重签或重发。

超时是停止等待，并不表示底层操作取消。模拟延迟选项仅用于复现提交成功但回包丢失。真实网络传输、真实广播启动、网页队列入口、生产部署均未接入。文件锁在异常退出后需人工核对处理；日志 fsync 不提供外部防篡改证明。内存模拟链自身重启不持久化，测试重启的是中继实例，保留模拟链作为外部链状态。
