# Nile 合约字节码完整存档

新增源码编译复现与历史部署证据见 `TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/REPRODUCTION.zh-CN.md`。当前已补齐依赖并重编译，可执行代码精确匹配，但整段字节码因 metadata 不同尚未完全复现；历史部署区块包含关系已能离线验证。下文是初始存档快照说明，原始字节码及 19 项清单保持不变。

本目录保存节点原始查询结果与完整字节码，不截断，也不修改代码以匹配哈希。所有链上查询仅为只读，没有编译部署、签名或广播。

## USDT：TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf

对应子目录中的文件：

- `deployment-bytecode.hex` / `.bin`：完整部署字节码，15575 字节；与用户附件解码出的代码逐字节相同。
- `runtime-bytecode.hex` / `.bin`：节点 `getcontractinfo.runtimecode` 返回的完整运行时代码，14689 字节。
- `runtime-bytecode.formatted.hex`：按每行 64 字节排版，便于阅读；去除空白即与 runtime hex 完全相同。
- `abi.node.json`：节点原始 ABI 对象；`abi.reference.json`：用户提供的 ABI 数组，便于客户端使用。没有将两种 JSON 格式宣称为相同原文。
- `getcontractinfo.fullnode.json`、`getcontract.fullnode.json`：完整节点响应，不省略代码或 ABI。
- `references/`：用户附件的完整原文，包括 Solidity 主文件、两种 ABI 文本及字节码。原文只复制，不改写。Solidity 主文件引用的依赖没有由本工具重建，因此不声称这些源码已经重编译复现链上字节码。
- `manifest.json`：网络、地址、查询时间、字节数及二进制 SHA-256；`SHA256SUMS.json`：包括 manifest 在内的文件校验清单（不包括校验清单自身）。

部署代码 SHA-256：`2866816060782939f36b0f42dd695c197b72d4ea133f433a08575c9a528a93b5`。

运行时代码 SHA-256：`7ae2015d27ec7aec7c057f4a3dd026dfc224a0b9ee4017eccfa569ae167cbb2b`。

部署字节码和运行时代码不是同一份代码，不能互换哈希。[TRON GetContractInfo 文档](https://developers.tron.network/reference/getcontractinfo)明确区分这两个字段。本次公共 Nile 的 walletsolidity 合约查询接口返回 HTTP 405，因此只声明 FullNode 当前响应匹配及附件匹配，不声称已取得独立的固化视图 runtime 证明或历史区块证明。

## 发行者地址：THPvaUhoh2Qn2y9THCZML3H815hhFhn5YC

本次查询该地址的 `getcontract` / `getcontractinfo` 均为空对象，`getaccount` 显示普通账户。故没有为它生成虚构字节码。对应子目录保存账户响应、空合约响应与用户提供的 MultiSigWallet 源码参考，不声明源码对应于该地址已部署的合约。

## 复核

在包根目录执行 `node tools/verify-nile-contract-archive.mjs`：离线核对所有文件哈希、hex/bin 一致性、完整长度、格式化代码以及字节码附件匹配，不访问钱包或网络。

`node tools/archive-nile-contracts.mjs` 可从固定 Nile 端点重新读取代码并保存。支持 `--token-bytecode`、`--token-source`、`--issuer-source`、`--token-abi` 和 `--token-abi-encoded` 指定本地参考文件；提供字节码参考时必须严格匹配，否则拒绝写入。归档目录允许版本控制，但本次没有执行 git 提交。
