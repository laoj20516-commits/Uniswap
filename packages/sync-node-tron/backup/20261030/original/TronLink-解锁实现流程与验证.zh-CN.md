# TronLink 钱包解锁与密钥保护：实现流程与验证记录

> 本文记录对 TronLink 浏览器扩展（版本 **4.11.2**，扩展 ID `ibnejdfjmmkpcnlpebklmnkoeoihofec`，MV3）**自身**的密码/passkey 解锁、密钥保护、消息边界与密钥导出流程的逆向核对，以及对应的验证方法与结论。
>

## 1. 总览

TronLink 的本地密钥保护围绕一个内存态主密钥 **K** 展开：

- **K 不是用户口令本身**，而是 `K = sha256(password + "<trlk>")` 的十六进制串，解锁后仅驻留在后台内存里，锁定时清空。
- 真正的钱包材料（HD 助记词、各派生地址私钥）打包成 **keyring**，用 **K** 作为 `browser-passworder` 的口令加密后存入 `chrome.storage.local`（底层 LevelDB）。
- 有两条拿到 K 的路径：
  1. **密码路径**：用户输入口令 → 推导 K → 直接解 keyring。
  2. **passkey 路径**：WebAuthn 断言 → 恢复 `userHandle` → 推导 `W` → 解 `passkey_vault` 得到 K → 再解 keyring。

两条路径最终都归结到同一个 **K** 和同一份 **keyring**。

---

## 2. 存储布局（`Local Extension Settings` / LevelDB）

该扩展在 `chrome.storage.local` 中的关键键（键名即存储键，值为 JSON 字符串）：

| 键 | 作用 |
| --- | --- |
| `keyring` | 用 **K** 加密的 HD 钱包主体（`browser-passworder` 密文）。 |
| `passkey_vault` | 用 **W** 加密的 **K**（`browser-passworder` 密文），仅在启用 passkey 时存在。 |
| `passkey_tronlink_salt` | passkey 路径推导 W 用的随机盐（32 字节）。 |
| `passkey_credential_id` | WebAuthn 凭据 ID。 |
| `passkey_credential_public_key` | 凭据公钥（P-256，SPKI 格式），用于本地验签。 |
| `account_info` / `reduxed` / `resource_info` / … | 账户展示、Redux 持久化、资源信息等非密钥数据。 |

> LevelDB 的 `.ldb`（SST）数据块可能是 Snappy 压缩的。原始字节扫描只能看到未压缩区域；读“当前值”应使用正规的 LevelDB 读取器（见 §7.3）。

---

## 3. 密码解锁路径

### 3.1 主密钥推导（`background.js`）

```text
setData(e):   K = sha256(e + "<trlk>").hex   // 存入内存槽，而非口令明文
isLocked():   K == undefined
lock():       K = undefined
```

弹窗把**原始明文口令**发给后台，后台先 `checkData` 再 `setData`：

```text
checkData(e):
    t = sha256(e + "<trlk>").hex
    n = <解密 keyring>(t)        // 即用 K 试解 keyring
    return size(n) != 0          // 能解出非空对象 => 口令正确
```

即“口令是否正确”没有独立的校验值，而是**以能否解开 keyring 为准**。

### 3.2 keyring 加解密（`browser-passworder`）

keyring 的解密等价于：

```text
解密(password = K, text = keyring):
    salt = base64decode(blob.salt)      // 32 字节
    iv   = base64decode(blob.iv)        // 16 字节
    data = base64decode(blob.data)      // 密文 || 16 字节 GCM tag
    key  = PBKDF2-SHA256(K_utf8, salt, iterations = 10000) -> AES-256-GCM key
    明文 = AES-256-GCM.decrypt(key, iv, data)
    return JSON.parse(明文)
```

参数均由随附代码确认：**PBKDF2-SHA256、`iterations: 1e4`（10000）、AES-GCM、`length: 256`**，随机 32 字节 salt、随机 16 字节 iv，无 `keyMetadata`（对应 `browser-passworder` v2 风格）。

