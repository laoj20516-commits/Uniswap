# TRON USDT + SunSwap Permit2 + 固定 Policy

当前入口是 `src/Permit2PolicySpender.sol`（V2）。`PolicySpender.sol` 是此前直接授权模式的 V1，保留用于对照，不用于 Permit2 集成。

本交付完成了合约改造、主网只读核验、SunSwap 源码复现、TVM 编译、本地真实 Permit2 集成测试和 Nile 未签名部署工具。2026-10-24 已在 Nile 测试网完成部署、Policy 创建、授权、激活和 operator 执行，并完成大部分验收场景（拒绝路径用节点模拟证明，状态变更上链）；owner 侧已用 TronLink 真实钱包跑通一次。另新增本地 V3（CREATE2 工厂，owner 一笔交易完成创建、Permit2 授权与激活），已部署到 Nile，尚待 owner 实跑。见“Nile 实测记录”和“Nile 验收结果”。没有进行主网部署，没有签署或广播任何主网交易，主网状态为 NOT APPROVED。跨 UTC 日、两层授权撤回、永久撤销、到期等项及 imToken 真机流程仍待执行；本交付不能标记为生产上线完成。

> 本地修订说明：交付文件中只改动了本 README 和 `scripts/verify-deployment.cjs`（修复见“Nile 部署及验收”第 3 步），二者在 `verification/SHA256SUMS.json` 中的哈希已同步更新。`wallet-client.mjs`、V2 合约与 `build-tvm/` 未改动。V3 合约、`build-tvm-v3/` 和 `scripts/nile-*` 工具均为本地新增，不属于原交付。

## 用户实际签什么

首次没有底层授权时：

1. 一笔 USDT `approve(Permit2, lifetimeBudget)` 链上交易，独立确认。
2. 一次 Permit2 `PermitSingle` 类型消息签名，明确 token、amount、expiration、nonce、spender、sigDeadline 及网络签名域。
3. 一笔 owner 调用 `permitAndActivate(policyHash, permitSingle, signature)` 的链上交易。

第二笔链上交易内部原子执行 Permit2.permit、两层授权校验及 Policy 激活，任一步失败，该交易内的 Permit2 nonce、额度与激活状态一起回滚。第一笔 USDT approve 不回滚。总计是“两笔链上交易＋一次类型消息签名”，不是首次只签一次，也不是完整三步原子。

`STANDING ACTIVE` 是客户端对枚举 ACTIVE 的展示。ACTIVE 不代表永久可执行：暂停、撤销、余额、两层额度、期限和各项限额仍逐次检查。代币始终在原 owner 地址，直到按策略 transferFrom。

Permit2 签名本身不包含完整 Policy；owner 提交的激活交易明确绑定 policyHash。中继不能调用本实现的激活入口，普通消息签名不能替代 USDT approve。若以后需要中继激活，必须另行实现绑定完整 Policy 的签名验证，不要移除 onlyOwner。

### V3：一笔交易创建并激活（本地新增）

V2 中 Spender 由 deployer 单独 create，owner 再 approve、签名、激活。V3（`src/Permit2PolicyV3.sol`）把 owner 侧压缩为“一次 Permit2 类型消息签名＋一笔链上交易”：

- 工厂 `Permit2PolicyFactoryV3` 用 CREATE2（salt = policyHash）部署 Spender，地址在创建前即可预知。TVM 的 CREATE2 地址为 `keccak256(0x41 ‖ factory ‖ salt ‖ keccak256(initcode))` 的后 20 字节（EVM 为 0xff），已在 Nile 上用模拟 create 核对一致。
- `createAndActivate(policy, permitSingle, signature)` 只能由 policy.owner 调用，在同一交易内完成：创建 Spender（已被他人提前创建则复用登记的地址）、`Permit2.permit`、激活。任一步失败，创建、Permit2 nonce、额度与激活一起回滚。Spender 的 `activateFromFactory` 只接受工厂调用。
- 抢跑容忍：任何人可提前调用公开的 `create`，或提前提交 permit；`_permitAndActivate` 在二级额度与期限已完全匹配时跳过 permit，owner 的交易照常成功。
- policyHash 为 `keccak256(abi.encode(networkId, factory, uint256(3), permit2, permit2CodeHash, policy))`，与 V2 不通用。activationDeadline 之后 Spender 构造即拒绝（"deadline"）；提前创建但逾期激活报 "late"。
- 底层 USDT approve 仍是独立交易：TRON 没有 EOA 批处理或 7702，TRON USDT 也没有 EIP-2612 permit。owner 已有不少于预算的底层授权（例如无限额）时，新 Policy 只需这一签名一交易。
- 代价：创建费由 owner 承担。Nile 模拟整笔 createAndActivate 约 1,737,741 能量（按 100 sun/能量约 174 TRX），其中 create 约 1,664,750。

## 用户手续费与 imToken「免 TRX 转账」

owner 只需自己上链两笔：USDT approve 和 permitAndActivate。execute 由 operator 发起并支付手续费。Nile 实测：approve 约 20,917 能量、346 字节带宽；permitAndActivate 约 67,787 能量、668 字节带宽，超过每日 600 免费带宽。主网消耗需另测。

imToken 的「免 TRX 转账」（DAppso 提供，底层为 GasFree）不能用于这两笔交易：

