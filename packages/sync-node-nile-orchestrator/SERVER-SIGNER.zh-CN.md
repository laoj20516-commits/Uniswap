# 独立服务端账户签名

实现：`src/server-account-signer.mjs`，包导出 `@syncnode/nile-orchestrator/server-signer`。

此模块与 TronLink 完全独立，不控制扩展、不模拟弹窗、不读取钱包凭据。后台按预先配置的策略无人值守签名。没有 HTTP 签名接口、定时任务、真实广播或自动扫描证据目录；没有接入当前 8767 页面。服务端构造交易后可以在内部调用它，签名结果仍可交页面确认后进入原中继，不能跳过原中继的确认。

## 配置与调用

准备全新独立 Nile 账户，通过部署系统的秘密配置注入 `SYNCNODE_NILE_SIGNER_KEY`。不要使用曾在聊天中披露的账户；模块明确拒绝该旧账户。不要把密钥放进源码、命令行参数、请求体或证据目录。软件环境变量后端属于进程内热密钥，不是 HSM/KMS；生产部署还需独立密钥托管、访问控制和运维评审。

```js
import { ServerAccountSigner, environmentSigningBackend } from '@syncnode/nile-orchestrator/server-signer';
import { NileNode } from '@syncnode/nile-orchestrator';

// account 和 recipient 是部署配置中的真实新账户及允许的收款地址。
const policy = {
  network: 'nile', account, recipients: [recipient],
  maxTrxSun: 1000000, maxUsdtUnits: 1000000,
  maxFeeSun: 20000000, reservedFeeSun: 1000000,
  maxSignatures: 3, expiresAt: approvedExpiryTimestamp,
};
const signer = new ServerAccountSigner({
  directory: './cache/server-signer', node: new NileNode(), policy,
  backend: environmentSigningBackend({account}),
});
try {
  // unsignedTransaction 应来自服务端可信交易构造流程，而非任意公网输入。
  const evidence = await signer.sign({requestId: businessRequestId, tx: unsignedTransaction});
  // 在页面展示 evidence.signed、signers、txID、evidenceId，另行取得提交确认。
} finally { signer.close(); }
```

策略需要由部署者预先批准，不接受客户端临时扩大权限。模块仅签 owner permission 0、单一 owner 密钥且阈值/权重均为 1 的账户。允许原生 TRX 转账和固定 Nile USDT 的 canonical transfer；拒绝 approve、任意合约调用、消息签名和 TIP-712。

权限修改（`AccountPermissionUpdateContract`）默认拒绝。策略写入可选的 `permissionTarget`（`{owner, actives, witness?}`）后，服务端会不经人工确认直接签名，但只签与该目标逐字段一致的交易。签名前，`restriction()` 会以固化回读的当前权限为基线复核目标：owner 和 witness 必须不变，active 的 key、权重和槽位必须不变，阈值不得降低，operations 只能减少。每份策略只签一次权限修改，签名失败或交易过期都不会重签，需要换新策略和新签名目录。签名器仍不广播；修改权限会按链上 `getUpdateAccountPermissionFee` 扣固定费用，余额预检由构造和提交环节负责。USDT 策略单位为 6 位小数最小单位。TRX/USDT 上限是每笔上限，总次数以持久化 maxSignatures 限制；因此累计签名金额最多为每笔上限乘以总次数，不是按天额度。没有额度自动重置。

maxFeeSun 为本地费用策略：USDT fee_limit 不超过 maxFeeSun 减 reservedFeeSun，TRX 不存在相同的链上绝对费用封顶。它不保证实际总手续费，未做余额、资源、代币状态和费用估算；这些仍应由可信构造与提交前预检完成。创世块核验来自所配置只读节点，不是离线交易本身的链 ID；新账户仅用于 Nile，不跨网复用。

## 保存与恢复

专用目录使用现有 TrialJournal，完整签名证据写入哈希链并 fsync，密钥不写入。相同 requestId 与相同交易返回已有证据；不同交易复用 ID 拒绝；不同 ID 重复同一 txID 拒绝。失败/未知签名也占用次数，重启不自动重签。策略哈希必须与历史一致，不能通过重启静默提高额度。写盘异常停止实例，恢复前需人工核对；异常退出残留锁也需人工核对，不能直接删除队列重置额度。