### 3.3 keyring 明文结构（脱敏）

```jsonc
{
  "<uuid>": {
    "type": "<助记词类型，脱敏>",
    "mnemonicPhase": "<加密的助记词，脱敏>",
    "addressDetails": {
      "<address>": {
        "privateKey": "<64 位十六进制，脱敏>",
        "accountIndex": <number>,
        "addressIndex": <number>,
        "coinType": <number>
      }
      // … 多个派生账户（TRON / EVM）
    },
    "remind": <boolean>
  }
}
```

即一个 HD 种子 + 若干派生账户，每个账户带独立私钥。

---

## 4. passkey 解锁路径

启用 passkey 后，额外存在 `passkey_vault`、`passkey_tronlink_salt`、`passkey_credential_id`、`passkey_credential_public_key`。

### 4.1 推导与金库

```text
userHandle = 创建凭据时的 user.id（随机 32 字节；断言时由认证器返回）
W          = sha256(userHandle + salt)             // salt = passkey_tronlink_salt
passkey_vault = browser-passworder.encrypt(W, K)   // 用 W 把 K 封装起来
```

### 4.2 解锁流程

```text
1. navigator.credentials.get(...)  -> WebAuthn 断言（authenticatorData, clientDataJSON, signature, userHandle）
2. 用存储的 P-256 公钥在本地验签（SPKI 公钥 + ES256）
3. W = sha256(userHandle + salt)
4. K = browser-passworder.decrypt(W, passkey_vault)
5. 用 K 解 keyring（同 §3.2）
```

关键点：

- **设备 PIN / 指纹（Windows Hello）只用于解锁本机认证器硬件**以产生断言，**不参与** W 的推导，也**不是** TronLink 的「密码解锁」口令。
- 未使用 WebAuthn PRF 扩展；金库密钥 W 完全由 `userHandle + salt` 决定。
- `userHandle` 按设计**只在完成硬件认证后、在扩展内部短暂存在**，不落盘明文。

---

## 5. 签名流程

```text
K -> 解 keyring -> 取出目标地址的 privateKey
   -> 交给 @tronlink/core 的 TronWallet / EvmWallet 进行签名
   -> finally 块清理私钥局部变量
```

---

## 6. 消息边界：网页标签页为什么拿不到敏感能力

这是本次重点核对的安全边界。

### 6.1 内容脚本与注入脚本

- `content/content.js`：`document_start`、`all_frames`、匹配所有 URL。实际只 `new cS("tab")`（EventTunnel 工作体）并打开名为 **`"tab"`** 的端口。
- 代码里虽然**打包**了 `new cS("popup")`（记为 `JV`），但**从未 `.init()`**——在网页上下文里是**死代码**，不会连接、不会读敏感存储。
- 注入脚本 `injected/injected.js`（web_accessible）注入页面，与 content 之间经 **EventTunnel** 握手：`__TL_HS__`（转交 MessagePort）→ `__tl_ack__` → `request` / `reply` / `notify` 信封（`__ENVELOPE_EVENT__`）。
- 页面发来的请求会被 **tab 工作体统一包装成 `TAB_REQUEST`**，经 `"tab"` 端口送往后台。

### 6.2 后台的来源门禁

```text
handleConnect: 校验 sender.id === runtime.id；识别特殊端口名
               （sidepanel-port / popup-login-port / expend-login-port）；
               其余只接受端口名为 "popup" 或 "tab"。
onPortMessage: 以端口“名字”作为 source。
checkSourceAction(source, action): 按来源放行动作。
```

- **`"tab"` 来源**：只绑定 `TAB_REQUEST`（处理器 `xc`）。
- **`"popup"` 来源**：绑定 ~160 个动作，含 `GET_KEY_STORE`、`BACK_UP`、`GET_PASSKEY_USER_HANDLE_ACTION`、`VALIDATE_PASSWORD`、`PASSKEY_SIGN_IN` 等敏感动作，而 `"popup"` 端口要求 `sender.id === runtime.id`（扩展自身页面），网页无法建立。

### 6.3 `TAB_REQUEST` 的白名单