- GasFree 的用户签名只有 `PermitTransfer` 一种结构，字段为 token、serviceProvider、user、receiver、value、maxFee、deadline、version、nonce，由服务商提交给 GasFreeController 执行。它只能表达“从 GasFree 账户转出多少代币给谁”，不能表达 approve，也不能调用任意合约。
- 资金存放在钱包地址对应的独立 GasFree 合约账户中，不在 owner 地址。Policy 经 Permit2 只从 owner 地址扣款，专用账户里的 USDT 既不能授权给 Permit2，也不会被 Policy 扣到。用户若把 USDT 都存入专用账户，execute 会因余额或授权不足失败。
- 向专用账户充值本身是普通转账，仍需 TRX。

owner 没有 TRX 时的做法：

1. 在主钱包地址留足 TRX，自付资源费用。
2. 由项目方按 Stake 2.0 委托能量和带宽，必要时先代为创建账户；TRC-20 入账不会激活 TRON 账户。规划与交易构建见 prepare-resource-sponsorship.mjs，签名前用 resource-preflight.mjs 检查资源是否足够。
3. imToken 转账页的能量租赁（Feee.io）：官方只把它放在转账页，未说明是否适用于 DApp 合约调用，也未说明带宽与账户激活。未经验证，不作为方案依据。

## 已完成的验证

核验日期：2026-10-21（Asia/Shanghai）。原始 RPC 返回、运行时代码、ABI、编译输入、比对结果位于 `verification/`。

- 官方 USDT：TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t。已取得完整已发布 ABI 与链上代码；decimals=6，读取时 paused=false、deprecated=false、basisPointsRate=0、maximumFee=0。ABI 未列 permit/nonces/DOMAIN_SEPARATOR；这不是排除所有隐藏扩展的字节码证明。
- 主网 Permit2：TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9。实际运行时代码哈希为 `0x2c3e0ea0e2ecd03b5e7414169777bed33041486fa09ca069f6a798ab7970bc46`。签名域与 chainId=728126428、该地址、name=Permit2 的计算结果相符。
- SunSwap 源码固定版本：67b1f91662424416e50d05d734f9fd3856039cc5。采用仓库中的 solmate 源码、Solidity 0.8.17、viaIR=true、优化 runs=999999，创建代码去元数据后匹配；运行时代码填入已核验的链 ID 与域分隔符后，去元数据部分也匹配。完整字节码因元数据不同不完全一致，不能写成“逐字节完全相同”。详细布尔结果在 reproduction.json。
- 确认交易 `4fa5b8c6f05283d78a551c4c90118edb6abb8d72eec3bf39e3967997abf660c5`，区块 87273378，receipt SUCCESS：包含 USDT Permit 事件、Permit2→USDT 的成功内部调用及从对应 owner 转出的 1,000,000 最小单位 Transfer。原始回执保存在 usdt-compatibility.json。这是第三方已发生交易的兼容证据，不是本项目上链测试。
- 对主网 USDT 的 approve(0) 与 transferFrom(...,0) 做了不提交状态的 constant-call 模拟，均返回 true；读取的 allowance 在模拟前后相同。没有签署/广播该地址的交易，没有操作其他人的资产。
- V2 使用原版 Permit2 源码编译产物进行本地 EVM 集成测试，而非伪造 Permit2 的 mock。代币端使用模拟代币，含返回 false、空返回值和到账少于请求金额场景。另有老版 V1 回归测试。当前合约测试共 39 项全部通过（V1/V2 25 项，两个随机金额用例各运行 256 次；本地新增 V3 14 项，同样使用真实 Permit2）。Node 测试 6 个文件共 53 项全部通过，含客户端 mock 钱包流程 6 项、Nile 签名与验收工具、V3 地址与 policyHash、资源委托和 imToken 探测页。
- V1/V2 与 NileMockUSDT 已由官方 TVM Solidity 0.8.25 编译。标准输入、输出、ABI、部署字节码及编译器 SHA-256 在 build-tvm/。这证明编译成功，不等于 TVM 上执行完成。

原版主网 USDT 字节码含 TRON 专有指令，不能直接当作普通 EVM 合约部署运行。因此本地测试没有把 EVM 模拟结果冒充官方 USDT 的 TVM 执行结果。

Permit2 运行时代码哈希在构造、激活和执行时都会核验；本地 EVM 已覆盖激活和执行阶段代码变化的拒绝路径。Nile 上工厂构造、激活和执行都已按真实 Permit2 代码哈希通过，说明 TVM 的 `extcodehash` 与预期一致；代码变化的拒绝路径无法在 Nile 构造，仍只有本地 EVM 覆盖。Nile 验收清单尚未全部完成，本交付不能标记为 Nile 端到端完成。

## 合约保障

每份 Policy 独立部署、无升级和参数修改入口，无任意调用或 delegatecall。hash 采用 `keccak256(abi.encode(networkId, factory, uint256(2), permit2, permit2CodeHash, policy))`。Policy 的字段类型与顺序以 Solidity struct 为准，V1 与 V2 不通用。

