
# 逐步说明

| 步骤 | 产物 | 存放位置 | 是否保密 | 能否倒推 |
| --- | --- | --- | --- | --- |
| ① 用户输入 | 原始明文口令 | 用户记忆中；弹窗只短暂持有，交给后台 | 保密 | — |
| ② `sha256(口令 + "<trlk>")` | 主密钥 K（64 位十六进制） | 解锁期间留在后台内存，锁定时清空 | 保密 | 不能，哈希是单向的 |
| ③ `PBKDF2(K, salt, 10000)` | AES-256-GCM 密钥 | 只在解密那一刻存在（WebCrypto 密钥对象） | 保密 | 不能 |
| ④ AES-GCM 解密 | keyring 明文：助记词和各地址私钥 | 密文在磁盘（LevelDB），明文只短暂出现在内存 | 保密 | 可以：这一步是加密/解密，有密钥就能来回转换 |
| ⑤ `Q = d × G` | 公钥 | 随时可以从私钥算出，签名后也能从签名恢复 | 可公开 | 不能（椭圆曲线离散对数问题） |
| ⑥ keccak256，取后 20 字节，加 `41` | 地址 `T…` | 页面显示；`account_info` 里有明文副本 | 可公开 | 不能（哈希） |

几点补充：

- **salt 和 iv 不保密。** 它们和密文一起存在 `keyring` 字段里（`salt` 32 字节、`iv` 16 字节），作用是让同一个 K 每次加密出不同的密文，并让暴力破解时无法一次算出所有口令的结果。
- **口令对不对，靠的是 GCM 认证标签。** 第 ④ 步解密时，AES-GCM 会校验密文末尾 16 字节的认证标签：K 错了，标签对不上，解密直接失败。这就是 `checkData` 判断口令的方式，没有单独存放的口令校验值。
- **私钥不是由口令生成的。** 第 ④ 步只是把私钥「取出来」。私钥本身由助记词按 HD 钱包规则派生，keyring 里的 `accountIndex`、`addressIndex`、`coinType` 记录的就是派生路径。所以改口令只会让第 ①～③ 步变化，第 ⑤、⑥ 步完全不变。
- **地址不需要口令也能看到。** `tl-find-addr.cjs` 不解密，直接在明文元数据里搜索地址，原理就在这里。

## 仓库里对应的实现

`packages/sync-node-tron/scripts/tl-keyring-roundtrip.cjs` 复刻了第 ②～④ 步：

- 第 38 行 `deriveK`：`sha256(password + '<trlk>')` 取十六进制，对应第 ② 步；
- 第 13～23 行 `bpDecrypt`：PBKDF2-SHA256 迭代 10000 次，派生 AES-256-GCM 密钥并解密，对应第 ③、④ 步。

用合成数据就能自检这三步，不碰真实钱包：

```powershell
node packages/sync-node-tron/scripts/tl-keyring-roundtrip.cjs --selftest
# 期望：selftest decrypt-matches: true | wrong-password-rejected: true
```

第 ⑤、⑥ 步对应本包的公钥恢复和地址推导（`src/openssl-signature.mjs`）。区别在于：那里是从签名恢复公钥，不是从私钥正向计算。

第 ①～④ 步的耗时和第 ⑤、⑥ 步的派生都在本机核对过，脚本是 `scripts/tl-pbkdf2-bip.cjs`。它只用 BIP39 的公开测试助记词。最后一行用 coin type 60 调用 `TronWeb.fromMnemonic`，TronWeb 只接受 `m/44'/195'` 开头的路径，所以会以 `Invalid tron path` 退出；TRON 地址在这之前已经打印。下面第一节是这次测到的耗时，第二节是派生过程。

## 一、PBKDF2 迭代次数对暴力破解的影响

### 攻击的前提

攻击者必须先拿到 keyring 密文，也就是 LevelDB 文件。拿到之后就可以离线猜口令：每猜一个，就算一遍 `sha256(口令+"<trlk>")`，再跑 PBKDF2 10000 次，然后试解 AES-GCM。认证标签对得上，就说明猜中了。这个过程不经过 TronLink 界面，所以界面上的错误次数限制管不到。

### 每猜一次的成本

| 参数 | 本机单个 CPU 核心（实测） | 单块高端 GPU（估计） |
| --- | --- | --- |
| TronLink：PBKDF2-SHA256 迭代 10000 次 | 6.80 毫秒，约 147 次/秒 | 约 90 万次/秒 |
| OWASP 推荐：迭代 600000 次 | 376 毫秒，约 3 次/秒 | 约 1.5 万次/秒 |

