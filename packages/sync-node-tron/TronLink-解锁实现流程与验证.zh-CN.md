# TronLink 钱包解锁与密钥保护：实现流程与验证记录

> 本文记录对 TronLink 浏览器扩展（版本 **4.11.2**，扩展 ID `ibnejdfjmmkpcnlpebklmnkoeoihofec`，MV3）**自身**的密码/passkey 解锁、密钥保护、消息边界与密钥导出流程的逆向核对，以及对应的验证方法与结论。
>

## 1. 总览

TronLink 的本地密钥保护围绕一个内存态主密钥 **K** 展开：

- **K 不是用户口令本身**，而是 `K = sha256(password + "<trlk>")` 的十六进制串，解锁后仅驻留在后台内存里，锁定时清空。
- 真正的钱包材料（HD 助记词、各派生地址私钥）打包成 **keyring**，用 **K** 作为 `browser-passworder` 的口令加密后存入 `chrome.storage.local`（底层 LevelDB）。这里的 keyring 不是一个单独的文件，而是扩展存储里键名为 `keyring` 的一条记录，值是加密后的钱包数据；这条记录实际写在 Chrome 用户目录下的一组 LevelDB 数据库文件里（见 §2）。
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

> LevelDB 的 `.ldb`（SST）数据块可能是 Snappy 压缩的。原始字节扫描只能看到未压缩区域；读“当前值”应使用正规的 LevelDB 读取器（见 §8.5）。

### 2.1 `keyring` 是一条记录，不是一个文件

上表每一行都是同一个键值数据库里的一条记录，`keyring` 只是其中一个键。Chrome 把整个 `chrome.storage.local` 落盘到下面这个目录：

```text
%LOCALAPPDATA%\Google\Chrome\User Data\<Profile 名>\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec\
    *.ldb                ← 数据块（SST，可能经过 Snappy 压缩）
    *.log                ← 最近写入的日志
    CURRENT、MANIFEST-*  ← 数据库元数据
    LOCK                 ← Chrome 运行时持有的锁
```

这个目录里没有哪个文件叫 keyring。某条记录的值可能在 `.log` 里，也可能在某个 `.ldb` 数据块里，位置随写入和合并而变化。`keyring` 的值是一段 JSON：`{"data": "<Base64：密文 + 16 字节 GCM 认证标签>", "iv": "<Base64：16 字节>", "salt": "<Base64：32 字节>"}`，也就是 `browser-passworder` 密文。本文后面说到「keyring 密文」或「读取 keyring」时，指的都是这条记录的值。

由此有几个后果：

- **Chrome 不对这个目录额外加密。** 它不像 Chrome 保存的网站密码那样经过 Windows DPAPI 保护，以当前 Windows 用户身份运行的任何程序都能复制这些文件。复制走之后能否解开，只取决于口令强度：K 只做一次 sha256，再经过 PBKDF2 10000 次迭代（§3.2），可以离线暴力破解。
- **旧值可能残留。** LevelDB 修改记录时是追加新值，旧值要等后台合并（compaction）才会清除。所以改过口令或钱包内容之后，磁盘上可能仍有旧的 `keyring` 值。这正是原始字节扫描可能读到旧值、而 §8.5 坚持用正规 LevelDB 读取器读「当前值」的原因。
- **读取时先复制一份。** Chrome 运行时持有 `LOCK`，直接打开实时目录可能失败或干扰浏览器，所以本文的脚本都先复制整个目录（跳过 `LOCK`），再在副本上读。
- **与 SyncNode 的「密文快照」是两回事。** SyncNode 导入 TRONLINK 来源时，会把这条记录的 `data`、`iv`、`salt` 连同公开字段另存为一个真正的 JSON 文件，例如 `instances\tronlink-a\keys\local-wallet-tronlink-keyring.json`（见 §8.8 和 `B模式_TronLink机制实现.zh-CN.md`）。快照文件是 SyncNode 自己的副本，TronLink 不读也不写它；两者的密文摘要 `ciphertextSha256` 一致，说明导入后原记录没有变过。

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