工厂固定 token、Permit2 地址与运行时代码哈希，hash 注册不可覆盖。Spender 在激活和执行时再次检查 Permit2 codehash。激活核验底层 USDT allowance 至少为 lifetimeBudget，二级额度恰好等于预算，二级 expiration 恰好等于 Policy expiration。界面只请求有限额度；用户主动设更高底层授权不会突破 Spender 的累计预算。

只有固定 owner 可以激活、暂停、恢复、永久撤销，只有固定 operator 可以执行；每次执行强制固定 treasury、单笔/UTC 自然日/终身额度和有效期。账户角色允许重合，但 treasury 不允许等于 owner。终身预算排除 uint160 最大值哨兵。

计数先更新，Permit2 调用失败整体回滚，并使用重入锁。还检查 treasury 净到账量等于 amount，防止返回成功却未足额到账；不支持转账收费和重基准代币。USDT 发行方未来暂停、拉黑或弃用合约仍可能导致转账失败。

清零任一层 allowance 会阻止后续支取，但不等于永久撤销 Policy。用户重新授权不能重置日计数或终身计数。永久关闭必须调用 revoke，暂停/恢复也不重置计数。撤销 Policy 后可另外清零剩余授权。

Permit2 permit 可被第三方提前提交，导致原 permitAndActivate 因 nonce 已消耗而失败。客户端可在二级额度和期限完全匹配时改用 owner-only 的 activateByOwner；第三方没有策略激活权。

UTC 自然日不同于滚动 24 小时：跨午夜可能短时间花费两天的额度。有效期为 [validAfter, expiration)，activationDeadline 端点包含。允许提前激活，validAfter 前不能扣款。

## 本地复现

需要 Node 22、npm、Foundry。于此目录执行：

```powershell
npm ci --ignore-scripts
npm run reproduce
forge test
npm run test:client
node --test test/nile-deploy.test.mjs test/resource-sponsorship.test.mjs test/imtoken-probe.test.mjs test/nile-acceptance.test.mjs test/nile-v3.test.mjs
node scripts/compile-tvm-v3.cjs   # 仅 V3，输出到 build-tvm-v3/，不改动 build-tvm/
```

reproduce 默认使用随包保存的标准编译输入，不需要重新下载源码。首次运行会下载官方 Solidity 0.8.17 的 soljson 编译器并核对固定 SHA-256；npm 中的 solc 0.8.37 仅作为包装器，不改变实际编译器版本。若要重新从仓库生成，先 checkout 上述固定提交，再设置 PERMIT2_SOURCE 为该仓库路径。不要把不同版本源码和这份验证记录混用。

主网只读重新核验：

```powershell
npm run verify
npm run reproduce
npm run compatibility
```

可设置 TRONGRID_API_KEY 避免公共接口限流；不要填入钱包私钥。主网状态会变化，摘要是读取时的快照，多个调用未固定到同一历史区块。兼容脚本选取近期 USDT Permit 交易；如近期没有合适样本，它会报错，不会伪造成功结果。

TVM 编译：可直接运行 npm run compile:tvm，工具自动从官方 release 下载并验证固定 SHA-256。也可从官方 release 下载 `tv_0.8.25/soljson.js`，与 build-tvm/compiler.json 中保存的 SHA-256 比较，然后执行：

```powershell
$env:TRON_SOLJSON = 'C:\你的目录\soljson.js'
npm run compile:tvm
```

不要把 Foundry 的 EVM 编译产物作为 TRON 部署产物。

## Nile 部署及验收

`prepare-nile-deploy.cjs`、`prepare-nile-action.cjs` 只创建未签名交易，不读取私钥、不广播。“本地 Nile 签名工具”一节的工具可以签名并广播，但只限 Nile，且必须显式加 `--broadcast` 或 `--enable-broadcast`。任何脚本都没有主网部署或广播入口。先准备有 Nile 测试 TRX/资源的部署钱包，在钱包中切换 Nile。

1. 重新核验 Nile Permit2，复现代码：

```powershell
$env:TRON_NETWORK = 'nile'
npm run verify
npm run reproduce
```

Nile 地址为 TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx。核验通过后，reproduction-nile.json 的运行时代码哈希由部署工具再次比对，不匹配即停止。

1. 为测试代币构建未签名部署交易：

```powershell
node scripts/prepare-nile-deploy.cjs token 你的Nile部署地址
```

在钱包接入代码中检查并签署新生成的 unsigned-token.json。签名工具见 wallet-client.mjs 的 signAndBroadcastNileDeployment；必须由用户操作触发。广播响应不等于成功，等待 confirmed/solidified receipt SUCCESS，并从 getcontract 验证部署地址和代码。未签名交易有过期时间，过期后重新生成。

1. 为工厂构建部署交易：

```powershell
node scripts/prepare-nile-deploy.cjs factory 你的Nile部署地址 已部署模拟代币地址
```

同样经钱包检查、签署、确认，再保存已部署工厂地址、编译输入、构造参数。填写配置后运行 node scripts/verify-deployment.cjs 你的配置.json，工具比对 mock、工厂以及已填写 Spender 的完整 TVM 运行时代码（包括填入的 immutable），通过才写出 .verified.json 配置。