CPU 一栏是 `tl-pbkdf2-bip.cjs` 在本机单个核心上的一次运行。GPU 一栏是按公开的 hashcat 基准换算的数量级：RTX 4090 跑迭代 999 次的 PBKDF2-HMAC-SHA256 大约是每秒 900 万次，迭代次数增加多少倍，速度就降为几分之一。前面那一步 `sha256(口令+"<trlk>")` 只算一次，对攻击成本几乎没有影响。

### 按 10000 次迭代、单块 GPU 估算，猜遍口令空间需要多久

| 口令 | 组合数 | 迭代 10000 次 | 迭代 600000 次 |
| --- | --- | --- | --- |
| 6 位纯数字 | 10⁶ | 约 1 秒 | 约 1 分钟 |
| 常见口令字典加变形规则 | 约 10⁹ | 约 20 分钟 | 约 20 小时 |
| 8 位小写字母 | 2.1×10¹¹ | 约 2.7 天 | 约 5 个月 |
| 8 位大小写字母加数字 | 2.2×10¹⁴ | 约 8 年（100 块 GPU 约 1 个月） | 约 460 年 |
| 10 位大小写字母加数字 | 8.4×10¹⁷ | 约 3 万年 | 约 180 万年 |

### 怎么理解这张表

- **迭代次数只带来固定倍数。** 10000 次提高到 600000 次，攻击变慢 60 倍，相当于口令多了约 6 bit 的强度。而口令每多一位随机的字母或数字，攻击就要慢 62 倍。所以口令本身的强度比迭代次数重要得多。
- **PBKDF2 不占内存，很适合用 GPU 和 ASIC 并行破解。** scrypt、Argon2 这类算法每次计算都要占用大量内存，更能抵抗这种并行攻击。TronLink 自己导出 Keystore 时用的就是 scrypt（N=2¹⁷，见文档 §6.4），强度反而比 keyring 本身高。
- **结论**：TronLink 的 keyring 用 10000 次迭代，低于当前的 OWASP 建议（600000 次）。一旦 keyring 文件泄露，弱口令几分钟到几天就会被破解，只有足够长的随机口令才扛得住。

## 二、助记词如何派生出 TRON 地址

使用 BIP39 官方测试助记词 `abandon abandon … abandon about`（共 12 个词），每一层都实际算了一遍。

```text
① 助记词（12 个词 = 128 bit 熵 + 4 bit 校验）
   │  BIP39：PBKDF2-HMAC-SHA512(助记词, "mnemonic" + 可选密码短语, 2048 次)
   ▼
② 种子（64 字节）     5eb00bbd…38e4   ← 与 BIP39 官方测试向量一致
   │  BIP32：HMAC-SHA512(key = "Bitcoin seed", 种子)
   ▼
③ 主私钥（左 32 字节）+ 链码（右 32 字节）
   │  BIP44 路径 m / 44' / 195' / 0' / 0 / 0，逐层派生
   ▼
④ 地址私钥 d
   │  Q = d × G
   ▼
⑤ 公钥     04ff21f8…831dc83
   │  keccak256，取后 20 字节，前面加 41
   ▼
⑥ 地址     41c8599111f29c1e1e061265b4af93ea1f274ad78a = TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH
           （tronweb 的 fromMnemonic 算出的结果相同）
```

### 各层说明

- **① 助记词。** 128 bit 随机熵后面接 4 bit 校验（取熵的 SHA-256 的前 4 bit），一共 132 bit，每 11 bit 对应 2048 词表里的一个词，正好 12 个词。
- **② 种子。** 这里也用了 PBKDF2，但它不是主要的防线：128 bit 熵本身就无法穷举。可选的「密码短语」（俗称第 25 个词）会让种子完全改变。注意它和 TronLink 的解锁口令是两回事。
- **③～④ 逐层派生。** 每一层都计算 `HMAC-SHA512(父链码, 数据 ‖ 序号)`，结果左 32 字节记为 IL，子私钥 = (IL + 父私钥) mod n，右 32 字节是子链码。
  - 带 `'` 的是硬化派生，数据用 `0x00 ‖ 父私钥`。只有掌握私钥的人才能算出这一层的子密钥。
  - 不带 `'` 的是普通派生，数据用父公钥的压缩格式。
