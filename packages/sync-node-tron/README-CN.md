
# 上游文档地图

| 主题 | 官方文档 | 对应本仓库 |
| --- | --- | --- |
| TRON CREATE2（0x41） | [TIP-26](https://github.com/tronprotocol/TIPs/blob/master/tip-26.md)、[TVM 差异说明](https://developers.tron.network/v4.7.2/docs/tvm)、[迁移指南](https://developers.tron.network/docs/migrating-eth-contracts-to-tron) | 工厂 `predictAccount`、反事实地址 TF2GGX |
| TRON P-256 预编译 | [TIP-7951](https://github.com/tronprotocol/tips/blob/master/tip-7951.md)、[TRON Opcodes · P256VERIFY](https://developers.tron.network/docs/opcodes)、[java-tron v4.8.2 / Pyrrho](https://tronprotocol.github.io/documentation-en/releases/versions/v4.8.2/) | `P256Native._rip7212` → `staticcall(0x100)` |
| 以太坊同接口规范 | [EIP-7951](https://eips.ethereum.org/EIPS/eip-7951)（修 RIP-7212）、[RIP-7212](https://github.com/ethereum/RIPs/blob/master/RIPS/rip-7212.md)（L2 先落地） | 注释里写的 “ported from OZ EVM P256 / RIP-7212 探测” |
| P256 / WebAuthn 库语义 | [OpenZeppelin Docs · P256](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography)、[Utilities · P256 Signatures](https://docs.openzeppelin.com/contracts/5.x/utilities)、[WebAuthn.sol](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.6.1/contracts/utils/cryptography/WebAuthn.sol) | `verify` / `verifyWebAuthn` |
| WebAuthn 标准 | [W3C WebAuthn Level 2](https://www.w3.org/TR/webauthn-2/) | challenge、UP/UV、`webauthn.get` |
| TRON 地址 / 曲线 | [Accounts and keys](https://developers.tron.network/docs/account) | K1 = secp256k1；passkey = secp256r1，两套曲线 |

---

## 1. TIP-26 CREATE2：为什么 TF2GGX 能“先算地址再部署”

*官方规定（TIP-26 / TRON 文档）**

地址公式是：

```text
keccak256(0x41 ‖ address ‖ salt ‖ keccak256(init_code))[12:]
```

- 前缀是 **`0x41`**，不是以太坊 CREATE2 的 **`0xff`**。  
- 官方迁移文档写明：用以太坊公式或以太坊版 OZ `Create2` 预测 TRON 地址会错；要用 `@openzeppelin/tron-contracts` 的 `Create2`，或自己把前缀改成 `0x41`。  
- 动机（TIP-26 Abstract）：可以在合约还不存在时，先对“将来一定只会由这段 initcode 部署出来的地址”做交互——也就是**反事实账户**。

*落到 SyncAccount**

- 工厂 + 实现 + 初始签名人（passkey / TC9FRA…）+ 门槛 + salt → 唯一地址 `TF2GGX…`。  
- 8792 上 create 那笔：`createAndExecuteWithSignatures` = TIP-26 部署 + 同一笔里执行 `approve`。  
- 这对应 README-CN **第 1 项**。

---

## 2. TIP-7951 / EIP-7951：`P256VERIFY` 在链上验 secp256r1

### 2.1 官方动机

TIP-7951 / EIP-7951 Abstract 写得很直白：

> 在 secp256r1（P-256 / prime256v1）上高效做 ECDSA 验签，以支持 Apple Secure Enclave、Android Keystore、**FIDO2 / WebAuthn** 等硬件产生的签名。

TRON 账户文档同时写明：普通地址密钥是 **secp256k1**。  
所以：钱包 K1 用 `ecrecover`；passkey 必须用另一条曲线——这就是为什么需要 `0x100`，而不是复用 `ECRECOVER`。

### 2.2 接口（与 `P256Native._rip7212` 逐字节一致）

[TRON Opcodes](https://developers.tron.network/docs/opcodes) / TIP-7951 / EIP-7951 约定：

| 项 | 官方规定 | `P256Native` |
| --- | --- | --- |
| 地址 | `0x000…0100`（`0x100`） | `staticcall(..., 0x100, ...)` |
| 输入 | 恰好 **160 字节**：`h ‖ r ‖ s ‖ qx ‖ qy`（各 32） | `mstore` 五段，长度 `0xa0` |
| 成功输出 | 32 字节 `0x…01` | `mload(0x00)` 非零即 valid |
| 失败 | **返回空字节，不 revert** | 读到 0 → valid=false；再靠 Wycheproof 探测区分“无预编译” |
| Energy / gas | TRON：**固定 6900 Energy**；EIP-7951：**6900 gas**（RIP-7212 L2 曾是 3450） | Nile 探测 Energy 与官方量级一致 |
| 开关 | 与 Osaka 一起，提案参数 **`ALLOW_TVM_OSAKA`（ID 96）** | 你们用 `getAllowTvmOsaka = 1` 确认 Nile/主网 |

java-tron v4.8.2 发布说明还写：相对纯 Solidity 验签，可大约 **省 50–73×**——和你们 TRE 彩排里 WebAuthn 47k vs 412k 同一量级结论。

### 2.3 官方校验步骤（EIP-7951，TIP-7951 对齐）

预编译必须：

1. 输入长度 = 160  
2. `0 < r < n`，`0 < s < n`  
3. `0 ≤ qx,qy < p`  
4. 点在曲线上  
5. 公钥不是无穷远点 `(0,0)`  
6. 按 ECDSA 算 `R'`，**`R'` 不能是无穷远**  
7. 比较 **`r' ≡ r (mod n)`**（不是裸的 `r' == r`）

EIP-7951 明确说这是对 **RIP-7212 两个安全缺陷**的修复（无穷远点、模比较）。  
接口仍与 RIP-7212 兼容（同地址、同 160 字节、同输出），所以 OZ / `P256Native` 仍可按 “RIP-7212 风格调用” 写，语义上按 EIP-7951/TIP-7951。

### 2.4 和合约里 “low-s” 的关系

- **预编译官方**：`0 < s < n`（高 s、低 s 都可以，只要曲线验过）。  
- **OpenZeppelin `P256` 文档**：[Utilities](https://docs.openzeppelin.com/contracts/5.x/utilities) 写明库**只接受 `s ≤ N/2`**，防可塑性；若工具给出高 s，应翻成 `N - s`。  
- 本仓库 `P256Native._isProperSignature` + 服务端 `p256LowS` = **遵循 OZ 库策略**，比预编译本身更严。8792 若不做 low-s，链上会直接失败。

这对应 README-CN **第 2 项**，实现落点就是 `P256Native`。

---

## 3. OpenZeppelin：为什么要 `verify` + 回退 Solidity

[OZ Docs · P256](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography)：

- `verify`：先试 **RIP-7212 / 0x100 预编译**，没有则 **`verifySolidity`**。  
- `verifyNative`：只有预编译，没有就 revert。  
- `verifySolidity`：永不碰预编译。

`P256Native.verify` 与 OZ EVM 的 `verify` 同构：

```text
_tryVerifyNative → 有预编译？用结果 : P256.verifySolidity
```

文件头注释也写了原因：OZ TRON 5.6.0 发布时 Osaka 未开，TRON 包里的 `P256.verify` 只走 Solidity；现在 Nile/主网已开 TIP-7951，所以把上游 EVM 的 “原生优先” 行为迁过来。

OZ 还说明：secp256r1 与以太坊日常用的 secp256k1 **不是同一条曲线**，安全目标类似，**不能**用 `ecrecover` 验 passkey——与 TRON Accounts 文档一致。

---

## 4. OpenZeppelin WebAuthn + W3C：passkey 断言链上验什么、不验什么

### 4.1 官方结构

OZ `WebAuthnAuth`（与你们 `encodeWebAuthnAuth` 一致）：

- `r, s`  
- `challengeIndex`, `typeIndex`  
- `authenticatorData`  
- `clientDataJSON`

> 4.2 / 4.3 描述的是 Nile 已部署的 SyncAccount v1（TF2GGX 实测所用）。v1.1 已在本地把 origin / rpId 放到链上策略里检查，
> 授权依据取自规定前缀、后续字段不参与授权，见 4.4；v1.1 尚未部署到 Nile。

### 4.2 链上会做的检查（v1；OZ 文档 / 源码；`P256Native.verifyWebAuthn` 对齐）

1. `type` = `"webauthn.get"`（认证，不是注册）  
2. `challenge` 字段 = 期望 challenge 的 Base64URL（SyncAccount 里 = TIP-712 digest）  
3. flags：**UP**（用户在场）；可选 **UV**（用户验证）——SyncAccount 传 **`requireUV = true`**  
4. BE/BS 一致性  
5. 对  
   `sha256(authenticatorData ‖ sha256(clientDataJSON))`  
   做 P-256 验签（W3C 规定的签名载荷；再进 `P256VERIFY`）

### 4.3 官方明确**故意不做**的链上检查（OZ WebAuthn 注释）

| 省略项 | OZ 理由 | 你们怎么补 |
| --- | --- | --- |
| `origin` | 应由认证器负责；链上意义不大 | 8792 服务本地校验 `http://localhost:8792` |
| `rpIdHash` | 平台 / 认证器职责 | 服务校验 rpId = `localhost` |
| 签名计数器 | 要存每凭据可变状态，合约不现实 | 不做 |
| 扩展 / 证明（attestation） | 本库只做认证 ceremony | 注册用 `attestation: 'none'` |

所以：**合约保证 “这份 digest 是登记过的 P-256 公钥、在 UV 下签出来的 WebAuthn 断言”**；**站点绑定（origin / rpId）在浏览器 + 本地服务**，与 OZ 分工一致。

这解释了配置里 `rpId` / `页面来源` 很重要，但 v1 的 `P256Native` 源码里看不到它们。

### 4.4 v1.1：origin / rpId 进入链上策略（本地完成，未部署）

- 每个 P256 签名人一条策略：`sha256(rpId)` + 1–4 个 `keccak256(origin)`；有策略只收 WebAuthn，无策略只收裸 P-256。
- clientDataJSON 不解析 JSON，按 WebAuthn L3 有限验证：前缀 `{"type":"webauthn.get","challenge":"…","origin":"…"`，
  其后是 `,"crossOrigin":false` + `,` 或末字节 `}`，或（兼容）origin 后直接是末字节 `}`。授权依据取自规定前缀，后续字段不参与授权。
- authenticatorData 前 32 字节必须等于策略 `rpIdHash`；UP + UV 必须置位。
- 8792 服务用同一前缀规则在签名前核对（`clientDataJSONProblems`），并读取账户链上策略；v1 账户没有链上策略，只做本地核对。
- 详见 `README.zh-CN.md` “SyncAccount v1.1”。

---

## 5. 整条官方链路如何对应 TF2GGX 实测

```text
W3C WebAuthn（浏览器 passkey）
    ↓ challenge = TIP-712 Execute digest
OZ WebAuthn 结构检查（type / challenge / UP / UV）
    ↓ 摘要 = sha256(authData ‖ sha256(clientDataJSON))
OZ / P256Native.verify
    ↓
TIP-7951 P256VERIFY @ 0x100   ← 链参数 ALLOW_TVM_OSAKA
    ↓ valid
SyncAccount：权重累加 ≥ threshold
    ↓
calls（如 addSigner）+ checks（如 signerWeight）
```

对照你已上链的事实：

| 步骤 | 官方能力 | 实测 |
| --- | --- | --- |
| 部署前地址 | TIP-26 CREATE2 `0x41` | TF2GGX 与 `predictAccount` 一致后才 create |
| passkey 验签 | TIP-7951 + OZ WebAuthn | create / permit / ADD_K1_SIGNER 均为 passkey，scheme=4 |
| K1 验签 | secp256k1（Accounts 文档） | TC9FRA… 在 8794 用 TIP-712，不经 `0x100` |
| 谁能授权 | 合约加权门槛（非链预编译） | 门槛 1 → 任一人单签 |
| 授权做什么 | 合约 calls+checks（非链预编译） | 精确额度 / `addSigner` 后置校验 |

加权多签、calls+checks **没有**单独的 TIP——那是 SyncAccount 应用层，叠在 TIP-26 + TIP-7951 之上；README-CN 第 3、4 项说的就是这个分层。

---

## 6. 读官方文档时容易混淆的三点

1. **RIP-7212 vs EIP-7951 / TIP-7951**  
   - 调用接口几乎相同（所以函数名仍叫 `_rip7212`）。  
   - **语义以 EIP-7951 / TIP-7951 为准**（修了无穷远与 `r' ≡ r (mod n)`）。  
   - Gas：L2 RIP-7212 常写 3450；以太坊/TRON Osaka 规范是 **6900**。

2. **预编译 “失败不 revert”**  
   官方：无效签名返回空。合约必须自己把“空”当成 false，不能当成交易失败。`P256Native` 用返回值 + Wycheproof 探测区分“签名错”和“根本没有预编译”。

3. **CREATE2 前缀**  
   官方反复强调 `0x41` ≠ `0xff`。反事实签名若用错前缀，部署地址对不上，整笔 create 作废。

---

## 7. 建议直接打开的原文（按阅读顺序）

1. [TIP-7951](https://github.com/tronprotocol/tips/blob/master/tip-7951.md) + [TRON P256VERIFY 操作码说明](https://developers.tron.network/docs/opcodes)  
2. [EIP-7951](https://eips.ethereum.org/EIPS/eip-7951)（算法与对 RIP-7212 的修复写得最完整）  
3. [OZ P256 / WebAuthn API](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography) + [Utilities · P256](https://docs.openzeppelin.com/contracts/5.x/utilities)  
4. [TIP-26](https://github.com/tronprotocol/TIPs/blob/master/tip-26.md) + [Migrating Ethereum contracts to TRON · CREATE2](https://developers.tron.network/docs/migrating-eth-contracts-to-tron)  
5. [W3C WebAuthn Level 2](https://www.w3.org/TR/webauthn-2/)（`authenticatorData`、clientDataJSON、UP/UV）

**一句话**：链提供 TIP-26（定址）和 TIP-7951（验 P-256）；OZ 规定如何安全调用预编译并包装 WebAuthn；SyncAccount 再规定谁签名、签什么操作。`P256Native.sol` 是中间那一层——把 TIP-7951 / EIP-7951 和 OZ WebAuthn 接到账户合约上。

*1. TIP-26 CREATE2（0x41 前缀）：部署前就能确定账户地址**

- 地址计算公式是 `keccak256(0x41 ‖ 工厂 ‖ salt ‖ keccak256(initcode))`。以太坊这里用 `0xff`，TRON 用 `0x41`，所以以太坊工具算出的地址在 TRON 上是错的，必须用 0x41 公式。
- 签名人、门槛和 salt 都计入地址计算，所以配置一定，地址就唯一确定。工厂的 `predictAccount` 可以在部署前给出这个地址。
- 用途就是 Wallet #2 那一轮：先对一个还没部署的地址签名（反事实签名），再由 `createAndExecuteWithSignatures` 在同一笔交易里部署并执行。MetaMask 路线的 `createAndExecute` 也是这样。

**2. TIP-7951 `P256VERIFY`：在链上校验 secp256r1 签名**

- 这是地址 `0x100` 的预编译合约，可以校验 P-256（secp256r1）签名。passkey（手机或电脑的安全芯片、WebAuthn）用的就是这条曲线，TRON 钱包私钥用的是 secp256k1。
- 它由 Osaka 升级开启，链参数 `getAllowTvmOsaka` = 1 表示已启用。Nile 和主网都已只读确认。
- 用途：SyncAccount 的 P-256 签名人可以直接用 passkey 签名授权，不需要 TRON 私钥。Nile 上真实 passkey 那一轮（create → fund → permit）走的就是这条路径。相比纯 Solidity 验签，预编译省很多 Energy，TRE 彩排里有对比数据。

*3. 加权多签（K1 / P-256 签名人 + 门槛）：谁能授权**

- 账户里登记若干签名人，每人有一个权重。签名人可以是 K1（TRON / 以太坊风格地址），也可以是 P-256（passkey 公钥）。
- 一次操作所有有效签名的权重加起来达到门槛才放行。合约自己的 `signatureWeight` 负责计算，比如 Wallet #1 那一轮得到 1，达到门槛 1。
- 可以组合出不同的控制方式：
  - 一个人单签（门槛 1）；
  - 2/3 共同控制；
  - “passkey + 恢复用 K1 地址”。
- 增删签名人、改门槛都只能由账户对自己发起调用，同样要先过这个门槛。

**4. 按操作授权（`calls` + 后置 `checks`）：授权做什么**

- 每次签名或执行针对的是一份具体的调用列表（`calls`），而不是把账户控制权整体交出去。
- 调用执行完之后，合约逐项执行 `checks`：调用指定的只读函数，比较返回值的哈希是否等于预期，任何一项不符就整笔回滚。
- 例子就是现在的授权流程：`approve(Permit2, …)` 加 `Permit2.approve(USDT, 节点, 1 USDT, 到期)`，之后检查两项额度是否等于计划值。要么全部按预期生效，要么什么都不变。
- 签名还绑定了 nonce 和截止时间：同一份签名只能用一次，过期作废。

*四项合起来**

在 TRON 上不改 EOA 本身，也能实现“账户地址可预先确定，可以用 passkey 或普通钱包签名，可以多签，每次只授权具体操作且原子生效”。代价是执行地址是 SyncAccount，不是原来的钱包地址。