本地修订：原交付的 verify-deployment.cjs 查询工厂 `spenderForHash` 时，常量调用没有设置 owner_address，节点返回 “owner_address isn't set”，到不了 Spender 比对。现已在本地修复：用配置中的 deployer 地址作为常量调用的调用方（只标记调用方，不涉及私钥），`verification/SHA256SUMS.json` 中该文件哈希已更新。此修复应回报交付方并入正式版本。也可用 `node scripts/nile-action-cli.mjs 你的配置.json verify-spender`：同样把 immutable 填入产物运行时代码后与链上代码完整比对，并核对工厂注册关系，通过后写出 .verified.json。

1. 复制 nile-config.example.json 并填写真实地址、未来 Unix 秒、唯一 bytes32 policyId。所有占位符都会使工具失败。feeLimit 为 sun，示例 1,000,000,000 sun 是上限，不是预计消耗。networkId 必须是 keccak256(UTF8("TRON_NILE_3448148188"))。

2. 依次创建未签名的 mint 和 create 调用：

```powershell
node scripts/prepare-nile-action.cjs 你的配置.json mint
node scripts/prepare-nile-action.cjs 你的配置.json create
```

mint 由 mock 的部署者签署；create 由配置 deployer 签署。逐笔经钱包核对、签署并确认，再从 Created 事件和工厂 mapping 读取 Spender。不得把服务端给出的任意 Spender 直接交给用户授权。

1. 在应用中打包 wallet-client.mjs，传入注入钱包的 tronWeb、可信配置以及 build-tvm 的 factory/spender/token ABI 和 verification/Permit2.evm.json 的 Permit2 ABI。可信配置的代码哈希应来自独立核验，而不是同一个未受信服务端。

先调用 verifySpender 逐项核验网络、钱包 owner、三份代码哈希、工厂配置、注册关系、Policy hash 和所有 Policy 字段；展示完整规则后，调用 approveBase 请求第一笔交易并等待确认。已有非零且不同额度时会停止，需要用户明确清零后重新授权。

再由用户操作触发 permitAndActivate，传入不晚于 activationDeadline 的 sigDeadline。钱包先签 Permit2 类型消息，再签 owner 激活交易；读取 ACTIVE 后才能显示 STANDING ACTIVE。若在 validAfter 之前激活，应同时显示未来可执行时间。

1. 使用 prepare-nile-action 的 execute 构建固定 operator 的调用，核验到账、两层额度和累计计数。随后验证超单笔、超日限额、跨 UTC 日、预算耗尽、过期、两层授权分别撤回、暂停恢复、永久撤销、nonce 重放、篡改 Policy/签名及错误网络均按预期失败。失败交易必须核对回执和计数未变化。

钱包客户端 wallet-client.mjs 是可集成模块，不是已经发布的网页产品。Policy A 的 owner 侧交易由下述命令行工具用测试私钥签署；Policy B 的 owner 侧经本地 `/owner` 页在 TronLink 中原样运行 wallet-client 的 verifySpender 与 permitAndActivate（底层授权用的是该页的无限额按钮，不是 approveBase）。imToken 中尚未跑过。对未签名 action 交易，可使用钱包的 sign(tx) 后 sendRawTransaction 广播，但必须先在可信应用中核对目标、owner、函数及参数。不要把后台返回的数据直接自动签署。

### 本地 Nile 签名工具

只用于 Nile。启动时用创世区块核对 chainId=3448148188，不符即停止。每笔交易签名前先在节点模拟，再在本地重新编码 calldata，核对签名者、目标、fee_limit、txID 与 raw_data_hex。广播前先写日志，每笔只广播一次；结果不明时查链，不重复发送。日志在 `cache/nile-deploy-log.jsonl` 和 `cache/nile-action-log.jsonl`。

- `.env`（已被 .gitignore 忽略）：`NILE_DEPLOYER_ADDRESS`、`NILE_DEPLOYER_PRIVATE_KEY`。工具核对私钥推导出的地址与 `NILE_DEPLOYER_ADDRESS` 一致，从不打印私钥。当前测试私钥曾以明文传递，视为已泄露，不得持有主网资产或用于主网。
- `node scripts/nile-deploy-cli.mjs token|factory|factoryV3 <模拟代币地址>|status [--broadcast]`：用 `.env` 测试私钥部署 NileMockUSDT、Permit2PolicyFactory 或 V3 工厂（产物取自 build-tvm-v3/）。部署工厂前核对 Nile Permit2 运行时代码哈希与 reproduction-nile.json 一致，且代币是本部署者部署的 NileMockUSDT。不加 `--broadcast` 只构建和检查。
- `node scripts/nile-action-cli.mjs 你的配置.json mint|create|approve|activate|status|verify-spender [--broadcast]`：mint、create 由 deployer 签，approve、activate 由 Policy owner 签，签名地址都必须是 `.env` 地址。create 成功后写入 Spender 并自动执行 verify-spender。activate 读取 Permit2 nonce，sigDeadline 取 activationDeadline 与链上时间 +1200 秒中较早者，签名后核对可恢复出 owner。此工具不提供 execute，execute 必须由 operator 自己的钱包签。
- `node scripts/nile-deploy-server.mjs [--enable-broadcast] [--config 你的配置.json]`：本地签名页 `http://127.0.0.1:8773/`，只监听本机，不读取私钥，由页面中的 TronLink 签名。可部署合约，也可由 operator 调用 execute。execute 只接受 `<配置>.verified.json` 中已核验的 Spender，连接的钱包必须是 Policy operator，金额不得超过单笔上限。不加 `--enable-broadcast` 时只能构建和核对，签名按钮禁用。