不要把这些文件当作待广播队列：签名可能在过期前被持有者提交。文件未加密，Windows 文件访问权限需部署者配置。哈希链不是独立防篡改证明，也不防止有权限的操作者回滚/删除全部状态。没有完整生产级密钥轮换、KMS 接入和服务鉴权实现。

## 本轮验收

只用公开一次性测试密钥和内存模拟链完成密码学签名，未使用聊天中披露的私钥，未请求真实钱包、未真实广播。测试覆盖保存/重启去重、白名单、限额、禁止改权、拒绝已签名输入、失败不重签、网络/过期检查及 USDT 费用上限。

## 专用页面和服务已接入（2026-11-03）

本节替代前文“未接入网页/HTTP”的早期状态。新增 `ServerSigningWorkflow`、`createSigningHttpServer` 和 `tools/serve-server-signing.mjs`，独立使用 8768 端口，原 8767 TronLink 服务保持原状。

流程：页面提交币种、白名单收款地址、最小单位数量 → 服务端只读预检并构造交易 → 独立密钥后端签名并保存 → 页面展示交易、恢复地址与证据 ID → 用户勾选并输入 `BROADCAST <本次 txID>` → 中继入队和提交 → 用户查询结果。前端不持有私钥、不接收完整签名原文；服务端只接受付款字段，不接受网页传入私钥或任意原始交易。提交按钮绑定服务端已有的签名请求及 txID。

### 本地模拟使用

在包目录执行 `npm run demo:server-signer --workspaces=false`，打开 <http://127.0.0.1:8768/> 。仅模拟 TRX 流程，使用公开一次性测试密钥，绝对不要向展示账户充值。模拟不会访问外部节点或广播真实交易。页面可完整体验自动签名、证据展示、确认提交和回读。模拟链进程内存不持久化；中继与签名队列持久化，但模拟链重启后不再保留之前的交易回执。

### 接入真实独立 Nile 账户

1. 在你自己的安全环境创建全新独立账户并备份密钥。通过秘密配置注入进程环境变量 `SYNCNODE_NILE_SIGNER_KEY`，不要通过聊天、页面或命令行参数提供密钥。自行在 Nile 激活账户并准备测试 TRX/USDT。
2. 将前文 policy 对象保存为本机 JSON，例如 `cache/server-signing.policy.json`。填写真实新账户和收款白名单、各限额及 expiresAt 毫秒时间戳。配置不包含私钥。maxSignatures 是整个日志生命周期累计次数，不是每天。
3. 在包目录执行 `node tools/serve-server-signing.mjs --policy cache/server-signing.policy.json`。默认只构造、签名、保存，真实广播关闭。
4. 若你决定部署真实 Nile 中继，用 `node tools/serve-server-signing.mjs --policy cache/server-signing.policy.json --enable-nile-broadcast` 启动。即使启用，该服务仍必须收到每笔页面确认才提交；启动本身不会签名或广播。
5. 在普通浏览器访问 <http://127.0.0.1:8768/> ，不需要 TronLink。页面中只需提交符合策略的付款请求，签名由服务端完成。页面确认前应核对 expected 中的完整交易字段。请求失败后可刷新并选择已有请求，点“恢复所选签名请求”；结果未知时模块仍会拒绝自动重签。

本轮没有创建或配置真实新账户，也没有注入真实私钥或启用真实中继。已启动的实例是本地模拟模式。

### 自动提交和自动串联（`--auto-submit`）

启动时加 `--auto-submit` 后（需要同时加 `--enable-nile-broadcast`，或者用 `--demo`），workflow 会自行生成 `RELAY` 和 `BROADCAST` 两个确认串：签名后直接入队提交，页面不再需要逐笔确认。中继规则不变：提交 I/O 之前先把状态落盘为 `submission-unknown`；超时、响应丢失或进程重启后都不会自动重发，只能通过固化回读确定结果。

