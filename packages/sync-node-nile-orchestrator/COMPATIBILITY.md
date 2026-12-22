# 多合约/原子执行核实

核实日期：2026-11-03。结论：不启用原生 AccountPermissionUpdateContract + TransferContract 单笔原子路径。协议、节点和钱包三方均有明确支持的条件不成立。

协议定义：[TRON Tron.proto](https://github.com/tronprotocol/protocol/blob/master/core/Tron.proto)，Transaction.raw.contract 前明确注释 `only support size = 1`。字段为 repeated 是为扩展预留，不能据此推断允许多个合约。

节点实现：[java-tron Manager.java](https://github.com/tronprotocol/java-tron/blob/develop/framework/src/main/java/org/tron/core/db/Manager.java)，检索 `processTransaction`：检查 raw_data.contract 列表长度，不为 1 则抛出 `ContractSizeNotEqualToOneException`。本包在客户端也拒绝长度不为 1 的交易。网页引用是移动分支，后续升级应重新核验。

钱包文档：[TronLink General Transfer](https://docs.tronlink.org/dapp/transfer/) 描述单笔构造、钱包确认签名、广播；[Multi-Signature Transfer](https://docs.tronlink.org/dapp/multi-sign-transfer/) 中 multiSign 是收集同一交易的多方签名，不是多合约原子批处理。未找到可推翻上述协议/节点限制的原生账户原子批处理保证，不声称已验证安装中的 TronLink 版本。

实测公共端点 `https://nile.trongrid.io` 的创世块与固定 Nile 指纹相符。只读探测报告节点版本 `4.8.2.4.PQ1_build1`、固化高度 `72371697`。这证明连接网络身份与当时的读接口可用，不等价于对该部署二进制进行源码证明。本次没有提交双合约交易做拒绝实验，因为用户禁止广播任何真实交易。

TVM 内部多合约调用的原子性不表示能把原生系统权限更新装进同一笔用户转账。未来若引入不同智能账户或钱包批处理，须重新逐项核实协议、钱包与节点语义；本包没有自动切换路径。