`TAB_REQUEST` 内部 `switch` 仅认 **15 个 dapp 方法**：

```text
init, getInitProviderData, sign, multiSign, setVisited, request,
tron_requestAccounts, wallet_watchAsset, tronProviderRequest,
eth_signTypedData, ethereumProviderRequest, ethereumProviderSendAsync,
updateOtherEthereumProviderInfo, returnMetaMaskMetaData, _signTypedData
```

其余一律落到 **3 处 `default` 分支**，返回 `"Unknown method called"`。`GET_KEY_STORE` / `BACK_UP` / `GET_PASSKEY_USER_HANDLE_ACTION` 等**不在该白名单里**，网页即便点名这些动作也会被拒。

- 清单无 `externally_connectable`，外部网页无法直连后台。

### 6.4 密钥导出页的二次校验

导出页（`845.js`）先发 `BACK_UP`，后台处理器要求 **口令 → `checkData`**（或 passkey 的 `userHandle → checkUserHandle`）通过，才继续 `GET_KEY_STORE`。Keystore 导出本体（scrypt N=1<<17、aes-128-ctr、v3 格式）在导出页网关校验之后进行。

---

## 7. 验证方法与结果

分四层交叉验证，结论一致。

### 7.1 源码逐字节核对

通读 `background.js`（`setData` / `checkData` / keyring 解密 `d()` / 消息门禁 / 动作表）、`content/content.js`（tab 工作体与 EventTunnel）、passkey 相关模块、导出页 `845.js`、keystore 模块。确认 §3–§6 的实现。

### 7.2 合成数据自证（crypto 正确性）

用独立实现复刻 `browser-passworder`（PBKDF2×10000 + AES-256-GCM）：

- 合成对象加密后能正确解密（往返一致）。
- **错误口令被 AES-GCM 认证拒绝**。
- passkey 侧用自造 P-256 密钥建 vault、验签、恢复 W、解 vault，流程成立。

### 7.3 动态运行（content.js 真跑一遍）

用 jsdom 把自身伪装成恶意网页：接管 `__TL_HS__` 端口、回 `__tl_ack__`，再对 `GET_KEY_STORE`、`BACK_UP`、`GET_PASSKEY_USER_HANDLE_ACTION`、`VALIDATE_PASSWORD`、`PASSKEY_SIGN_IN`、`sign` 各发一次 `request`。观测结果：

- 仅打开 **`"tab"`** 端口；每个动作都被**原样包装成 `TAB_REQUEST`** 送出。
- `storage gets/sets` 为空，未触碰 `keyring` / `passkey_*`。
- 结合 §6.3：这些动作名在 `TAB_REQUEST` 白名单外 → 后台 `"Unknown method called"` 拒绝。

### 7.4 真实数据双路径 roundtrip

- 用正规 LevelDB 读取器（支持 Snappy）在**数据库副本**上读出**当前** `keyring`，确认为标准 `browser-passworder` 密文（`data` 1219B / `iv` 16B / `salt` 32B）。
- **密码路径**：以正确口令推导 K 成功解开真实 keyring，得到 §3.3 的 HD 结构（私钥/助记词**全程脱敏**）。
- **passkey 路径**：由本人在扩展内用 Windows Hello 完成真实断言并成功解锁进入钱包，端到端成立（无需脚本、无任何密钥材料被导出）。

---

## 8. 复现：验证脚本与运行命令

本节给出可复现上述验证的脚本与命令。**运行前提**：全部只读；口令**只经 stdin**（临时文件 → 管道 → 立即删除），**绝不作为命令行参数、绝不进日志**；输出只含脱敏结构/布尔，不打印任何明文密钥材料。

### 8.1 脚本位置与依赖