- **路径各段的含义：**
  - `44'`：遵循 BIP44 规范；
  - `195'`：TRON 的币种编号（SLIP-44 规定）；
  - `0'`：第几个账户；
  - `0`：外部收款链；
  - `0`：第几个地址。
- **对应 TronLink keyring 里的字段。** `coinType`、`accountIndex`、`addressIndex` 记录的就是这条路径中的几段。

### 同一组助记词，不同币种

把币种编号换成 60（以太坊），会派生出另一把完全不同的私钥。所以 keyring 里同一个种子下的 TRON 地址和 EVM 地址（例如 `0x31C7…`），连底层那 20 字节都不一样，不是同一个地址的两种写法。我顺手也试了用 tronweb 按币种 60 的路径派生，被它拒绝了，报 `Invalid tron path`：`fromMnemonic` 只接受 `m/44'/195'/…` 开头的路径。

### 安全上的结论

助记词是所有密钥的根：拿到助记词，就能派生出所有链上的所有账户，而且不需要任何口令。TronLink 的解锁口令只保护本机磁盘上的那份副本。结合第一部分，这里有一个强弱对比：

- 助记词有 128 bit 熵，无法穷举；
- 保护它的本地口令如果很弱，在 keyring 文件泄露后几分钟就能被破解，攻击者从而拿到助记词本身。

所以本机这一层的强度，取决于口令本身。

我前面说的「keyring 文件」其实不太准确，它不是一个单独的文件，而是 TronLink 存在浏览器扩展存储里的一条记录：键名叫 `keyring`，值是加密后的钱包数据。这条记录实际写在 Chrome 用户目录下的一组 LevelDB 数据库文件里。

## 存放在哪里

TronLink 用浏览器的 `chrome.storage.local` 保存数据，Chrome 把它落盘到这个目录：

```text
%LOCALAPPDATA%\Google\Chrome\User Data\<Profile 名>\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec\
    000123.ldb   ← 数据块（可能经过 Snappy 压缩）
    000124.log   ← 最近写入的日志
    CURRENT、MANIFEST-…、LOCK
```

最后那串 `ibnejdfj…` 是 TronLink 的扩展 ID。这个目录是一个键值数据库，里面除了 `keyring`，还有 `passkey_vault`、`account_info`、`reduxed` 等记录（见文档 §2 的表格）。

## 里面装的是什么

`keyring` 的值是一段 JSON，由三部分组成：

```json
{ "data": "<Base64：密文 + 16 字节认证标签>", "iv": "<Base64：16 字节>", "salt": "<Base64：32 字节>" }
```

这就是 browser-passworder 格式的密文。解密方法就是上一轮讲的链路：口令 → K → PBKDF2 → AES-256-GCM。解开后的明文是 HD 钱包的完整内容（文档 §3.3）：

- 加密存放的助记词；
- 每个派生地址的 `privateKey`，以及派生路径 `coinType`、`accountIndex`、`addressIndex`。

本机实测的大小：Profile 6 的 `data` 是 1219 字节，Profile 29 的是 1389 字节。两份大小不同，是因为它们是不同的钱包，账户数量也不同。

## 解密的实现

口令不直接拿去解密。先算出 64 位小写十六进制的主密钥，这 64 个字符的 UTF-8 字节才是 PBKDF2 的口令。AES 密钥是现场派生的，用完即丢。明文是 UTF-8 的 JSON。

实现在 `scripts/local-wallet-tronlink-source.mjs` 的 `deriveTronlinkMasterKey` 和 `decryptKeyringWithMasterKey`。`scripts/tl-keyring-roundtrip.cjs` 的 `deriveK` 和 `bpDecrypt` 是同一套算法的 WebCrypto 写法。

### 密码入口

```text
口令字节
  │  SHA-256(口令字节 ‖ "<trlk>")，摘要再写成 64 位小写十六进制
  ▼
K（64 字节 ASCII，不是 32 字节原始摘要）
  │  PBKDF2-SHA256(K, salt, c = 10000, 输出 32 字节)
  ▼
AES-256 密钥
  │  data 的最后 16 字节是 GCM 认证标签，前面是密文
  │  AES-256-GCM(密钥, iv) 解密
  ▼
UTF-8 JSON：助记词和各地址私钥
```