- 权限修改请求：`{requestId, asset:'PERMISSION'}`。只有策略带 `permissionTarget` 时才可用，请求里不能带收款地址或金额。构造前会以固化回读的当前权限为基线做 `restriction()` 复核。
- 余额预检：构造时预检一次，每次提交前再预检一次。要求余额不少于 `maxFeeSun` 加 TRX 金额；权限修改还要加上链上 `getUpdateAccountPermissionFee`，这个值从 `wallet/getchainparameters` 实时读取。余额不足时不入队，也不提交。
- 自动串联：`POST /api/chain {chainId, steps}`，最多 4 步，其中权限修改最多 1 步。各步的请求 ID 为 `<chainId>-<序号>`。下一步只在上一步固化回读为 `verified` 之后才构造和签名，因为在那之前链上状态还没确定。出现以下情况时，串联停止且不重发，需要人工核对：
  - 某一步链上执行失败（`failed`）；
  - USDT 回读的 Transfer 事件与请求不符（`readback-mismatch`）；
  - 交易过期 5 分钟后仍未在固化区块找到；
  - 连续 5 次出错。
- 驱动方式：由服务端定时器轮询推进（默认每 3 秒一次）。`close()` 会清除所有待执行的定时器。服务启动时调用 `start()`，从日志恢复仍在运行的串联；恢复时已经越过 `queued` 的交易只做回读，不会重发。`POST /api/advance {chainId}` 可以手动推进一步。

整条串联仍是非原子的：权限修改和转账是两笔独立交易，前一笔上链后不会回滚。

### KMS 密钥托管（`--kms-key-id`）

`src/kms-signing-backend.mjs` 提供 `kmsSigningBackend({account, keyId, client})`，接口与 `environmentSigningBackend` 相同（`{account, sign}`），所以 `ServerAccountSigner`、workflow 和中继都无需改动。私钥在 AWS KMS 内生成且不可导出，进程里只有 key ID，没有任何密钥材料。

启动时：

- 调用 `GetPublicKey`，要求 `KeySpec` 为 `ECC_SECG_P256K1`（secp256k1），`KeyUsage` 为 `SIGN_VERIFY`，并且允许 `ECDSA_SHA_256`。
- 从 SPKI 公钥推导出 TRON 地址，这个地址必须等于策略里的 `account`，且不能是已泄露的账户。
- 不满足任何一条都拒绝启动。

每次签名时：

1. 先确认 txID 等于 raw_data_hex 的 SHA-256，不符合就不调用 KMS。
2. 以 `MessageType: DIGEST` 把 32 字节的 txID 交给 `Sign`。
3. 严格解析 KMS 返回的 DER 签名：只接受 SEQUENCE{r, s}，整数必须是最小编码、取值在曲线阶范围内，后面不能有多余字节。
4. 把 s 规范到低位：s > n/2 时取 n − s。
5. 依次尝试恢复位 v = 27 和 28，选出能恢复到本账户地址的那个，拼成 TRON 需要的 65 字节格式 r‖s‖v。
6. 最后用现有的 `verifySignature` 再校验一遍。

为什么必须是 `ECC_SECG_P256K1` 和 `DIGEST`：