| 脚本 | 依赖 | 作用 |
| --- | --- | --- |
| `packages/sync-node-tron/scripts/tl-keyring-roundtrip.cjs` | 仅 Node 内置模块 | 原始字节扫描提取 keyring 密文 + 用口令做解密 roundtrip；含 `--selftest`、`--diag`。 |
| `packages/sync-node-tron/scripts/tl-keyring-read-leveldb.cjs` | `classic-level`（支持 Snappy，**已作为本包受管依赖**） | **内部自动复制副本**后用正规 LevelDB 读取器读取**当前** keyring 与全部键清单（可读到压缩块里的当前值）；上报 `passkey_vault` 维度；口令支持 `--env`（读 `.env` 的 `TRONLINK_PASSWORD`）/ 管道 / TTY 交互，可选 `--in-place`。 |
| `packages/sync-node-tron/scripts/tl-find-addr.cjs` | 仅 Node 内置模块 | **纯明文字符串搜索、不解密、不读口令**：扫描所有 Chrome Profile 的 TronLink 存储，定位某地址（公开）出现在哪个 Profile、各 Profile 是否含 `keyring`。用于确定目标账户究竟落在哪个 Profile。 |
| `packages/sync-node-tron/scripts/tl-keystore-address-check.cjs` | `classic-level`、`ethers`（`encodeBase58`/`sha256` 做波场 base58check，**不解密 keystore**） | **只看公开地址**：解密 keyring 仅列出其公开地址（私钥即弃），把 KEYSTORE 声明地址换算成波场 base58 判断是否属于该 keyring；口令读 `.env`，内部复制副本 + classic-level，可直接传实时 Profile 目录。见 §8.7。 |

> 这两个脚本在拿到正确口令时能解密真实 keyring，属于**敏感工具**。请勿把口令文件或解密结果提交进版本库。

**依赖统一管理**：`classic-level` 已写入 `packages/sync-node-tron/package.json` 的 `dependencies`（`^3.0.0`），随本包的 `node_modules` 一起安装，无需隔离目录单独装包。首次使用在本包目录执行一次安装即可：

```powershell
cd D:\my-uniswap-interface-main\packages\sync-node-tron
npm install            # 已包含 classic-level（提供预编译二进制，无需本地编译）
```

运行环境：Node 22.13.1，先把它放到 PATH 前面：

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
```

### 8.2 合成数据自检（证明 crypto 正确、错误口令被拒）

```powershell
node ".\packages\sync-node-tron\scripts\tl-keyring-roundtrip.cjs" --selftest
# 期望输出：
# selftest decrypt-matches: true | wrong-password-rejected: true
```

### 8.3 真实数据密码路径 roundtrip（口令经临时文件 → 管道 → 删除）

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
$dir = "$env:LOCALAPPDATA\Google\Chrome\User Data\Profile 6\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec"
# 口令写入一次性临时文件（勿提交），用完立即删除：
Get-Content C:\Users\Administrator\AppData\Local\Temp\tl-pw.txt -Raw | node "D:\my-uniswap-interface-main\packages\sync-node-tron\scripts\tl-keyring-roundtrip.cjs" "$dir" 2>&1
Remove-Item C:\Users\Administrator\AppData\Local\Temp\tl-pw.txt -Force -ErrorAction SilentlyContinue
"pwfile removed: $(-not (Test-Path C:\Users\Administrator\AppData\Local\Temp\tl-pw.txt))"
```

成功时的**脱敏**输出（私钥/助记词均为 `<redacted>`；对象键为公开地址，一个 HD 种子派生多个账户）：

