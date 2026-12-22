# 源码编译复现与历史部署证据（2026-11-03）

## 实际结论

已补齐源码依赖并在本地编译，运行时可执行部分 14646 字节完全一致；初始化执行代码、构造参数及 ABI 也一致。完整运行时仍为 14689 字节，但末尾 43 字节的 bzzr0 编译元数据尾段不相同，因而整段运行时代码和带构造参数的部署代码 SHA-256 尚未精确复现。没有修改编译结果、替换 metadata、复制链上代码伪造重编译结果。

历史部署证据已完成：两个公共 Nile 端点均返回固化部署交易和成功回执；已离线验证该交易在历史区块中的包含关系、区块头哈希与签名。此证据有明确的节点信任边界，不是独立完整节点的共识重放或历史状态树证明。

## 源码与编译器

`reproduction/sources/` 保存 10 份源码，来自 TRONSCAN 已验证源码的只读查询：

`POST https://nileapi.tronscan.org/api/solidity/contract/info`，请求 `{ "contractAddress": "TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf" }`。完整原始响应保存在 `reproduction/explorer-source.response.json`，没有提交新的验证或发布操作。

其中 TetherToken、StandardTokenWithFees、StandardToken、BasicToken、SafeMath、Ownable、Pausable、BlackList 为目标合约使用的依赖。原验证项目还包含 MultiSigWallet 和 Migrations，原样保留，不把它们当作本代币运行时的组成部分。用户主文件在仅统一 CRLF/LF 后与获取的主源码完全相同；原附件保持未修改。

编译器保存于 `reproduction/compiler/`，来自 [TRON 官方历史发布](https://github.com/tronprotocol/solidity/releases/tag/0.4.25_Odyssey_v3.2.3)。下载资产的 MD5 与官方同次发布的 md5.txt 一致，同时固定了 SHA-256；这属于发布下载完整性检查，不是另行验证的 GPG 发布签名。

必须区分：浏览器记录的标签是 `tron_v0.4.25+commit.69a1e72`，本次实际取得的官方 JS 资产报告 `0.4.25+commit.d2936a3b.mod.Emscripten.clang`。两者均记录在 compiler/manifest.json，未修改版本字符串。另尝试官方 Windows/Linux 资产和常见输入路径、换行、优化 runs、literal metadata 组合，未获得完整元数据匹配。不能仅凭发布标签推断二进制实际版本或断言差异只由某个特定选项造成。

`build/standard-input.json` 保存完整 Standard JSON 输入，optimizer disabled、runs 0；`standard-output.json` 是实际编译输出。compiled hex、ABI、metadata 均独立保存。`report.json` 明确区分 `runtimeExecutableExact:true` 与 `fullRuntimeExact:false`。43 字节尾段中包含元数据哈希及 CBOR 编码；严格全字节匹配仍需原部署时的确切编译器产物和完整输入，不能从哈希反推出缺失输入。

## 历史证据

部署交易：`bdcdf7400c577ada7fad9a2a8b1203fcb1950aeb00ce2bf7eacd46992d49e472`。

部署区块：`7086002`，区块 ID：`00000000006c1fb27d94be6c40b73fe40a8128807d119b70a70c07c7df94db63`。

`history/trongrid.bundle.json` 与 `history/nileex.bundle.json` 保存分别从 `https://nile.trongrid.io`、`https://api.nileex.io` 获取的创世块、固化交易、固化回执、部署区块与查询当时的固化高度。两者的区块 ID、创建交易、代码及结果一致，且创世块均为 Nile。

本地核验包括：

1. 对交易 raw_data_hex 重新计算 SHA-256，并用 TronWeb 对照 JSON/protobuf 编码。
2. 创建合约 payload 与原始部署字节码完全相同。
3. 历史回执为 SUCCESS，产生的合约地址正确，contractResult 与当前存档运行时代码相同。
4. 该部署区块恰有一笔交易。按 [java-tron 的 Merkle 规则](https://github.com/tronprotocol/java-tron/blob/develop/chainbase/src/main/java/org/tron/core/capsule/TransactionCapsule.java)对包含历史签名和 ret 的完整 protobuf 交易求 SHA-256，得到区块头 txTrieRoot。不能用 txID 代替这个叶子哈希。单叶树不需要兄弟节点路径。
5. 按 TRON protobuf 字段编码区块头，重算区块 ID；恢复出块签名地址，与头中 witness_address 相符；同时验证创建交易签名恢复地址与创建者相符。
6. 原始初始化 payload 内包含与存档相同的完整运行时代码，记录准确偏移，不依靠最新状态接口推断历史初始化数据。

信任边界：两个域名不是运营者独立性的证明；节点回执的 contractResult 没有单独的状态树证明。已校验签名只证明头中声明的地址签过它，未完整验证当年的 witness 排班、权限或从创世到当前的全部 DPoS 共识。此次交付应称为“多端点固化回读＋离线可校验的历史区块包含证据”，不能称为无信任的完整历史状态证明。

## 重跑命令

在包根目录运行：

```powershell
# 完全离线，从本地源码和固定编译器重新编译；执行代码不符会失败
node tools/reproduce-nile-usdt.mjs

# 严格整段匹配：当前预期退出码 2，明确报告 metadata 不一致
node tools/reproduce-nile-usdt.mjs --require-full-match

# 重新收集两个端点的只读历史证据
node tools/collect-nile-history.mjs

# 完全离线重新校验历史包含证据
node tools/verify-nile-history.mjs

# 离线校验本次证据和源码文件哈希
node tools/verify-usdt-research.mjs
```

初始代码存档的 19 个文件及附件未修改，其 manifest 是当时的快照。新增研究分别有自己的 SHA256SUMS.json；重新编译/收集历史后报告时间或文件内容可能变化，应重新生成本轮校验清单，不能把旧清单当新结果。

本轮本地测试 49 项通过、0 失败，TypeScript 检查通过；包含篡改创建代码、Merkle 根、运行时结果、区块签名和固化高度的拒绝测试。未发起新的钱包签名、广播、部署或 Git 提交。