`salt`、`iv`、`data` 都从 keyring 那条记录的 Base64 解出来。`salt` 32 字节，`iv` 16 字节。标签对不上时 `decipher.final()` 抛错，函数返回解锁失败。没有单独存放的口令哈希，口令对不对就是这一次认证能不能通过。

### passkey 入口

指纹或 PIN 只让认证器交出本次断言里的 `userHandle`。包装密钥不是指纹本身：

```text
W = SHA-256( UTF-8( userHandle 的 64 位十六进制 ‖ passkey_tronlink_salt 的 64 位十六进制 ) )
    再写成 64 位小写十六进制
```

然后用同一套 PBKDF2 和 AES-256-GCM 解 `passkey_vault`。解出来的 JSON 是一个字符串，内容就是上面的 K。再用 K 解 `keyring`，和密码入口的最后一步相同。编码以扩展 4.11.2 的源码为准，见 `deriveOriginalTronlinkWrappingKey`。拼接时保留十六进制原文的大小写，不先改成小写。

### 导出的 keystore 是另一套

扩展导出的 v3 keystore，以及 imToken `crypto` 那一层的字段形状，走 `scripts/tl-keyring-match-verify.cjs` 的 `decryptKeystore`：口令直接进入 scrypt 或 PBKDF2（参数取 JSON 里的 `kdfparams`），用 `keccak256(派生密钥的后 16 字节 ‖ 密文)` 对 `mac`，再用派生密钥的前 16 字节做 `aes-128-ctr`。这不是 keyring 的 AES-GCM。imToken 的 262144 仍然只是 `KDF_ROUNDS` 这个工作因子，不填进这里的 `c` 或 `n`。没有一份 imToken keystore JSON，这条函数没有对它运行过。

### 代码审查基线（冻结）

正式名称：SyncNode — TronLink Key Management Code Review Baseline。它是后续开发和代码审查的唯一基线。

| 路径 | 实现入口 | 最终操作 |
| --- | --- | --- |
| 密码解锁 | `deriveTronlinkMasterKey` | `decryptKeyringWithMasterKey` |
| Passkey 解锁 | `deriveOriginalTronlinkWrappingKey` | 解密 Vault、恢复 K、解密 keyring |
| V3 Keystore | `decryptKeystore` | KDF、MAC、AES-128-CTR |

`deriveK` / `bpDecrypt` 只是密码解锁同一算法的 WebCrypto 写法。

执行原则：

- 三条解密路径独立维护，不重新合并。
- 扩展解密逻辑不重复开发。
- KDF 参数定义保持冻结：PBKDF2 `c=10000`；imToken `262144` 不作为 PBKDF2 `c` 或 scrypt `n`。
- 不把静态分析描述成运行时验证。已有代码不代表本轮测试通过。
- 不把算法相同描述成私钥相同。
- 不绕过官方钱包保护提取私钥。官方钱包不需要向 SyncNode 暴露内部私钥。同一地址用测试钱包的地址、签名恢复结果和链上交易核对。若要验证两边使用同一私钥，只在用户主动控制的测试环境里做密钥一致性核对。

当前状态：已冻结通过 1 项，待执行 7 步。目前唯一通过的是三条解密路径代码审查基线。`packages/syncnode-v2.4` 单独记录验收，它的 Android 构建和设备验收仍待执行，不计入本表。

SyncNode — TronLink Android APK Acquisition Baseline 继续冻结，获取路径不作任何调整。不再寻找第三方 APK 镜像，也不重复研究已经冻结的扩展解密逻辑。目前没有 Android 设备和 APK 文件，因此不启动 DEX、SO 或 Android Keystore 分析，也不提前更新验收状态。后续只推进 APK 获取和身份验证，完成后再进入下一阶段。

### 当前执行基线

- 目标：`com.tronlink.global`
- 版本：`4.22.2`
- 开发者：HELIX TECH COMPANY LIMITED
- 来源：Google Play
- 保存目录：`packages/sync-node-tron/tronlink-apk/`

本轮执行结果：APK 获取脚本已准备，实际获取未完成。验收状态不因此改变。

| 项目 | 结果 |
| --- | --- |
| `tl-apk-acquire.cjs` | 已准备 |
| 参数解析测试 | 5 项通过 |
| 缺少 `package:` 前缀测试 | 曾失败，修正后恢复 |
| ADB 环境 | 未满足 |
| Android 设备 | 未连接 |
| 脚本退出码 | 2 |
| APK 下载 | 未执行 |
| SHA-256 | 未生成 |
| `apksigner` | 未执行 |
| DEX / SO / Keystore | 未开始 |