本节给出可复现上述验证的脚本与命令。**运行前提**：全部只读；口令**只经 stdin**，推荐在终端隐藏输入（不回显；`tl-keyring-match-verify.cjs` 只接受这种方式），旧方式（临时文件 → 管道 → 立即删除）仅部分脚本兼容；口令**绝不作为命令行参数、绝不进日志**；输出只含脱敏结构/布尔，不打印任何明文密钥材料。

### 8.1 脚本位置与依赖

| 脚本 | 依赖 | 作用 |
| --- | --- | --- |
| `packages/sync-node-tron/scripts/tl-keyring-roundtrip.cjs` | 仅 Node 内置模块 | 原始字节扫描提取 keyring 密文 + 用口令做解密 roundtrip；含 `--selftest`、`--diag`。 |
| `packages/sync-node-tron/scripts/tl-keyring-read-leveldb.cjs` | `classic-level`（支持 Snappy，**已作为本包受管依赖**） | **内部自动复制副本**后用正规 LevelDB 读取器读取**当前** keyring 与全部键清单（可读到压缩块里的当前值）；上报 `passkey_vault` 维度；口令推荐在终端隐藏输入（raw 模式，不回显、连 `*` 也不显示），仍兼容 `--env`（读 `.env` 的 `TRONLINK_PASSWORD`）/ 管道；可选 `--in-place`。复制副本时跳过 `LOCK`，其余任一文件复制失败即停止（不会用不完整的副本读到旧值）。 |
| `packages/sync-node-tron/scripts/tl-keyring-match-verify.cjs` | `classic-level`、`ethers` | **材料核对**：口令、私钥、助记词、Keystore 口令全部在终端隐藏输入（不读 `.env`、不收命令行参数、不收管道），判断已有材料是否属于当前 keyring；输出公开地址、布尔、12 位指纹与密文摘要。见 §8.8。 |
| `packages/sync-node-tron/scripts/tl-hidden-input.cjs` | 仅 Node 内置模块 | 上面两个脚本共用的终端输入：raw 模式；隐藏输入不回显；忽略终端控制序列（括号粘贴标记 `ESC[200~`/`ESC[201~`、方向键）；Ctrl+C 取消；非交互输入一律拒绝。 |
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

口令优先级：`--env`（读本包 `.env` 的 `TRONLINK_PASSWORD`）> 管道 stdin > TTY 隐藏交互。**推荐不加 `--env`、不用管道**，直接在终端输入：口令不落盘、不进命令行。TTY 输入用 `tl-hidden-input.cjs` 的 raw 模式，**不回显任何字符**（2026-10-30 起；此前的 readline 实现会把明文回显到终端）。

运行前请**完全退出 Chrome**（含后台进程，`Get-Process chrome` 无输出）。复制副本时如有文件复制失败，脚本会报 `copy of … failed` 并停止，而不是用不完整的副本继续。