operator 通过签名页执行扣款：

1. 运行 `node scripts/nile-deploy-server.mjs --enable-broadcast`。
2. TronLink 切换到 operator 账户和 Nile，打开签名页并连接；页面显示 `role: operator` 才能继续。
3. 输入金额（最小单位，1000000 = 1 USDT），构建 execute。服务端检查 Policy 状态并模拟，页面再按自己的编码独立核对。
4. 对照页面摘要和 TronLink 弹窗中的合约、签名者、费用，勾选确认后签名。TronLink 显示“预计无资产变动”属正常：扣款来自 owner 的授权，operator 只付手续费。
5. 等待回执，Policy 状态自动刷新。签名窗口为 10 分钟，过期需重新构建。

owner 页面（同一服务，需以 `--config <owner 的配置>` 启动；改动路由后须重启服务）：

- `/owner`：在 TronLink 中原样运行 wallet-client.mjs（verifySpender → approveBase → permitAndActivate）。另有本地新增的“无限额授权”按钮（`approve(Permit2, 2^256-1)`，不属于 wallet-client，需单独勾选风险说明；现有非零授权时拒绝，不自动清零）。由 TronLink 直接广播，txID 事后从 owner 链上记录查出写入日志。
- `/owner-v3`：V3 配置专用。页面经 TronLink 节点核验网络、owner、工厂/Permit2/代币代码哈希、工厂配置、V3 policyHash，并用节点模拟 `create` 核对预测的 Spender 地址；随后请求一次 Permit2 签名，服务端以 owner 身份模拟整笔 createAndActivate 后构建 10 分钟有效的交易，页面按本地编码独立核对 calldata、签名者、目标、fee_limit 和 txID，TronLink 签名后先记录再广播一次，之后只查链。
- 启动示例：`node scripts/nile-deploy-server.mjs --config nile-c2-config.local.json --enable-broadcast --port 8776`，打开 `http://127.0.0.1:8776/owner-v3`。

验收与 V3 工具：

- `node scripts/nile-acceptance-cli.mjs 你的配置.json state|probe|signatures|waiting-checks|networks|replay <txID>`：拒绝路径用节点模拟同一调用证明，不签名、不广播；签名篡改用例生成的签名从不广播。`pause|resume|revoke|withdraw-base|restore-base|withdraw-scoped|restore-scoped|failing-execute [--broadcast]` 是 owner 用 `.env` 测试私钥的状态变更。每个结果都与按链上状态预测的结果比对，写入 `cache/nile-acceptance-log.jsonl`，首个不符即记录并停止。
- `node scripts/nile-new-policy.mjs <基础配置> <新配置> --owner T... --max-per-op N --max-per-day N --lifetime N --expiration ISO --activation-deadline ISO [--factory T...]`：复用已部署的工厂、代币、operator、treasury 写出新 Policy 配置，policyId 随机，不覆盖已有文件。
- `node scripts/nile-v3.mjs <配置> prepare|verify`：prepare 核对 Permit2 复现、networkId、代币与 V3 工厂运行时代码（含 immutable）、本地与链上 `policyHashOf` 一致、预测地址与模拟 create 一致，写出 `.verified.json`（spender 为预测地址，`spenderPredicted: true`）；verify 在激活后核对 Spender 代码、登记、状态与 policyHash，不符退出码 2。
- `node scripts/nile-v3-build-check.mjs <配置> --port <端口>`：仅限 owner 为 `.env` 测试账户的 V3 配置。用测试私钥做真实 Permit2 签名，请求服务端构建 createAndActivate，再按页面同样的规则核对；从不签名或广播交易。

其他本地工具：

- `node scripts/prepare-resource-sponsorship.mjs 你的配置.json plan|build|reclaim`：为 owner 的 approve 与 permitAndActivate 规划 Stake 2.0 能量/带宽委托。plan 只读，主网和 Nile 均可；build、reclaim 只生成未签名交易，且仅限 Nile。`resource-preflight.mjs` 是客户端模块，在请求 owner 签名前检查资源是否足够。
- `node scripts/imtoken-probe-server.cjs [--host 局域网IP]`：imToken 真机探测页，不读取私钥、不连链。真机探测尚未执行。

## Nile 实测记录

时间：2026-10-24 03:25–04:25（Asia/Shanghai），以下回执全部为 SUCCESS。公开地址与哈希另存于 `nile-config.local.verified.json`（不含密钥）。

| 角色 | 地址 |
| --- | --- |
| Nile Permit2 | TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx，运行时代码哈希 `0x0729957730fd345f27cf7939c5811812cfc1648a8caf866ca0c570c9f4ee7510` |
| NileMockUSDT | TQ5KLHUnaGb3gZkAtzrPKhCRP7psYLrdV2 |
| Permit2PolicyFactory | TLEYsqKFUPr7a2bx9rnhpvFqyz76zWStUP |
| Spender | TL1TnMLKsZyB6yQ2FzQGt9MWvyN1PzBBjw |
| deployer / owner | TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD |
| operator | THJ6RGobajQyGUQoQVFA8ZqMtZ48UXGr7s |
| treasury | TBxVsuqWYPrVtG6g1P8CT2hJk5jYXFcK7m |