设备接入后的唯一流程：在 Android 测试设备上登录 Google Play，确认开发者 HELIX TECH COMPANY LIMITED，安装 `com.tronlink.global`，确认版本 `4.22.2`，开启 USB 调试并连接 Windows。然后在 `packages/sync-node-tron` 执行 `adb devices` 和 `yarn tron:apk-acquire`。

脚本继续执行这四项保护，任一不满足都不生成验收证据：恰好一台设备处于 `device` 状态；`versionName=4.22.2`；`pm path` 包含 `base.apk`；所有返回的 APK 路径均成功保存。GPG 指纹 `7B910EA80207596075E6D7BA5D34F7A6550473BA` 只写在来源记录里，单独标明它不是 Android 证书指纹。

最终目录是 `packages/sync-node-tron/tronlink-apk/`。其中有 `base.apk`、设备实际返回的 `split_config_*.apk`、`sha256-report.txt`、`apksigner-*.txt`、`apk-version.txt`、`apk-source.txt`、`acquisition-report.md`。文件名以设备返回结果为准。在这之前不启动 DEX、SO 或 Android Keystore 分析。

### APK 身份记录

| 项目 | 记录 |
| --- | --- |
| Package ID | `com.tronlink.global` |
| 目标版本 | `4.22.2` |
| 开发者 | HELIX TECH COMPANY LIMITED |
| 来源 | Google Play |
| SHA-256 | 待计算 |
| Android 签名 | 待验证 |
| 构建时间 | 未确认 |

三个日期继续独立保存，不推断构建时间：

| 来源 | 日期 | 版本号 |
| --- | --- | --- |
| Google Play 页面内嵌数据 | Sep 22, 2026 | 4.22.2 |
| `version_log`（`channel=googleplay`） | Tue, 29 Sep 2026 22:13:41 UTC | 4.22.2；说明 “1. Bug fixes and improvements.” |
| `tronlink-version` 的 `version.json` | 2026-09-30 | v4.22.2 |

`TronLink/tronlink-sig-verify` 的 GPG 指纹 `7B910EA80207596075E6D7BA5D34F7A6550473BA`（`build_tronlink <build@tronlink.org>`，自 `TronLink-Android-official_4.11.3` 起）是发布文件的 GPG 签名。它不能直接当作 Android APK 签名证书指纹。两者分别核验。

### 唯一获取流程

```text
Google Play 官方安装
        ↓
Android 测试设备
        ↓
adb devices
        ↓
dumpsys package
        ↓
核对 versionName
        ↓
pm path
        ↓
提取全部 APK / split APK
        ↓
packages/sync-node-tron/tronlink-apk/
        ↓
SHA-256 + apksigner 验证
        ↓
DEX / SO / Android Keystore
```

### 下一次执行的具体命令

Android 设备接入后，先执行：

```text
adb devices
```

确认设备后：

```text
adb shell dumpsys package com.tronlink.global
```

核对实际版本：

```text
adb shell dumpsys package com.tronlink.global | grep versionName
```

本机是 Windows，宿主没有 `grep`。版本核对放进设备 shell：

```text
adb shell "dumpsys package com.tronlink.global | grep versionName"
```

`versionName` 必须是 `4.22.2`。对不上就停，不把另一版当成这次的官方包。

获取全部安装文件：

```text
adb shell pm path com.tronlink.global
```

然后逐个拉取返回的路径，落点是 `packages/sync-node-tron/tronlink-apk/`：

```text
adb pull <设备返回的APK路径> ./tronlink-apk/
```

`pm path` 返回几条，就检查并保存几条，不能只提取 `base.apk`。路径用设备返回值。该目录已列入 `.gitignore`，安装包不进 git。

### 文件到手后的验证

Windows 环境用这两条。每个 APK 单独计算哈希、验证签名，并把原始输出存进 `tronlink-apk/`。

```text
Get-FileHash tronlink-apk\*.apk -Algorithm SHA256
apksigner verify --verbose --print-certs tronlink-apk\base.apk
```

`apksigner` 对每个 split 再跑一遍，原始输出各存一份。做完之前不进入 DEX、SO 或 Android Keystore。

### 身份通过之后