- TRON 和以太坊、比特币一样用 secp256k1 曲线：地址由 secp256k1 公钥推导，节点用 secp256k1 从签名恢复地址。KMS 里名字很像的 `ECC_NIST_P256`（secp256r1 / P-256）是另一条曲线，用它签出的签名恢复不出本账户地址，节点不会接受。
- P-256 在 TRON 上不能当普通地址的交易签名密钥，但可以当合约账户的签名人。`packages/sync-node-tron/README-CN.md` 对照 TRON 官方文档写明「K1 = secp256k1；passkey = secp256r1，两套曲线」：节点用 secp256k1 恢复地址来验证原生交易签名；P-256 签名只能由合约通过 TIP-7951 的 `P256VERIFY`（地址 0x100）验证。SyncAccount 在 Nile 上用 passkey 授权就是走这条路，执行地址是合约账户 S，不是原来的钱包地址。服务端签名器签的是普通地址自己的原生交易（`TransferContract`、`TriggerSmartContract`、`AccountPermissionUpdateContract`），所以只能用 secp256k1。
- 本仓库其他签名路径也一样，最后签交易的都是 secp256k1 私钥，区别只在私钥放在哪里：
  - TronLink：passkey（P-256，ES256）只用来解锁本地金库，解出 K 后再解 keyring，取出 secp256k1 私钥签名（见 `packages/sync-node-tron/TronLink-解锁实现流程与验证.zh-CN.md` §4–§5）。
  - B 模式：沿用同一条「密码或 passkey → K → keyring → 原地址私钥 → 内存签名器」链路（见 `packages/sync-node-tron/B模式_TronLink机制实现.zh-CN.md`）。
  - `/local-wallet`：使用受 ACL 保护的私钥文件（见 `packages/sync-node-tron/README.zh-CN.md`）。

  这些路径里，签名时私钥都在本机进程内存中；KMS 后端把 secp256k1 私钥留在 KMS 里，进程只持有 key ID。签名前后的核对和 `/local-wallet` 相同：先核对 txID 等于 sha256(raw_data)，签名后从签名恢复地址，比对必须是本账户。
- `ECC_SECG_P256K1` 在 AWS KMS 里只支持 `ECDSA_SHA_256` 一种签名算法。TRON 的 txID 本身就是 raw_data 的 SHA-256，签名对象就是这 32 字节。如果用 `MessageType: RAW` 把 txID 交给 KMS，KMS 会再做一次 SHA-256，签的是 sha256(txID)，结果无法通过验证。所以要用 `DIGEST`，告诉 KMS 输入已经是摘要，不再哈希。
- 低位 s 不是节点的要求，而是本包本地验签的要求。KMS 不保证返回低位 s；本包的 `verifySignature` 基于 tronweb 的 `ecRecover`，它底层用的 ethers v6 会直接拒绝高位 s（报错 `non-canonical s`），所以必须先规范到低位，才能完成本地恢复和校验。测试会把高位 s 规范化，然后断言结果与 tronweb 本地签名逐字节相同。
- java-tron 本身接受高位 s，Nile 实测确认（`tools/verify-nile-high-s.mjs`，使用一次性测试账户）：
  - 只把高位 s 的版本广播出去（1 SUN，txID `8be3544d…4c3f`），交易在固化区块 72427731 里执行成功，链上保存的就是这份高位 s 签名，trongrid 和 nileex 两个节点读到的结果一致；
  - 随后用同一 txID 的低位 s 版本再广播一次，节点返回 `DUP_TRANSACTION_ERROR`。

  TRON 的 txID 不包含签名，所以把 s 改成 n − s 得到的仍是同一笔交易：节点按 txID 去重，不会扣第二次款。源码层面也对得上：java-tron 的 `checkWeight` → `signatureToAddress` 只检查恢复位 v 和 `1 ≤ s < n`，低位 s 只在它自己签名时由 `toCanonicalised()` 生成。

### 本地 OpenSSL 验签工具（`npm run verify:openssl`）

`src/openssl-signature.mjs` 不经过 tronweb 和 ethers 的签名代码，独立核对 TRON 交易签名。它和节点一样接受高位 s，可以用来检查 tronweb 拒收的签名，也可以复核 KMS 或其他签名器的输出。

1. 核对 txID 等于 raw_data_hex 的 SHA-256。
2. 解析 65 字节签名：r 和 s 必须在 1 到 n − 1 之间，v 只能是 27 或 28。
3. 用 BigInt 实现的 secp256k1 公钥恢复，按 Q = r⁻¹(sR − eG) 算出候选公钥。
4. 由 Node 内置的 OpenSSL 用这个公钥对 raw_data 做 ECDSA_SHA_256 验证。签名是否成立以 OpenSSL 的结果为准：恢复算法一旦出错，得到的公钥就过不了这一步。
5. 只有地址编码（keccak256 加 0x41 前缀）用 tronweb 的 `computeAddress`，因为 Node 内置的 OpenSSL 3.0 没有 keccak256。

输出包括签名者地址、公钥、是否高位 s、规范化后的低位 s 签名，以及 `opensslVerified`。