Policy：单笔 1 USDT、UTC 日 2 USDT、终身 5 USDT；validAfter 2026-10-24 03:46:42，expiration 2026-11-23 03:46:42，activationDeadline 2026-10-27 03:46:42（均为 Asia/Shanghai）。policyId `0x58a28eafa2884823518cad1c206fda5835545bf0c9fe1f87259de8cf8055de0d`，policyHash `0x4b566e28cf70751b2b826d3e8b0820a0840219b30c830276d5dfca7a5eb2e0a6`。

| 步骤 | 签名方式 | txID | 区块 | 能量 | 带宽费 | 总费用 |
| --- | --- | --- | --- | --- | --- | --- |
| 部署 NileMockUSDT | `.env` 测试私钥 | `c364faa13fbe5bdfee5a3c2e929c2ca717d5c4dd70592e4f4602cf2e41924b33` | 72083122 | 352,275 | 2.573 TRX | 37.8005 TRX |
| 部署工厂 | `.env` 测试私钥 | `55d04e28ceee1e4257f3981475ac6fe759e252c374ff8517de49e4323cb8ce43` | 72083143 | 2,092,300 | 11.778 TRX | 221.0080 TRX |
| mint 5 USDT | `.env` 测试私钥 | `66ba57122497b7cbd9ce0b82c0e74771a8f3e96deb0aa5a3eccaa74cb03f7e54` | 72083655 | 20,697 | 0 | 2.0697 TRX |
| create | `.env` 测试私钥 | `a7fe0c5e2e42fa34d624b2e1ad2773e730c7dba58440a034808dd8521059bc70` | 72083683 | 1,537,498 | 0.636 TRX | 154.3858 TRX |
| approve(Permit2, 5 USDT) | `.env` 测试私钥 | `04830659b79de25c9818990b95300c8de56c6607db7ea1eda2c6f8215f3eb9fc` | 72083775 | 20,917 | 0.346 TRX | 2.4377 TRX |
| permitAndActivate | `.env` 测试私钥 | `4ce10bb59d4fe286dac87d77b419c6882a0a2828ac2f8b4ca3a70de2d28f2ce5` | 72083803 | 67,787 | 0.668 TRX | 7.4467 TRX |
| execute 1 USDT | TronLink（operator） | `17c662e08d9320c8893d832d423952a75ff0a90fb1b969994eae7e09a89c3631` | 72084321 | 98,195 | 0（免费带宽） | 9.8195 TRX |

合计约 434.97 TRX。Nile 能量单价为 100 sun；主网价格和资源状况不同，不能直接套用，主网消耗仍需另测。

已确认：

- 模拟代币、工厂、Spender 的链上运行时代码与编译产物一致（Spender 已填入 immutable），Spender 已在工厂登记。
- 激活后状态为 ACTIVE，Permit2 二级额度 5 USDT，expiration 与 Policy 一致，nonce 变为 1。
- execute 后：已扣 1 USDT，owner 余额 4 USDT，treasury 余额 1 USDT，Permit2 二级额度与底层 allowance 均为 4 USDT。execute 模拟能量与实际消耗一致。
- 签名页的拒绝路径只在本地测试过，未上链：金额超单笔上限、连接的钱包不是 operator、伪造的执行记录。

Policy A 后续交易（`.env` 测试私钥为 owner，operator 用 TronLink；2026-10-24 05:07–06:01 Asia/Shanghai）：

| 步骤 | txID | 区块 | 能量 | 总费用 | 结果 |
| --- | --- | --- | --- | --- | --- |
| execute #2，1 USDT（operator，TronLink） | `b0811faa7342ef852cb5474f91328d33572ff2805cf0cead0b5bc20d53f5eef6` | 72085167 | 53,195 | 5.6335 TRX | SUCCESS，当日额度 2 USDT 用满 |
| 暂停 setPaused(true) | `48e9e7405da0dbf988a16079185aef688420e4ab7a5b727d4d1e73c152f51cf9` | 72086211 | 6,757 | 0.9897 TRX | SUCCESS |
| 恢复 setPaused(false) | `66d0a5f3d799ca197c03f5f3a763a7f46b98c2eb2c1ab24e34715a8c73de99d0` | 72086225 | 6,757 | 0.9897 TRX | SUCCESS |
| 故意失败：owner 调用 execute | `c47ec23170dc9c73c470b5081b53e997a5703e477ca33bf7e6f390d27315f1dd` | 72086239 | 6,422 | 0.9562 TRX | REVERT "operator only"，计数未变 |

A 当前：ACTIVE、未暂停，totalSpent 2 USDT，UTC 日 20749 已花 2 USDT，底层与二级额度均 3 USDT，owner 余额 3 USDT。

### Policy B（V2，owner 为 TronLink 新账户）

owner `TSkZdkY7VSkMGto9gisVnxhKFgiGcJzbF7`，Spender `TSQXzwjaarLusika6cbn8Ua6Qyt38Lm41W`，工厂与 A 相同。单笔 1 USDT、UTC 日 2 USDT、终身 2 USDT；validAfter 2026-10-24 05:09:23，activationDeadline 11:00，expiration 12:00（Asia/Shanghai）。policyId `0x233d82afca73ccbed6106bb24d918c673a312f38517911f7ad4678bb708326ec`，policyHash `0x9efc7d27937e69619d1dd0a43690e1407631f5d0a0482c8db0e331c0fd7eb672`。