```powershell
$env:Path = "D:\tools\node-v22.13.1-win-x64;" + $env:Path
$dir = "$env:LOCALAPPDATA\Google\Chrome\User Data\Profile 29\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec"

# 方式 A（推荐）：终端隐藏输入，提示 "TronLink password (hidden):"
node "D:\my-uniswap-interface-main\packages\sync-node-tron\scripts\tl-keyring-read-leveldb.cjs" "$dir"

# 方式 B（兼容，不推荐）：口令取自 .env 的 TRONLINK_PASSWORD；用完应从 .env 删除
# node "...\tl-keyring-read-leveldb.cjs" "$dir" --env

# 方式 C（兼容，不推荐）：口令经管道（临时文件 → 管道 → 立即删除）
# Get-Content C:\...\tl-pw.txt -Raw | node "...\tl-keyring-read-leveldb.cjs" "$dir"

# 方式 D：仅看键清单/维度，不解密（空口令即可）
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

> 注：`allConsistent` 是旧版 match-verify 的输出字段（当时从 `.env` 读取材料）。旧版只要某项材料没提供就视为通过，单看它不足以下结论。现行版本改为交互式、逐项给出 `verdict`，不再输出 `allConsistent`，见 §8.8。

### 8.8 材料核对（交互式，`tl-keyring-match-verify.cjs`）

分两步：先确认口令能解开**当前** keyring（§8.5），再核对你已有的材料（私钥 / Keystore 文件 / 助记词）是否属于这个 keyring。只在本机终端操作，不要发送口令、私钥、助记词或完整输出。

```powershell
# 先完全退出 Chrome（Get-Process chrome 无输出）
cd D:\my-uniswap-interface-main\packages\sync-node-tron
$walletDb = "$env:LOCALAPPDATA\Google\Chrome\User Data\Profile 29\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec"
node scripts/tl-keyring-roundtrip.cjs --selftest          # 合成数据自检
node scripts/tl-keyring-read-leveldb.cjs "$walletDb"      # 第一步：不加 --env / --in-place
node scripts/tl-keyring-match-verify.cjs "$walletDb"      # 第二步：交互核对
```

`match-verify` 只接受一个参数（数据库目录），多余参数直接报用法、退出码 2，不读任何东西。交互顺序：TronLink 口令（隐藏）→ 选择材料 `1` 私钥 / `2` Keystore 文件 / `3` 助记词 → 按提示输入（私钥、助记词、Keystore 口令均隐藏；Keystore 文件路径可见，文件不超过 64KB）。私钥可带 `0x`、可带首尾引号，大小写不限。

读取 keyring 的方式：先在副本上用 LevelDB 读取器读；读不到时退回原始字节扫描。原始字节扫描可能读到**已被替换的旧值**，因此输出的 `keyringBlob.source` 会写明来源，`raw-scan` 时另附说明，结论只对那份密文成立。

输出字段（只含公开地址、布尔、指纹与摘要）：

| 字段 | 含义 |
| --- | --- |
| `keyringBlob.source` | `leveldb`（当前值）或 `raw-scan`（可能是旧值） |
| `keyringBlob.ciphertextSha256` | 密文摘要，与 `/local-wallet` 的 sourceVersion、实例快照的 `ciphertextSha256` 同一公式 |
| `keyringDecrypted` / `keyringAccounts` | 口令能否解开；keyring 中的公开地址 |
| `privateKey` | `match`、`matchedAddress`、`fp`；无效时 `problem` 只给类别与长度：`EMPTY` / `NON_HEX` / `WRONG_LENGTH` |
| `keystore` | `decrypted`、`matchesKeyring`、`matchedKeyringAddress`、`fp` |
| `mnemonic` | `match`、`keyringFp`、`inputFp`（去多余空格、转小写后比较） |
| `verdict` | `MATCH` / `NO_MATCH` / `DECRYPT_FAILED` / `KEYSTORE_NOT_DECRYPTED` / `INVALID_INPUT`；只有 `MATCH` 时退出码为 0 |

指纹 `fp` 为 SHA-256 的前 12 位十六进制，推不出原文，但也无需外发。口令错误（`DECRYPT_FAILED`）时不再询问材料。

**实测（2026-10-30，Profile 29）**：

```text
第一步  ROUNDTRIP RESULT: decrypt SUCCEEDED on CURRENT keyring（7 个账户，含旧 A TXX5Amt…CUyx 与 A′ TXV32sBL…ZiW9）
第二步  source: leveldb；keyringDecrypted: true；material: PRIVATE_KEY；verdict: MATCH；
        matchedAddress: TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9（A′）；secretsPersisted: false
        ciphertextSha256: de762c2642b0b6c57bec714cd8163d031251246e7bbb1863608c310668fd0766