1. DEX 钱包存储与解锁分析。
2. SO 原生加密及 secp256k1 分析。
3. Android Keystore 密钥用途和认证要求分析。
4. 独立测试钱包验证。官方钱包解锁、签名，以及本机 KeyVault 签名。同一地址用测试钱包的地址、签名恢复结果核对。官方钱包不需要交出私钥。
5. TRON Nile 签名与交易回执。

### 验收表

| 项目 | 状态 |
| --- | --- |
| 三条解密路径代码审查基线 | 已冻结 |
| 获取官方 APK | 待执行 |
| APK 身份验证 | 待执行 |
| DEX 分析 | 待执行 |
| SO 分析 | 待执行 |
| Android Keystore | 待执行 |
| 测试钱包签名验证 | 待执行 |
| TRON Nile 交易及证据报告 | 待执行 |

「测试钱包签名验证」包含官方钱包解锁签名和本机 KeyVault 签名，以及地址 A 的核对。没有 Android 设备、没有 APK 文件、没有 Nile 交易证据时，不更新其他项目状态。不重新做已经冻结的扩展解密。

最终验收按 Acquisition Baseline 的顺序，不能跳步标通过。静态分析从 DEX / SO / Android Keystore 起，发生在 `tronlink-apk/` 里的完整集合、每个文件的 SHA-256 和 `apksigner` 原始输出都落盘之后。其后仍是独立测试钱包验证（地址 A）和 TRON Nile 签名与交易回执。

后续执行严格遵循：

1. 不重新开发已经完成的扩展解密。
2. 安装包只走 Google Play 官方安装 → Android 测试设备 → ADB 提取完整 APK 集合。
3. 先验证 APK 身份，再分析 DEX、SO 和 Android Keystore。
4. 使用独立测试钱包验证解锁和签名，并与本机 KeyVault 的签名身份对照。
5. 在 TRON Nile 完成测试交易并保存回执。
6. 没有实际证据的项目始终保持待执行。不以推测代替证据，不以代码存在代替测试通过。

下一项工作只有一个：连接符合条件的 Android 测试设备，执行 `yarn tron:apk-acquire`，取得完整安装集合和身份验证证据。交付目录是 `packages/sync-node-tron/tronlink-apk/`，包括：

1. `base.apk`
2. 所有设备返回的 split APK
3. 每个文件的 SHA-256
4. 每个文件的 `apksigner` 验证原始输出
5. APK 版本与来源记录

这五项齐了之后，才进入 Android 密钥存储分析、密码与 Passkey 解锁调用链、签名身份验证记录、TRON Nile 交易回执和完整验收报告。

## 需要注意的几点

- **Chrome 没有对这个目录额外加密。** 它不像 Chrome 保存的网站密码那样经过 Windows DPAPI 保护。以当前 Windows 用户身份运行的任何程序都能直接复制这些文件。所以恶意软件、整盘备份、磁盘被拿走，都属于「keyring 泄露」。泄露之后能否被破解，只取决于口令强度，也就是上一轮那张破解时间表。
- **旧值可能残留。** LevelDB 修改一条记录时并不就地覆盖，而是追加新值；旧值要等后台合并（compaction）时才会被清掉。所以改过口令以后，磁盘上可能仍留着用旧口令加密的 keyring。这也是文档 §8.5 强调要用正规 LevelDB 读取器读「当前值」、原始字节扫描可能读到旧值的原因。
- **读取时要先复制一份。** Chrome 运行时会锁住这个数据库，所以仓库里的 `tl-keyring-read-leveldb.cjs` 会先把目录复制一份，再在副本上读取，避免损坏实时数据。

## 和本包 KMS 路径的对比

TronLink 的安全模型是「私钥加密后存在本机磁盘，用口令保护」。KMS 路径里本机根本没有这样一份密文，私钥一直在 KMS 里，磁盘被整个复制走也拿不到它。

## 三、移动端

前面各节是浏览器扩展。TronLink App 的安装包还没有分析。这一节是手机平台本身的限制，以及本机 `imToken-v2.apk`（sha256 `db487bde66b3…`，约 89.7 MiB）里读到的结果。安装包只做静态阅读：不当作程序运行，也不解密任何钱包。

### 安全硬件签不了 TRON