| 步骤 | 签名方式 | txID | 区块 | 能量 | 总费用 |
| --- | --- | --- | --- | --- | --- |
| mint 2 USDT | `.env` 测试私钥 | `af46e326db2c3c8b60bfe0da0a5554828232478cd75860a6d97cce54cc64db91` | 72085245 | 20,697 | 2.4157 TRX |
| create | `.env` 测试私钥 | `3290d0b379ac6992019c4c0144002e711d7de95005310de42af6300d392a8bbd` | 72085259 | 1,537,498 | 154.3858 TRX |
| approve(Permit2, 2^256-1) | TronLink（owner，/owner 页无限额按钮） | `c3a06548d2da93d3041fb4d0c95fc7fc4c84556ab5427d9ebf4ddc4adcc9e5ce` | 72085889 | 20,917 | 2.0917 TRX |
| permitAndActivate | TronLink（owner，wallet-client） | `f83aa85baf471c17c0a830de3d0b516d21938c9a5e4465a20aa89c5cb859d7e2` | 72085971 | 67,787 | 7.4467 TRX |
| execute 1 USDT | TronLink（operator） | `7446b6c40ec91af96a2c760b8a34029d09722fc63d45ee5f4f58548f60ad578d` | 72086148 | 83,195 | 8.6335 TRX |
| execute 1 USDT | TronLink（operator） | `6cdff8bc6e1c656e3a785fa1f52458cd726ec85aefc201313f89caa4687f403f` | 72086162 | 53,195 | 5.6335 TRX |

两笔 execute 相隔约 40 秒，均经签名页分别确认，签名页按设计允许重复执行（每笔都需单独确认）。B 的终身预算 2 USDT 已用完，owner 余额 0；B 已于 12:00 到期。

### V3 部署（本地新增）

| 步骤 | 签名方式 | txID | 区块 | 能量 | 带宽费 | 总费用 |
| --- | --- | --- | --- | --- | --- | --- |
| 部署 Permit2PolicyFactoryV3 `TCRMqc6jWtmWisRE2yN42kFaH3FbZLu76E` | `.env` 测试私钥 | `9ac29cc6278ca6438bf4b4fcdd29e6ae8bfb5de60a19edbc11d538e547c78640` | 72086481 | 2,364,809 | 13.286 TRX | 249.7669 TRX |
| 为 Policy C mint 2 USDT 给 TSkZ… | `.env` 测试私钥 | `140c0fd0ccfcc209fbfa2cbc651a68fa6a1d71b7aebf6a4fa84fa37610baddd8` | 72086557 | 20,697 | 0.346 TRX | 2.4157 TRX |

- Policy C（policyId `0x39e0ef18…`，预测 Spender `TDGqnGacvpgD53aktnme7uXpKZ4pW1md4k`）的 activationDeadline 为 2026-10-24 20:00，owner 页面就绪前已过期，已放弃。链上从未创建 Spender、owner 未发过交易，无任何链上效果。
- 替代为 Policy C2：`nile-c2-config.local.json`，owner 仍为 TSkZ…，单笔 1 / 日 2 / 终身 2 USDT，activationDeadline 2026-10-25 20:00，expiration 2026-10-31 08:00（Asia/Shanghai）。预测 Spender `TR5VH9PMyUv4NCfGkZAzxVdvb88GkGeGzx`，policyHash `0xbb8a82351125fc46789b340eee9220c9af754591131a9240a82d7d3f12827e56`，prepare 全部通过。尚待 owner 在 `/owner-v3` 实跑。
- 服务端构建路径已用真实 Permit2 签名演练（仅模拟的 Policy D，owner 为 `.env` 测试账户）：整笔 createAndActivate 模拟成功（1,737,741 能量），交易 10 分钟有效，页面同款本地核对全部通过，未签名、未广播。无效签名在模拟阶段即被拒（Permit2 `InvalidSignature()`），不会构建交易。

## Nile 验收结果

“模拟”指在 Nile 节点上用真实调用方地址做 constant call，证明该调用会以指定原因回滚；“上链”指实际交易并核对回执。全部结果见 `cache/nile-acceptance-log.jsonl`。

