# 隐私政策 — TronLink iOS

## 1. 简述 — 我们的承诺

TronLink iOS 是一个 **非托管、设备端钱包**。您的私钥、助记词、钱包地址和交易哈希 **绝不会以明文形式离开您的设备**。我们唯一传输的数据是 **汇总、匿名化的使用统计数据**，仅用于帮助我们改进产品。我们无法将这些数据与您、您的钱包、您的 IP 地址或您的设备关联起来，而证明这一点的代码已根据 Apache-2.0 许可协议开源。

如果您只阅读本文件中的一行，请阅读这一行：

> **我们不收集存储在设备上的钱包地址。我们收集的是在您的设备上生成的随机 UUID，您可以随时通过清除应用数据将其删除，我们也无法将其反向解析为所代表的钱包地址。**

---

## 2. 设计原则

TronLink iOS 建立在四项不变原则之上。所有涉及用户数据的代码路径都必须满足这四项原则：

1. **本地优先** — 敏感信息（私钥、助记词、地址）仅在设备上处理和存储。后端无法恢复这些信息，而不只是承诺不获取它们。
2. **从设计上不具识别性** — 遥测负载的设计确保任何字段，无论单独还是组合使用，都不能与真实地址、真实用户或真实交易关联。
3. **汇总而非细化** — 每笔交易的金额和时间戳在传输前均在本地进行汇总和分桶。我们看到的是数据分布，而不是单个数据点。
4. **可审计** — 本文件中的每项声明都可对应到公开源码树中的具体文件。如果您不信任文字描述，请阅读代码。

---

## 3. 始终保留在您设备上的内容

下列项目仅在应用的 **私有 iOS 沙箱** 中生成、使用和存储（包括 `Application Support/` 中的 FMDB/SQLite 数据库 `TronLinkMetrics.sqlite`，该数据库被标记为 **不包含在 iCloud 备份中**，以及应用的私有存储），并且 **绝不会传输** 到 TronLink 或任何第三方控制的服务器：

| 项目 | 存储位置 | 是否发送到后端？ |
| --- | --- | :---: |
| 助记词 / 种子 | 在应用沙箱中加密存储 | **从不** |
| 私钥 | 在应用沙箱中加密存储 | **从不** |
| 公钥 | 在本地由私钥派生 | **从不** |
| 钱包地址（TRX） | 应用沙箱 + `TronLinkMetrics.sqlite` | **从不** |
| 交易哈希 | 签名期间保存在内存中 | **从不** |
| 合约调用参数 / 负载 | 签名期间保存在内存中 | **从不** |
| 交易对方地址 | 签名期间保存在内存中 | **从不** |
| 设备指纹 / IDFV / IDFA | 不收集 | **从不** |
| IP 地址 | 不存储或记录 | **从不** |
| 电子邮件 / 电话 / KYC 信息 | 不请求 | **从不** |

该钱包在 **服务器端无状态**：无需注册账户、无需验证电子邮件，也无需建立个人资料。TronLink iOS 不具备这些可能泄露的输入。

指标数据库还通过 `isExcludedFromBackupKey` 被 **排除在 iCloud 备份之外**，因此不会传播到 Apple 管理的任何云服务。

---

## 4. 匿名分析模块：实际工作方式

为了改进应用，我们需要回答诸如 *“上周有多少用户质押了 TRX？”* 或 *“TRC-20 的典型交易金额分布是什么？”* 等问题。我们在 **从未知晓任何单个用户身份** 的情况下回答这些问题。本节将说明具体原理。