iOS 的 Secure Enclave 和 Android Keystore（TEE 或 StrongBox）能保管密钥，但硬件曲线是 P-256 这一类 NIST 曲线，没有 secp256k1。TRON 和以太坊的签名私钥不能在芯片里生成，也不能在芯片里直接签名。P-256 只适合当外层的包装密钥，这和 passkey 的用法相同。真要让安全芯片自己授权，走的是 SyncAccount 的 P-256 签名人，由合约里的 `P256VERIFY` 验证；那样账户是合约地址，不再是原来的 `T…` 地址。

### imToken 这份包的两层

词表扫描、dex 字符串和 `libtcx.so` 的结构体字段对得上，结论是两层：

```text
口令 → scrypt 或 PBKDF2（libtcx.so）→ 解开 encMnemonic → 助记词 / 私钥 → secp256k1 签名（仍在 libtcx.so）
指纹 → Android Keystore 的 AES/CBC（使用前必须验证）→ 取回口令或 derived key（Java 层）
```

`libtcx.so` 是 consenlabs 的 token-core（路径 `token-core/tcx-crypto/src/crypto.rs`）。

- 助记词密文在 `LegacyKeystore.encMnemonic`，用同条记录里的 `crypto` 解开。这条记录还有 `version`、`id`、`address`、`mnemonicPath`、`imTokenMeta`、`keyPath`、`Privates`，一共 9 个字段。
- `crypto` 和以太坊 keystore v3 同一套字段：`cipher`、`cipherparams`（只有 `iv`）、`ciphertext`、`mac`、`kdf`、`kdfparams`。对称算法字面量是 `aes-128-ctr`。PBKDF2 的 `prf` 字面量是 `hmac-sha256`。`Pbkdf2Params` 能看到 `c`、`prf`、`dklen`；`SCryptParams` 能看到 `n`、`p`、`r`。
- 同一个 so 里有 TRON 路径 `m/44'/195'/0'/0/0`。Java 侧由 `org.consenlabs.imtoken.nativemodule.tcx.TcxModule` 调进来。
- 指纹在 `classes6.dex`：`BiometricProtectedData`、`BiometricDialogV23`、`CacheDerivedKey`，以及 `AndroidKeyStore`、`AES/CBC/PKCS7Padding`、`setUserAuthenticationRequired`。签名私钥不在 Keystore 里生成。
- 同一份 dex 里大量 `PBEWithSHA…` 来自 SpongyCastle 的算法目录。`librealm.so`、`libconnector.so` 里的 scrypt、Argon2、ChaCha20 来自它们自带的密码学库。`assets/blackDomains_2.23.0.json` 里的 `bip39`、`web3j` 是域名黑名单里的偶然子串。这几处都不算钱包自己的 KDF。
- `SubstrateKeystore`（version 2 或 3，`xsalsa20-poly1305`，`sr25519`）是波卡，和这条 secp256k1 路径无关。

### 三个数不要并成一种「迭代次数」

| 项目 | 数值 | 它是什么 |
| --- | --- | --- |
| TronLink 扩展的 PBKDF2 | 10,000 | 已核对的迭代次数 `c`：`sha256(口令+"<trlk>")` 之后的 PBKDF2-SHA256 |
| OWASP 对 PBKDF2-SHA256 的建议 | 600,000 | 同一类算法的建议迭代次数，用来对照扩展的 10,000 |
| imToken 这份 APK 里的 `KDF_ROUNDS` | 262,144 | 从 `libtcx.so` 立即数里读到的默认工作因子 |

262144 不能写成 PBKDF2 的迭代次数。常量名是 `KDF_ROUNDS`，数值写在结构体偏移 24。这份 so 同时链接了 scrypt 0.10.0，结构体里又有 `Pbkdf2Params.c` 和 `SCryptParams` 的 `n`、`p`、`r`。单凭这一个立即数，既不能说它就是 PBKDF2 的 `c`，也不能说 scrypt 的 N、r、p 已经齐了。某个钱包实际走哪条 KDF，看它 JSON 里的 `kdf`；`c` 或 `n`、`r`、`p` 若写在 `kdfparams` 里，以文件为准。这次没有读到用户的 keystore 文件。

这个数是 ARM64 立即数，不在字符串里。`tl-apk-kdf-params.cjs` 在可执行段里找 `MOVZ` / `MOVK` 拼出的数，要求它紧接着被 `STR` 写进内存，并且周围 0x300 字节内引用 `KDF_ROUNDS`、`scrypt`、`pbkdf`、`hmac-sha256` 或 `tcx-crypto`。panic 字符串的长度不在这张表里，例如 `KDF_ROUNDS` 的 10、`init scrypt params` 的 18。