```text
keyring found: data=1219B iv=16B salt=32B
ROUNDTRIP RESULT: decrypt SUCCEEDED. Recovered keyring structure (values redacted):
{
  "bb0be7a7-16a7-4cfe-bed9-d40b02f7cd2e": {
    "type": "<redacted str len=8>",
    "mnemonicPhase": "<redacted str len=75>",
    "addressDetails": {
      "TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD": {
        "privateKey": "<redacted str len=64>",
        "accountIndex": "number",
        "addressIndex": "number",
        "coinType": "number"
      },
      "0x31C7404b7b0E4cd26817709ED131607bA36Ed3d0": {
        "privateKey": "<redacted str len=64>",
        "coinType": "number",
        "accountIndex": "number",
        "addressIndex": "number"
      },
      "TBxVsuqWYPrVtG6g1P8CT2hJk5jYXFcK7m": {
        "privateKey": "<redacted str len=64>",
        "accountIndex": "number",
        "addressIndex": "number",
        "coinType": "number"
      },
      "TTzmDqP1fHu4PcuNDxjRH5e1TvxvWz2cev": {
        "privateKey": "<redacted str len=64>",
        "accountIndex": "number",
        "addressIndex": "number",
        "coinType": "number"
      },
      "TVjvioXR6XKuBKbNYvCbf3SZQz86zqauRe": {
        "privateKey": "<redacted str len=64>",
        "accountIndex": "number",
        "addressIndex": "number",
        "coinType": "number"
      },
      "TDgMLYfFYBhmV1ZJgaErWdjcoosd9Cdz3V": {
        "privateKey": "<redacted str len=64>",
        "accountIndex": "number",
        "addressIndex": "number",
        "coinType": "number"
      }
    },
    "remind": "boolean"
  }
}
pwfile removed: True
```

口令错误时（AES-GCM 认证失败）：

```text
ROUNDTRIP RESULT: decrypt FAILED (AES-GCM auth) -> K=sha256(pw+"<trlk>") did not match. Likely wrong password.
```

### 8.4 诊断模式（定位推导/密文块）

当不确定命中哪种推导、或怀疑有多份 keyring 候选块时：

```powershell
Get-Content C:\...\tl-pw.txt -Raw | node ".\packages\sync-node-tron\scripts\tl-keyring-roundtrip.cjs" "$dir" --diag
```

它会枚举**全部** keyring/`passkey_vault` 候选密文块 × 5 种推导（`sha256hex(pw+"<trlk>")`、`pw`、`sha256hex(pw)`、`sha256hex("<trlk>"+pw)`、`sha256hex(pw+"<trlk>")` 的原始字节形式），命中处打印 `MATCH …`。实测只有 `sha256hex(pw+"<trlk>")` 命中，印证 §3.1。

### 8.5 正规 LevelDB 读取（读取压缩块里的当前值）

原始字节扫描只能看到未压缩区域。要确证读到的是**当前** keyring（而非 Snappy 压缩块掩盖下的旧值），用 `classic-level`（已随本包安装，见 §8.1）读取。脚本**内部自动复制副本**再打开（绝不锁实时库），因此可直接把实时 Profile 目录传进去，用完自动清理。

口令优先级：`--env`（读本包 `.env` 的 `TRONLINK_PASSWORD`）> 管道 stdin > TTY 隐藏交互。

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
$dir = "$env:LOCALAPPDATA\Google\Chrome\User Data\Profile 29\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec"

# 方式 A（推荐）：口令取自 .env 的 TRONLINK_PASSWORD
node "D:\my-uniswap-interface-main\packages\sync-node-tron\scripts\tl-keyring-read-leveldb.cjs" "$dir" --env

# 方式 B：口令经管道（临时文件 → 管道 → 立即删除）
# Get-Content C:\...\tl-pw.txt -Raw | node "...\tl-keyring-read-leveldb.cjs" "$dir"

# 方式 C：仅看键清单/维度，不解密（空口令即可）
# "" | node "...\tl-keyring-read-leveldb.cjs" "$dir"