```powershell
node tools/openssl-verify.mjs --record cache/nile-high-s/<txID>.json   # 从 Nile 只读取回原交易，核对链上签名和记录里的高位、低位两份签名
node tools/openssl-verify.mjs --txid <txID> --expect <地址>            # 只读核对 Nile 上任意一笔固化交易
node tools/openssl-verify.mjs --tx signed.json --signature <65 字节 hex> # 离线核对本地已签名交易，可附加额外签名
```

只要有一份签名没有通过 OpenSSL 验证，或者签名者与 `--expect` 指定的地址不符，退出码就是 1。工具只读，不签名，也不广播。测试 `test/openssl-signature.test.mjs` 覆盖以下内容：

- tronweb 签出的低位 s 签名和翻转后的高位 s 签名；
- 上面那笔 Nile 交易的真实数据；
- OpenSSL 自己签的随机签名，两种恢复位都覆盖到；
- 越界、格式错误、r 不在曲线上、txID 不匹配等拒绝情况；
- 篡改 raw_data 后，签名不会被算到本账户名下。这和 `packages/sync-node-tron/README-CN.md` §2.4 讲的不是一回事：那里是 P-256 签名在合约里的 low-s 要求，属于 OpenZeppelin `P256` 库的策略，不规范化链上会直接失败。
- 测试 `OpenSSL ECDSA_SHA_256 over raw_data …` 用 Node 自带的 OpenSSL（不经过 tronweb）独立验证了这三点：对 raw_data 做 secp256k1 ECDSA-SHA256 的签名能通过 `verifySignature`，这与 KMS 用 `DIGEST` 签 txID 的效果相同；对 txID 再哈希一次的签名会被拒绝；P-256 签名会被拒绝。

KMS 调用超时或报错时，签名器保留预留记录，并且从不自动重签。这和环境变量后端的规则相同。

启动示例：

```powershell
$env:AWS_REGION = "ap-east-1"   # 凭据走 AWS 标准链：环境变量、profile、SSO 或实例角色
node tools/serve-server-signing.mjs --policy cache/server-signing.policy.json --kms-key-id alias/syncnode-nile --enable-nile-broadcast --auto-submit
```

`--auto-submit` 和 `--enable-nile-broadcast` 同时使用时，必须提供 `--kms-key-id`，否则拒绝启动：无人值守的真实广播不能使用常驻进程内存的私钥。手动确认模式和仅签名模式仍可使用 `SYNCNODE_NILE_SIGNER_KEY`。

创建 KMS 密钥时选择非对称、签名和验证用途，规格为 `ECC_SECG_P256K1`。给服务运行身份的 IAM 策略只授予该密钥的 `kms:GetPublicKey` 和 `kms:Sign` 两个权限，可以再加上 `kms:SigningAlgorithm = ECDSA_SHA_256` 条件；不要授予 `kms:*`。KMS 公钥对应的 TRON 地址需要自行在 Nile 激活并充值测试币，之后写进策略的 `account`。Azure Key Vault 的 `P-256K` 和 Google Cloud KMS 的 `EC_SIGN_SECP256K1_SHA256` 也支持 secp256k1，但本包目前只实现了 AWS KMS 客户端。

### 持久化和服务边界

各模式分别使用 `cache/server-signing-demo/` 与 `cache/server-signing-live/`，目录下 signer、workflow、relay 的日志独立。请求 ID 幂等；服务端构造的金额和收款地址必须与请求完全一致，即使节点返回的其他交易也符合白名单仍拒绝。签名生成后发生响应丢失，原请求可以恢复，不重建 txID 或重签。超时结果通过回读处理，不自动重发。USDT 回读还要求唯一且精确匹配的 Transfer 事件，不能只依赖执行成功状态。

服务仅监听 127.0.0.1，校验 Host、Origin、页面会话 token、请求大小，页面禁止外部脚本和外部网络连接，私钥不接受 HTTP 输入。不支持公网部署、多人登录、TLS、反向代理信任或完整操作员鉴权；不要直接暴露公网端口。同一台电脑的其他本地程序不受这种会话机制隔离。真实密钥托管、备份、轮换和部署访问权限仍需自行落实。