这份 so 上的输出是：

```text
markers  scrypt-0.10.0=true  argon2=false  KDF_ROUNDS=true
stored round immediates next to a KDF string: 1
  pc 4c2664  value 262144  str offset 24  anchorDist 156
```

也就是：链接了 scrypt 0.10.0，没有 Argon2，有常量名 `KDF_ROUNDS`。唯一一处被写进内存、又挨着这些字符串的立即数是 **262144**，距 `KDF_ROUNDS` 156 字节。`r` 和 `p` 没有作为立即数出现在这个窗口里。

上游 token-core 在 2026 年 6 月把新建库的默认 KDF 改成了 Argon2id，并把显式 PBKDF2 的默认迭代次数写成 600,000。那是 PBKDF2 的 `c`。这份 APK 的 `libtcx.so` 没有 Argon2，仍带着上面的 262144。两件事对不上，也不能把 262144 和 600,000 当成同一个参数的两个取值。

### 和浏览器扩展对照

| | TronLink 扩展 4.11.2（已核对） | imToken 这份 APK（静态阅读） |
| --- | --- | --- |
| 密文放在哪 | Chrome LevelDB 里的 `keyring` 记录，同一 Windows 用户下的程序都能复制 | App 沙盒里的 keystore；这次没有读用户的钱包文件 |
| 口令怎么变成密钥 | `sha256(口令+"<trlk>")`，再 PBKDF2-SHA256，`c` = 10,000 | scrypt 或 PBKDF2。原生库里的默认工作因子立即数是 262144，它不是扩展那种 PBKDF2 的 `c`，也不含 scrypt 的 r、p。具体钱包以 JSON 里的 `kdf` / `kdfparams` 为准 |
| 对称加密 | AES-256-GCM，口令对错靠认证标签 | `aes-128-ctr`，另有 `mac` |
| 助记词密文 | keyring 明文里的助记词字段 | `LegacyKeystore.encMnemonic` |
| 指纹 | 扩展这条路径不用 Android Keystore | Keystore 的 AES/CBC，使用前要验证；不保管 secp256k1 私钥 |
| 离线破解 | 拷走 LevelDB 后，弱口令按第一节的表估算 | 若外层 AES 密钥只在硬件里，拷走密文不够；口令层本身仍是 scrypt / PBKDF2 |

### 这三个脚本分别做什么

都在 `packages/sync-node-tron`，只读，不下载安装包。

```powershell
npm run tron:apk-analyze -- "C:\Users\Administrator\Downloads\imToken-v2.apk"
npm run tron:apk-probe -- "C:\Users\Administrator\Downloads\imToken-v2.apk"
npm run tron:apk-kdf -- "C:\Users\Administrator\Downloads\imToken-v2.apk"
```

- `tron:apk-analyze`：按词表数密钥存储、KDF、加密算法和派生路径出现在哪些条目里。
- `tron:apk-probe`：读指定 dex 的字符串表，并截取 so 里 `struct … with N elements` 前后的字段名。默认条目是 imToken 的 `classes6.dex` 和 `lib/arm64-v8a/libtcx.so`。
- `tron:apk-kdf`：从 ARM64 立即数里找写进内存、又挨着 KDF 字符串的数。换别的包时用 `--so` 指定原生库。

这三个脚本只读安装包里的字符串和立即数。它们没有在手机上运行 imToken，也没有解开一份真实 keystore。TronLink App 的安装包还没有用它们分析过。

更细的字段和报告格式在 `TronLink-解锁实现流程与验证.zh-CN.md` §8.10。

### 参数口径（基线）

以后改这份记录和 §8.10 时保持：

- TronLink 扩展 PBKDF2 的 `c` 是 10000。
- OWASP 对 PBKDF2-SHA256 的建议 `c` 是 600000。上游 token-core 在 2026-06 把显式 PBKDF2 的默认 `c` 写成 600000，那仍然是 PBKDF2 的迭代次数。
- imToken 这份 APK 的 `KDF_ROUNDS` 是 262144，只称作默认工作因子。不写成 PBKDF2 的 `c`，也不据此补全 scrypt 的 N、r、p。
- 具体钱包以 keystore JSON 的 `kdf` / `kdfparams` 为准。这次没有解密真实 keystore。
- imToken APK 只做了静态阅读。TronLink App 安装包尚未分析。上面三个脚本的输出不是手机上的运行时验证。