# 可选：--in-place 直接打开目录（不复制），仅在该 Profile 的 Chrome 已关闭时使用
```

该脚本会打印全部键清单（键名 + 值长度）、`keyring`/`passkey_vault` 是否存在、二者的 `data/iv/salt` 维度（`passkey_vault` 由 passkey 派生的 `W` 加密，非 `K`，无 WebAuthn 断言不可解），并在口令正确时输出**脱敏**结构。对 **Profile 29**（A′ 所在，keyring 在压缩块里，原始扫描读不到）以 `--env` 实测：

```text
keys present: ["account_info(96B)","keyring(1963B)","passkey_credential_id(66B)","passkey_credential_public_key(184B)","passkey_tronlink_salt(66B)","passkey_vault(223B)", …]
keyring key found: true | passkey_vault found: true
passkey_vault: data=82B iv=16B salt=32B (browser-passworder; sealed by passkey-derived W, not decryptable without WebAuthn assertion)
current keyring: data=1389B iv=16B salt=32B
password source: .env TRONLINK_PASSWORD
ROUNDTRIP RESULT: decrypt SUCCEEDED on CURRENT keyring. Structure (values redacted):
{
  "8d43a763-8960-4040-b9a7-342b5b74a86d": {
    "type": "<redacted str len=8>",
    "mnemonicPhase": "<redacted str len=77>",
    "addressDetails": { "…TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9（A′）等 7 个账户，privateKey 均 <redacted>…": {} },
    "remind": "boolean"
  }
}
```

Profile 29 当前 keyring = `data 1389B / iv 16B / salt 32B`，解密出的种子（助记词长度 77）即 A′ 所在钱包；对照 §8.3 的 Profile 6（长度 75、种子不同）可见二者是不同钱包（详见 §8.6）。

### 8.6 跨 Profile 定位账户（只读、不解密、不读口令）

当某账户没有出现在当前 Profile 的 keyring 里，用它确定账户究竟落在哪个 Profile。原理：账户地址会出现在**明文元数据**（`account_info`/`reduxed`）里，纯字符串搜索即可命中，**无需口令、无需解密**。

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
node ".\packages\sync-node-tron\scripts\tl-find-addr.cjs" "$env:LOCALAPPDATA\Google\Chrome\User Data"
# 可选：指定要找的地址（base58 与 hex）
#   node ".\packages\sync-node-tron\scripts\tl-find-addr.cjs" "<User Data 根目录>" <地址base58> <地址hex>
```

实测输出（定位 A′ = `TXV32…`，命中 **Profile 29**，而非先前解密的 Profile 6）：

```text
searching A' b58=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9 hex=ebfecc7a3722195f5ddb90dee755c90bc6041711
profiles with TronLink storage: 3
Profile 6    | A'(b58)=0 A'(hex)=0 | keyringToken=2 | 5693827B
Profile 17   | A'(b58)=0 A'(hex)=0 | keyringToken=1 | 1881729B
Profile 29   | A'(b58)=571 A'(hex)=0 | keyringToken=1 | 1096155B
```

据此对 **Profile 29** 的副本用 §8.5 的 `tl-keyring-read-leveldb.cjs` 正规读取（Profile 29 的 keyring 在 Snappy 压缩块里，原始扫描读不到，必须用 `classic-level`），以相同口令解密后确认其 `addressDetails` 中**包含 A′**（UUID `8d43a763-…`，`mnemonicPhase` 长度 77；而 Profile 6 为另一副种子，长度 75）。

### 8.7 公开地址归属校验（只看公开地址）