| 场景 | 方式 | 结果 |
| --- | --- | --- |
| 超单笔（1,000,001）、金额 0 | 模拟（A、B） | "operation limit" |
| 超 UTC 日限额（当日已花 2 USDT 后 execute 1） | 模拟（A、B） | "day limit" |
| 非 operator 调用 execute | 模拟＋上链一笔故意失败交易（A） | "operator only"；上链回执 REVERT，计数未变 |
| 非 owner 暂停、撤销 | 模拟（A、B） | "owner only" |
| 暂停后 execute | 上链暂停后模拟（A） | 5 个金额的 execute 全部 "inactive"，其余角色检查不变；随后上链恢复 |
| 错误 policyHash、激活后重复激活 | 模拟（A、B） | "policy hash"、"not waiting" |
| 待激活阶段的拒绝路径 | 模拟（B，激活前） | 非 owner、篡改 policyHash、permit 指向其他 spender/token、额度或期限不符、sigDeadline 超出或已过、非 owner 私钥签名、底层授权不足，均按预期拒绝 |
| 篡改签名（翻转 1 位、截短、签名后改额度、他人私钥） | 模拟（A） | InvalidSigner / InvalidSignatureLength |
| 错误网络（主网 chainId、主网 Permit2 地址做签名域） | 模拟（A） | InvalidSigner；工具的网络守卫拒绝主网与 Shasta，只接受 Nile |
| sigDeadline 已过 | 模拟（A） | SignatureExpired |
| nonce 重放 | 模拟（A、B） | 重放激活交易 "not waiting"；直接向 Permit2 重放已用签名：A（已过 sigDeadline）SignatureExpired，B（sigDeadline 内）InvalidNonce |
| 暂停 / 恢复 | 上链（A） | 均 SUCCESS，恢复后状态 ACTIVE，计数不重置 |

尚未覆盖：跨 UTC 日执行、预算耗尽的链上探测、到期（"period"）、两层授权分别撤回与恢复、永久撤销、注册表 `RETIRED`（与暂停、撤销分别记录，不视为同一种链上效果）。B 已过期，按 execute 的检查顺序（期限先于终身额度）对 B 探测会先报 "period"，预算耗尽需在 A 或 C2 上验证；两层授权撤回须在当日额度未满时做，否则先报 "day limit"。

## 实测发现

- TronLink approve 弹窗默认是“自定义授权额度”且输入框为空，单位含义不明确（输入 2000000 可能被理解为代币数量而非最小单位）。“信任该合约并授权默认值”显示的是原始数值；对未知代币符号显示为 `undefined`，并提示“对未知授权存在风险”。产品界面应在签名前自行展示额度与单位，并提示用户选择默认值。
- 经 tronWeb `.send()` 由 TronLink 广播的交易约在构建后 60 秒过期；在弹窗打开期间截图或等待会出现 “Transaction expired”（链上查无此交易，可安全重做）。服务端构建的交易用 `extendExpiration` 延长到 10 分钟，V3 页面与 operator 签名页均采用此方式。
- 无限额底层授权（B 采用）：同一 owner 以后的 Policy 不必再做底层授权（V3 因此可以只签一次、发一笔），但底层不再限额，任何经 Permit2 签过的授权（含钓鱼签名）都可在其范围内支取该代币全部余额；单个 Policy 的单笔/日/终身额度仍由 Spender 限制。
- 底层授权是 owner 对 Permit2 的单一额度，由同一 owner 的所有 Policy 及其他经 Permit2 的授权共用；B 与 C2 共用 TSkZ… 的无限额授权。有限额授权时，一个 Policy 的扣款会减少其他 Policy 可用的底层额度。
- NileMockUSDT 的 approve 要求先清零再设新非零值，且 transferFrom 在额度为最大值时也会递减（B 的底层额度现为 2^256-1 减 2,000,000）。主网 TRON USDT 在额度为最大值时不递减，二者行为不同，Nile 结果不能直接套用。
- execute 能量取决于新写入的存储槽：A 首笔 98,195（treasury 首次入账、计数首次写入）；B 首笔 83,195（treasury 已有余额）；同一 Policy 同日后续 53,195。
- `/owner-activity` 把 owner 的所有 approve 都记为 `stage: 'wallet-client'`，包括 /owner 页无限额按钮发出的那笔（B 的 `c3a06548…`），这笔实际并未经过 wallet-client.approveBase。

## 尚待完成

- Nile 验收剩余项：跨 UTC 日执行（A，operator 用 TronLink）、两层授权分别撤回与恢复（A）、永久撤销（A）、预算耗尽链上探测、到期探测；注册表 `RETIRED` 单独记录。
- V3：owner 在 `/owner-v3` 用 TronLink 完成 C2 的一签名一交易，随后 `nile-v3.mjs verify`、重放与 operator 执行。
- imToken 真机探测与 owner 侧完整流程（TronLink 已跑通一次）。
- 主网资源消耗测量（主网 TronGrid 不提供 estimateenergy），含 V2 与 V3。
- verify-deployment.cjs 的本地修复回报交付方并入正式版本。
- 项目资源委托服务的部署、完整产品界面及生产运维。
- 独立审计与主网上线决定（当前 NOT APPROVED）。

这些步骤需要测试钱包和资源或进一步产品范围，不能仅凭本地测试通过标记完成。

官方与项目来源：

- <https://tether.to/en/supported-protocols/>
- <https://developers.tron.network/docs/trc20-protocol-interface>
- <https://github.com/sun-protocol/sunswap-permit2/tree/67b1f91662424416e50d05d734f9fd3856039cc5>
- <https://github.com/tronprotocol/solidity/releases/tag/tv_0.8.25>
- <https://github.com/tronprotocol/tips/issues/728>
- <https://support.token.im/hc/zh-cn/articles/58079039507865> （imToken：DAppso 免 TRX 转账，2026-07-18）
- <https://gasfree.io/specification?lang=en-US> （GasFree 规范）
- <https://tron.guide/ecosystem/gasfree/> （生态整理站点，非规范原文，仅作参考）