相关代码位于 [`tronlink-iOS-core/Classes/Metrics/`](https://github.com/TronLink/tronlink-iOS-core/tree/main/tronlink-iOS-core/Classes/Metrics)。

### 4.1 地址 → UUID：单向、仅限本地

当分析模块需要钱包标识符时，它 **不会** 使用钱包地址，而是请求或生成一个随机 UUID：

```swift
// tronlink-iOS-core/Classes/Metrics/Reporter/TRXAddressMapManager.swift
public func id(for address: String) -> String {
    let normalized = Self.normalizeAddress(address)
    var existing: String?
    queue.sync { existing = mapping[normalized] }
    if let v = existing { return v }

    var result = ""
    var needsSave = false
    queue.sync(flags: .barrier) {
        if let v = self.mapping[normalized] { result = v; return }
        var candidate = Self.generateUUIDFull()              // UUID().uuidString
        while self.usedIds.contains(candidate) {              // collision-safe
            candidate = Self.generateUUIDFull()
        }
        self.mapping[normalized] = candidate
        self.usedIds.insert(candidate)
        result = candidate
        needsSave = true
    }
    if needsSave {
        DispatchQueue.global(qos: .utility).async {
            TRXMetricsDBManager.shared.saveAddressMappings(self.allMappings()) // on-device only
        }
    }
    return result
}
```

`generateUUIDFull()` 调用 Apple 的 `UUID().uuidString`（RFC 4122 v4，由系统 CSPRNG 提供 122 位熵）。每个候选 UUID 都会与内存中的 `usedIds` 集合进行核对，确保同一设备上的两个不同地址不会重复使用同一个 UUID。

这很重要，因为：

- `address → uuid` 映射 **仅存在于您设备上应用的私有沙箱内**（FMDB 路径为 `Application Support/TronLinkMetrics.sqlite`；对于从旧版本升级的用户，还会从旧版 `UserDefaults` 键进行一次性迁移）。我们的服务器从未见到生成该 UUID 的地址。
- UUID **不是由** 地址、公钥或任何其他属性派生的，不存在反向函数。
- 同一人拥有的两个钱包会生成 **两个互不相关的 UUID**。后端无法将它们归为同一个用户。
- 清除应用数据或卸载应用会销毁映射。下一次会话将生成新的 UUID，从而切断与此前报告之间的连续性。应用也提供 `removeMapping(for:)` 和 `resetAllMappings()` 用于显式删除。

### 4.2 金额 → 对数分桶

每笔交易的精确金额不会传输。在交易记录进入队列之前，金额会被替换为 **九个对数直方图分桶标签之一**：

| 分桶 | 范围（代币单位） |
| --- | --- |
| A1 | (0, 1] |
| A2 | (1, 10] |
| A3 | (10, 100] |
| A4 | (100, 1 000] |
| A5 | (1 000, 10 000] |
| A6 | (10 000, 100 000] |
| A7 | (100 000, 1 000 000] |
| A8 | (1 000 000, 10 000 000] |
| A9 | (> 10 000 000) |

一笔 `1234.56 USDT` 的转账会记录为分桶 `A5`，计数为 `count: 1`。精确金额、收款方和交易哈希均被丢弃。后端无法根据这些直方图重建特定交易，只能看到汇总信息，例如“用户今天进行了 N 笔金额在 1 000 至 10 000 之间的转账”。其实现为 `TRXStatisticalUploadManager.swift` 中的 `distributionTokenAmount(forTokenAmount:localHierarchyArr:)`。

注意：直方图仅针对 **TRX**（`tokenAddress == "_"`）和 **USDT** 合约计算。其他代币不填充直方图分桶字段，接收方只能看到该组的汇总计数和汇总总额。

### 4.3 上传前的本地聚合

TronLink iOS 在设备上以 `(uid, actionType, tokenAddress, day)` 为键合并记录，然后才发送数据。假如您在同一天内进行十笔金额相近的 TRC-20 转账，后端收到的是 **一行** `count: 10` 的数据，而不是十个独立事件。此步骤会丢弃每笔交易的时间信息，仅保留 UTC 日期。

### 4.4 “基础模式”开关

报告功能由用户控制的开关管理。TronLink iOS 在设置中提供 **“基础模式”开关**（`isBasicFunctionOpen`）。开启后，应用将以最简、无遥测模式运行：不写入资产快照，不写入交易记录，也不会尝试上传。

```swift
// tronlink-iOS-core/Classes/Metrics/Reporter/TRXStatisticalUploadManager.swift
public func uploadStatisticalData() {
    if (dataConfig?.isBasicFunctionOpen ?? false) ... {
        return
    }
    ...
}
```

实际的网络上传由宿主应用通过 `TRXMetricsDataSource.uploadStatisticalData(parameters:visible:success:failure:)` 委托方法执行。分析模块内部没有能够自行触发上传的硬编码报告端点。

此外，**仅观察钱包（Watch-only Wallet）** 在数据源头即被排除（`isWatchWallet`）。无论开关状态如何，它们都不会进入数据准备阶段。

上传还要求宿主应用报告在线或预发布环境（`isOnlineEnvironment` 或 `isPreReleaseEnvironment`）。这一规则适用于 Debug 和 Release 构建，并在调用宿主上传委托前再次检查。它限制了报告行为，但不会改变现有的本地统计存储规则或旧版数据迁移规则。

### 4.5 传输加密

在参数离开设备之前，这些值会使用为每次请求派生的密钥进行 AES 加密：

```swift
// tronlink-iOS-core/Classes/Metrics/Utils/TRXMetricsEncryptTool.swift
private static func generateKey(secretKey: String, ts: String) throws -> String {
    let salt = Array((ts + "123").utf8)
    let pbkdf2 = try PKCS5.PBKDF2(
        password: Array(secretKey.utf8),
        salt: salt,
        iterations: 64,
        variant: .sha2(.sha256)
    )
    return Data(try pbkdf2.calculate()).base64EncodedString()
}
```

加密算法为 **AES-256/CBC/PKCS#7**。密钥通过 **PBKDF2-HMAC-SHA256**（64 次迭代）从请求时间戳和签名派生；每次加密均使用新生成的随机 16 字节初始化向量（`AES.randomIV(16)`），并将该向量放在密文前面。即使负载已完成汇总并不具识别性，仍会在离开设备前增加一层保护。

### 4.6 上报后，即被遗忘

后端确认每日批次后，前几日的数据行将从 **本地存储中删除**：

```swift
// tronlink-iOS-core/Classes/Metrics/Reporter/TRXStatisticalUploadManager.swift
if isUploadSuccess {
    self.metricsQueue.async {
        self.deletedBeforeTodayAssetsData()
        ...
        self.deletedBeforeTodayTransactionsData()
        ...
    }
}
```

当天的数据行会保留至 UTC 日期切换，以便合并当天后续事件；一旦日期切换，该行会与其他数据一起被删除。本地不会保留滚动数据档案，因而不会在之后遭到泄露。

---

## 5. 后端可以看到的内容：具体示例

为了具体说明上述机制，以下是报告器采用的原始负载格式，来自 `TRXStatisticalUploadViewModel.buildAssetParameter` / `buildTransactionsParameter`：

**资产快照（每日，每个 UUID）：**

```
V1X|<uuid>|<idType>|<trxBalance>|<usdtBalance>|<usdBalance>|<date>|
```

**交易记录（每日，每个 UUID + actionType + 代币，汇总）：**

```
V1Y|<uuid>|<idType>|<actionType>|<count>|<tokenAddress>|<tokenAmount>|<energy>|<bandwidth>|<burn>|<date>|A1:1,A2:3|
```

请注意，这两种负载均 **不包含** 以下内容：

- ❌ 钱包地址
- ❌ 交易对方地址
- ❌ 交易哈希
- ❌ 每笔交易的精确金额（由分桶直方图替代；`<tokenAmount>` 为当天针对 `(uid, actionType, tokenAddress)` 分组的汇总总额，而不是某笔交易的金额）
- ❌ 比 UTC 日期更精确的时间戳
- ❌ IP 地址、IDFV、IDFA、设备型号
- ❌ 应用版本或 iOS 版本
- ❌ 用户选择的 RPC 端点

`<tokenAddress>` 字段指的是被转移的代币合约（例如 USDT 合约。TRC10 使用数字 ID 前缀，TRC20 使用合约地址前缀），**不是** 您的钱包地址。对于 TRX，该字段为字面占位符 `_`。

末尾的 `A1:1,A2:3` 是各分桶的计数列表。空分桶会被省略；对于 TRX 和 USDT 之外的代币，该字段本身会被完全省略。

---

## 6. 为什么我们无法重新识别您，即使我们想这样做

一个常见且合理的问题是：*“你们承诺不将我的 UUID 与我的地址关联，但你们能这样做吗？”*

不能。该架构从源头上使其无法实现：

1. **钱包地址从未离开您的设备。** UUID 映射表保存在应用私有 `Application Support/` 目录下的 `TronLinkMetrics.sqlite` 中，该文件被排除在 iCloud 备份之外。后端没有读取它的 API，TronLink iOS 也没有上传该文件的代码路径。
2. **UUID 是随机生成的，而非派生的。** 不存在能够将 UUID 反向映射为地址的密钥、盐或哈希函数。映射仅存在于您生成的本地数据库记录中。
3. **即使拥有完整服务器日志，我们也没有可关联的锚点。** 报告不包含 IP、IDFV、IDFA、设备指纹或应用实例 ID。后端基础设施还会在数据摄取时移除各用户的网络层 IP 地址。
4. **多钱包用户与多个独立用户安装无法区分。** 每个地址均拥有一个独立 UUID（并通过内存中的 `usedIds` 集合核验唯一性），因此，一个拥有五个钱包的人在统计上等同于五个分别拥有一个钱包的人。

最强的隐私保障，是提供方即使受到强制也无法违反的保障。这正是其中之一。

---

## 7. 我们不会将您的数据用于哪些用途

我们不会这样做，TronLink iOS 也不会使我们能够：

- 向广告商、数据经纪商或分析服务商（Segment、Mixpanel、Amplitude、Google Analytics、Firebase Analytics 等）出售或分享使用数据。
- 建立有关您的持仓、余额或交易行为的个人档案。
- 根据疑似所有权对钱包进行聚类。
- 向您发送营销电子邮件或推送通知（我们既没有您的电子邮件地址，也没有您的设备推送令牌）。
- 跨应用、dApp 或会话跟踪您。
- 响应针对个人用户数据的传票，因为我们并不持有这些数据。

---

## 8. 开源：验证，而非盲目信任

上述每项声明均可验证。完整源码发布于：

> **<https://github.com/TronLink/tronlink-iOS-core>** — Apache-2.0

推荐的审计清单：

- `tronlink-iOS-core/Classes/Metrics/Reporter/TRXAddressMapManager.swift` — 确认地址从未离开设备；UUID 通过设备上的 `UUID().uuidString` 生成，并进行冲突检查。
- `tronlink-iOS-core/Classes/Metrics/Reporter/TRXStatisticalUploadManager.swift` — 确认门控逻辑（`isBasicFunctionOpen`、`isShastaEnvironment`、`isWatchWallet`、`isTokenCloudSyncClose`、发布环境检查）及上传后删除前几日数据行的机制。
- `tronlink-iOS-core/Classes/Metrics/Reporter/TRXMetricsDataSource.swift` — 确认由宿主应用，而不是 Core，通过委托方法完成实际网络上传。
- `tronlink-iOS-core/Classes/Metrics/Repository/TRXStatisticalUploadViewModel.swift` — 确认传输格式 `V1X|...` / `V1Y|...` 以及不存在钱包地址字段。
- `tronlink-iOS-core/Classes/Metrics/Model/TRXStatisticalUploadModel.swift` — 确认可上传的字段范围。
- `tronlink-iOS-core/Classes/Metrics/Utils/TRXMetricsEncryptTool.swift` — 确认传输加密细节（AES-256/CBC/PKCS#7、PBKDF2-HMAC-SHA256、随机 IV）。
- `tronlink-iOS-core/Classes/Metrics/DataBase/TRXMetricsDBManager.swift` — 确认 `TronLinkMetrics.sqlite` 仅在本地存储，并被排除在 iCloud 备份之外。
- `git log tronlink-iOS-core/Classes/Metrics/` — 审查变更历史。

我们欢迎独立审查，并将可复现的隐私回归视为安全事件。

---

## 9. 您的控制权

- **启用基础模式：** 在 TronLink iOS 的设置中开启 **基础模式** 开关。当基础模式开启时，应用会跳过资产快照和交易记录（不构造或排队负载，也不发起网络请求）。
- **清除本地 UUID：** 通过系统设置清除应用数据，或卸载应用，将销毁 `TronLinkMetrics.sqlite` 中的 `address → uuid` 表。后续会话将使用全新、不相关的 UUID。
- **使用仅观察钱包：** 仅观察钱包在报告源头被排除（`isWatchWallet`）。
- **使用测试网络：** Shasta 测试网络上的活动不纳入报告（`isShastaEnvironment`）。
- **检查传输流量：** 由于 Core 将负载交由宿主应用执行实际网络调用，您可以使用代理工具（例如 Charles、Proxyman）验证开启基础模式时是否有数据发送。

---

## 10. 数据保留

- **本地资产 / 交易缓存**（`AssetSync`、`TransactionSync`）：成功上传后，前几日的数据行由 `deletedBeforeTodayAssetsData()` / `deletedBeforeTodayTransactionsData()` 立即清除。当天的数据行跨 UTC 日期边界保留，以允许同日数据合并。
- **本地地址 → UUID 映射**（`AddressMap`）：在应用安装期间保留，以便替代标识 UUID 保持稳定；当卸载应用、清除应用数据，或调用 `removeMapping(for:)` / `resetAllMappings()` API 时销毁。
- **服务器端汇总记录：** TronLink 根据第 4 节所述用途，按需要保留这些记录。

---

## 11. 隐私政策变更

数据处理方式的重大变更将在源码仓库的发布说明中公布，并要求在同一次提交中同步更新本文件。如果未来的代码变更会将数据收集范围扩展至本文件描述之外，本文件将在该变更之前或与该变更同时更新。