`tl-keystore-address-check.cjs` 只解密 keyring 以列出其**公开地址**（私钥即弃），再把 KEYSTORE 声明的公开地址换算成波场 base58，判断是否属于该 keyring——全程不解密 keystore、不接触任何私钥。口令取自 `.env` 的 `TRONLINK_PASSWORD`；脚本**内部自动复制副本 + classic-level**，可直接传实时 Profile 目录。

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
$dir = "$env:LOCALAPPDATA\Google\Chrome\User Data\Profile 29\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec"
node "D:\my-uniswap-interface-main\packages\sync-node-tron\scripts\tl-keystore-address-check.cjs" "$dir"
```

对 Profile 29 实测（仅公开地址 + 布尔）：

```text
{
  "check": "keystore-public-address-membership",
  "keyringAddresses": ["TAWYo3x…","0x19a2…","TC9FR…","TNdmp…","TNwGo…","TXX5A…","TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9"],
  "keystoreDeclaredHex": "41ebfecc7a3722195f5ddb90dee755c90bc6041711",
  "keystoreTronAddress": "TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9",
  "memberOfKeyring": true,
  "secretsPersisted": false
}
```

`memberOfKeyring: true` 与 §8.3-style 的 match-verify `allConsistent: true` 相互印证：KEYSTORE/私钥/助记词同指向 A′，且 A′ 属于 Profile 29 的 keyring。

---

## 9. 结论（针对三个疑点）

1. **网页标签页能否拿到加密私钥导出文件（keystore）？** 不能。`GET_KEY_STORE` 属 `"popup"` 专有动作；`"tab"` 来源只能走 `TAB_REQUEST` 白名单（15 个 dapp 方法），越权动作被判 `"Unknown method called"`；且无 `externally_connectable`。
2. **网页标签页能否读取 `userHandle`？** 不能。`GET_PASSKEY_USER_HANDLE_ACTION` 同为 `"popup"` 专有动作，网页无法建立 `"popup"` 来源。
3. **弹窗/导出页在导出前是否校验口令？** 是。导出页先 `BACK_UP`，后台要求 `checkData`（口令）或 `checkUserHandle`（passkey）通过后方可 `GET_KEY_STORE`。

此外，`content.js` 打包的 `"popup"` 节点与存储层代码在网页上下文**不会执行**（§7.3 动态确认）。

---

## 附：关键符号速查

| 概念 | 位置/符号 |
| --- | --- |
| 主密钥推导 | `setData(e) = sha256(e+"<trlk>").hex` |
| 口令校验 | `checkData(e)`（以能否解 keyring 为准） |
| keyring 解密 | `browser-passworder.decrypt(K, keyring)`，PBKDF2 `iterations:1e4` + AES-GCM-256 |
| passkey 金库 | `W = sha256(userHandle+salt)`；`passkey_vault = encrypt(W, K)` |
| 握手/信封 | `__TL_HS__` / `__tl_ack__` / `request` / `reply` / `notify` / `__ENVELOPE_EVENT__` |
| 来源门禁 | `handleConnect` + `checkSourceAction(source, action)`；`"tab"` → `TAB_REQUEST`，`"popup"` → 敏感动作 |
| 导出网关 | 导出页 `BACK_UP` → `checkData`/`checkUserHandle` → `GET_KEY_STORE` |

全部 23 个用例通过(0 失败)。

创建完成的 5 个配套测试(`test-node/`,全部合成数据 + 临时 ClassicLevel 库,无真实钱包、无秘密):

| 测试文件 | 覆盖 |
| --- | --- |
| `tl-keyring-roundtrip.test.mjs` | `deriveK`、`bpEncrypt/bpDecrypt` 往返 + 错误口令拒绝、`redact`、`extractKeyring`/`extractAllKeyringBlobs`(含 passkey_vault token) |
| `tl-keyring-read-leveldb.test.mjs` | `parseBlob`(直/双层/内嵌/垃圾)、`dims`、`redact`、`copyDbToTemp`、**CLI 子进程端到端读真实 ClassicLevel 库**并断言不泄明文 |
| `tl-keyring-match-verify.test.mjs` | `normKey`/`normPhrase`/`fp`、`decryptKeystore`(合成 keystore v3 往返 + MAC 校验)、`extractKeyringRawScan`、`extractKeyring`(ClassicLevel) |
| `tl-keystore-address-check.test.mjs` | `hexToTronBase58`(USDT/A′ 公开向量)、`parseBlob`+`bpDecrypt`、`extractKeyring`(ClassicLevel) |
| `tl-find-addr.test.mjs` | `scanProfile`/`scanAllProfiles`(命中计数、无存储→null、忽略非 ldb/log) |

为让脚本可被测试,5 个脚本都改成了**导出纯函数 + `require.main === module` 守卫**(CLI 行为不变,已验 `--selftest` 与真实 Profile 29 仍正常)。

顺带修正:`parseBlob` 第一分支原来只要对象有 `.data` 就返回(会误接 `{"data":"x"}`),三处统一收紧为必须同时含 `data/iv/salt`——更正确,且不影响直/双层/内嵌 JSON 的解析。

跑全部:`cd packages/sync-node-tron; node --test "test-node/tl-*.test.mjs"`,或 `yarn tron:test`(全量)。