```

第一次粘贴私钥时得到 `INVALID_INPUT`：终端在粘贴内容前后加了括号粘贴标记，旧的输入函数只滤掉了 ESC 字符，`[200~` 混进了私钥。修正后（忽略整段控制序列）重试即为 `MATCH`。

**与实例快照比对（只读，不解密）**：用 `parseTronlinkSnapshotText` 严格解析 `instances\tronlink-a\keys\local-wallet-tronlink-keyring.json`，其 `ciphertextSha256` 同为 `de762c26…8fd0766`，`owner` 为 A′、`source.profile` 为 `Profile 29`、导入于 2026-10-29T02:24:32Z。结论：`tronlink-a` 导入的就是 Chrome 当前的 keyring，导入后该 keyring 未变；启动 `tronlink-a` 后 `/local-wallet` 显示的 sourceVersion 前 12 位应为 `de762c2642b0`。`wallet5` 没有 TronLink 快照（签名用文件私钥），它的页面没有 sourceVersion 可比；10-29 那笔 A′ → B 的 Nile 验收转账由 `wallet5` 的文件私钥签名，与 TronLink keyring 无关。

以上是本机核对，不是链上证明。确需证明某笔交易出自这份 keyring，需在 `tronlink-a` 上解锁并单独授权一笔 Nile 小额转账，再用 `provenance` 查该交易的本机审计记录（§8.9）。

### 8.9 测试实例的密钥来源审计表（`migrate`）

服务每次启动、解锁、签名都会写入审计表（`lw_service_runs`、`lw_unlock_events`、`lw_unlock_failures`、`lw_sign_attempts`，以及 `lw_sign_claims` 上的 `run_id` / `unlock_id` / `key_source` / `source_version` 列）。这些表在服务启动时自动建立；审计功能加入前创建的数据库，可以不启动服务、先用 `migrate` 补上：

```powershell
cd D:\my-uniswap-interface-main\packages\sync-node-tron
node scripts/local-wallet-admin.mjs migrate --instance tronlink-a
node scripts/local-wallet-admin.mjs migrate --instance wallet5
```

- 只补表和列，不写任何运行、解锁或签名记录；旧记录的新列保持为空，不事后倒推来源。
- 数据库不存在时报 `NO_DATABASE`，不会新建；已齐全时只读检查、输出“已齐全，未改动数据库”。
- 不带 `--instance`（默认实例，旧 A 的数据库）一律拒绝（`USAGE`）。
- 迁移前请确认该实例的服务没有运行，并先备份数据库（`.sqlite`、`-wal`、`-shm` 三个文件）。

2026-10-30 已对 `tronlink-a`、`wallet5` 执行，迁移前备份在各实例目录的 `backup-20261030-pre-migrate\`，四张表均为空。默认实例的数据库在同日开发测试时被误加了同样的四张空表和四个空列（其他数据未变，与服务下次启动时自动建的结构相同），经确认保留。

按交易查本机审计记录（只读）：`node scripts/local-wallet-admin.mjs provenance --instance <名称> --txid <交易 ID>`。早于审计功能的交易会显示为“来源记录不完整”。

### 8.10 移动端安装包静态分析（`tl-apk-static-analyze.cjs`）

前面各节针对浏览器扩展。移动端 TronLink 的密钥存储方式不同（可能用 Android Keystore 包一层，但签名用的 secp256k1 私钥不在 Keystore 里生成），这里先做落盘静态分析：在官方发布的 APK 里找密钥存储接口和派生算法的名字，看它“提到了什么”。

```powershell
cd D:\my-uniswap-interface-main\packages\sync-node-tron
npm run tron:apk-analyze -- "D:\path\to\TronLink.apk"
# 或指定报告位置：
node scripts/tl-apk-static-analyze.cjs "D:\path\to\TronLink.apk" --out cache\apk-analysis\tronlink.json
```

- 工具只读：把 APK 当 ZIP 解析（从中央目录取大小和偏移，支持 stored / deflate），逐条目解压到内存，按固定词表计数。不下载、不安装、不运行、不反编译，也不改 APK。
- 词表分七类：`android-keystore`（AndroidKeyStore、KeyGenParameterSpec、setUserAuthenticationRequired、StrongBox）、`biometric`（BiometricPrompt、FingerprintManager）、`encrypted-storage`（EncryptedSharedPreferences、MasterKey、SQLCipher）、`kdf`（PBKDF2WithHmacSHA256/512、scrypt、Argon2、bcrypt）、`cipher`（AES/GCM、AES/CBC、AES/CTR、ChaCha20）、`hd-wallet`（secp256k1、`m/44'/195'`、bip39/bip44、bitcoinj、web3j）、`keystore-file`（wallet.json）。
- 报告默认写到 `cache\apk-analysis\<文件名>-<sha256 前 12 位>.json`，包含：APK 的 SHA-256 与大小；ZIP 条目总数、扫描数、跳过数及原因（`too-large` 超过 64 MiB、`zip64-unsupported`、`method-N` 不支持的压缩方式等）；每个命中词的类别、出现次数和所在条目样本；`categoriesPresent`。终端同时打印按类别分组的摘要。
- 路径不存在或缺参数时退出码为 2，文件不是 ZIP 时为 1。

**怎么读结果**：

1. 命中只说明字符串出现在包里，不等于实际被调用。第三方库（比如 web3j 自带的 scrypt）会带进大量用不到的名字，要结合所在条目（`classes*.dex`、`lib/*/*.so`、`assets/` 下的 JS bundle）判断。
2. 派生参数里的数字（迭代次数、scrypt 的 N/r/p）通常是编译进 dex 的整数常量，不以字符串形式出现，这个工具看不到。要确认参数，只能在获得授权的前提下做反编译阅读，或者对自己的测试钱包做动态观察，这不在本工具范围内。
3. 混淆（R8 / ProGuard）会改掉类名，但 `AndroidKeyStore`、`PBKDF2WithHmacSHA256` 这类 JCA 算法名是运行时字符串，一般会保留；React Native 等方案的业务逻辑可能在 `assets/` 下的 JS bundle 里，同样会被扫描。
4. 只分析你有权分析的、从官方渠道获得的安装包，并遵守 TronLink 用户协议和当地法律。仓库里不附带 APK，工具也不负责下载。

自测：`node --test test-node/tl-apk-static-analyze.test.mjs`（用合成 ZIP 和系统 `Compress-Archive` 生成的 ZIP，共 9 项）。

词表计数只说明名字出现过。`apk-probe.cjs` 对指定的 dex 和 so 再看一层：读 dex 字符串表里和 token-core / Android Keystore 相关的类名，并在 so 的可打印片段里截取 `struct … with N elements` 前后的字段名。只读，不反编译。

```powershell
node scripts/apk-probe.cjs "C:\Users\Administrator\Downloads\imToken-v2.apk"
# 换包时指定条目：--dex classes.dex --so lib/arm64-v8a/libsomething.so
```

默认条目是 imToken 的 `classes6.dex` 和 `lib/arm64-v8a/libtcx.so`。数字按「两边都不是数字」计数，所以 `181920` 里的 `8192` 不会被当成迭代次数。自测：`node --test test-node/apk-probe.test.mjs`。

**imToken-v2.apk（sha256 `db487bde66b317db…`，2026-11-05）读到的结果：**

`libtcx.so` 是 consenlabs 的 token-core（路径里有 `token-core/tcx-crypto/src/crypto.rs`）。字段名紧挨结构体，并且写明了字段个数：

- `CipherParams` 1 个字段：`iv`。
- `Pbkdf2Params` 4 个字段，紧挨着能看到 `c`、`prf`、`dklen`。
- `SCryptParams` 5 个字段，紧挨着能看到 `n`、`p`、`r`。
- 同一段 `crypto.rs` 字符串里有字面量 `aes-128-ctr` 和 `hmac-sha256`，旁边是 `encrypt`、`ciphertext`、`iv`。没有 `aes-128-cbc`、`aes-256-ctr`、`aes-256-gcm`。

因此这条路径的对称算法是 `aes-128-ctr`，PBKDF2 的 `prf` 对应 `hmac-sha256`。KDF 可以是 scrypt 或 PBKDF2。外层字段是 `cipher`、`cipherparams`、`ciphertext`、`mac`、`kdf`、`kdfparams`，和以太坊 keystore v3 同一套。

`LegacyKeystore` 正好 9 个字段：`version`、`id`、`crypto`、`encMnemonic`、`address`、`mnemonicPath`、`imTokenMeta`、`keyPath`、`Privates`。助记词密文在 `encMnemonic`，由 `crypto` 解开；so 里另有 TRON 路径 `m/44'/195'/0'/0/0`，以及 `get_derived_key need password`、`password_incorrect`。`SubstrateKeystore`（version 2 或 3，`xsalsa20-poly1305`，`sr25519`）是波卡，不是这条 secp256k1 路径。

这些数字不以字符串形式出现。`tl-apk-kdf-params.cjs` 改读 ARM64 指令：在可执行段里找 `MOVZ`/`MOVK` 拼出的立即数，并且后面紧跟着一条把该寄存器 `STR` 进内存的指令，附近 0x300 字节内还要引用 `KDF_ROUNDS`、`scrypt`、`pbkdf`、`hmac-sha256` 或 `tcx-crypto`。panic 字符串的长度（`KDF_ROUNDS` 是 10，`init scrypt params` 是 18）不在候选表里，不会被当成 log2(N)。

```powershell
node scripts/tl-apk-kdf-params.cjs "C:\Users\Administrator\Downloads\imToken-v2.apk"
```

这份 `libtcx.so` 的结果：含 `scrypt-0.10.0` 和符号 `KDF_ROUNDS`，没有 `argon2`。唯一落到 KDF 字符串旁边的立即数是 **262144**，写在结构体偏移 24（`pc 4c2664`，距 `KDF_ROUNDS` 156 字节）。这是从原生库提取的默认工作因子。不能把它写成 PBKDF2 的迭代次数 `c`，也不能只凭这个数说 scrypt 的 N、r、p 已经齐了。keystore 文件里的 `kdf` 仍决定用 scrypt 还是 PBKDF2；`n` / `r` / `p` / `c` 若写在 JSON 里，以文件为准。`r` 和 `p` 没有作为立即数出现在这个窗口。它和 TronLink 扩展的 PBKDF2 10,000 次不是同一个参数。

上游 token-core 在 2026-06 把新建库的默认 KDF 改成了 Argon2id，并把显式 PBKDF2 的默认迭代次数写成 600000。那是 PBKDF2 的 `c`。这份 APK 的 `libtcx.so` 没有 Argon2，仍带着工作因子立即数 262144。两件事对不上，也不能把 262144 和 600000 当成同一个参数的两个取值。

`classes6.dex` 里和 token-core 相关的类都在 `org.consenlabs.imtoken.nativemodule.tcx`：`TcxModule` / `TcxModuleImpl`（调进 `libtcx.so`）、`CacheDerivedKey`（带 `VerifyDerivedKeyParam`）、`BiometricProtectedData`、`BiometricDialogV23`。同一份 dex 还有 `setUserAuthenticationRequired`、`setBlockModes`、`setEncryptionPaddings`、`AndroidKeyStore`、`AES/CBC/PKCS7Padding`、`encryptData`、`decryptData`、`biometrics_password`、`check_biometric_mode`。大量 `PBEWithSHA…` 来自 SpongyCastle 的算法目录，不是 imToken 自己的 keystore。

和词表那一层的判断一致：密码经 scrypt 或 PBKDF2 在 `libtcx.so` 里解开 `encMnemonic`；指纹通过 Android Keystore 的 AES/CBC（使用前必须验证身份）保护 derived key 或密码。签名私钥不在 Keystore 里生成。

**参数口径（基线，与逐步说明「代码审查基线（冻结）」相同）：** TronLink 扩展 PBKDF2 的 `c` 是 10000。OWASP 建议的 PBKDF2-SHA256 `c` 是 600000；上游 token-core 在 2026-06 把显式 PBKDF2 的默认 `c` 写成 600000，那仍然是迭代次数。imToken 这份 APK 的 `KDF_ROUNDS` 是 262144，只称作默认工作因子，不写成 PBKDF2 的 `c`，也不据此补全 scrypt 的 N、r、p。具体钱包以 keystore JSON 的 `kdf` / `kdfparams` 为准。这次没有解密真实 keystore。imToken APK 只做了静态阅读，TronLink App 安装包尚未分析，上面的脚本输出不是手机上的运行时验证。官方 Android 包的获取方案正式名称是 SyncNode — TronLink Android APK Acquisition Baseline，继续冻结，获取路径不作任何调整，与逐步说明「代码审查基线（冻结）」相同：Google Play 官方安装 → Android 测试设备 → `adb devices` → `dumpsys package` → 核对 `versionName` → `pm path` → 提取全部 APK / split → `packages/sync-node-tron/tronlink-apk/` → SHA-256 + `apksigner` → DEX / SO / Android Keystore。包名 `com.tronlink.global`，目标版本 `4.22.2`，开发者 HELIX TECH COMPANY LIMITED，来源 Google Play。Play 页面日期 `Sep 22, 2026`、`version_log` 的 `2026-09-29 22:13:41 UTC`、`version.json` 的 `2026-09-30` 独立保存，不推断构建时间。GPG 指纹 `7B910EA80207596075E6D7BA5D34F7A6550473BA` 不是 Android 签名证书指纹。Windows 上每个 APK 用 `Get-FileHash -Algorithm SHA256` 和 `apksigner verify --verbose --print-certs`，并保存原始输出。本轮执行结果是：`scripts/tl-apk-acquire.cjs` 已准备，参数解析测试 5 项通过，缺少 `package:` 前缀的测试曾失败并已修正；ADB 未满足，设备未连接，脚本退出码 2，APK、SHA-256 和 `apksigner` 都未产生。当前没有 Android 设备，也没有 APK 文件，其余验收项目全部保持待执行。`packages/syncnode-v2.4` 单独记录验收，不计入本表。下一项只有连接设备后执行 `yarn tron:apk-acquire`。完整安装集合和身份验证证据齐备后，再进入 DEX、SO、Android Keystore 分析。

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

配套测试(`test-node/`,全部合成数据 + 临时 ClassicLevel 库,无真实钱包、无秘密)。2026-10-30 全量 576 个用例通过。

| 测试文件 | 覆盖 |
| --- | --- |
| `tl-keyring-roundtrip.test.mjs` | `deriveK`、`bpEncrypt/bpDecrypt` 往返 + 错误口令拒绝、`redact`、`extractKeyring`/`extractAllKeyringBlobs`(含 passkey_vault token) |
| `tl-keyring-read-leveldb.test.mjs` | `parseBlob`(直/双层/内嵌/垃圾)、`dims`、`redact`、`copyDbToTemp`(跳过 `LOCK`)、**CLI 子进程端到端读真实 ClassicLevel 库**并断言不泄明文 |
| `tl-keyring-match-verify.test.mjs` | `normKey`/`normPhrase`/`fp`;`parseBlob`;摘要与 `/local-wallet` sourceVersion 同公式;`extractKeyring` 读到最新值、LevelDB 打不开时退回 `extractKeyringRawScan`;`decryptKeystore`;交互流程(私钥 / Keystore / 助记词的 `MATCH`、`NO_MATCH`、`DECRYPT_FAILED`、`KEYSTORE_NOT_DECRYPTED`、`INVALID_INPUT` 及 `problem` 类别、退出码、`raw-scan` 来源标注、输出不含明文秘密);`tl-hidden-input`(不回显、退格、括号粘贴与方向键被忽略、Ctrl+C 取消、拒绝非交互输入) |
| `tl-keystore-address-check.test.mjs` | `hexToTronBase58`(USDT/A′ 公开向量)、`parseBlob`+`bpDecrypt`、`extractKeyring`(ClassicLevel) |
| `tl-find-addr.test.mjs` | `scanProfile`/`scanAllProfiles`(命中计数、无存储→null、忽略非 ldb/log) |
| `local-wallet-instance.test.mjs`(相关部分) | `migrate`:拒绝默认实例且不改动其数据库、不新建数据库、只补审计表与列、保留旧记录、重复执行不改动 |

为让脚本可被测试,5 个 `tl-*` 脚本都改成了**导出纯函数 + `require.main === module` 守卫**。`tl-keyring-match-verify.cjs` 的 CLI 已改为交互式(见 §8.8),其余脚本 CLI 行为不变。

顺带修正:`parseBlob` 第一分支原来只要对象有 `.data` 就返回(会误接 `{"data":"x"}`),统一收紧为必须同时含 `data/iv/salt`——更正确,且不影响直/双层/内嵌 JSON 的解析。

修改前后的脚本副本在 `packages/sync-node-tron/backup/20261030/`(`original/`、`modified/`、`modified-v2/`、`modified-v3/`),该目录未纳入 Git。

跑全部:`cd packages/sync-node-tron; node --test "test-node/tl-*.test.mjs"`,或 `yarn tron:test`(全量)。
