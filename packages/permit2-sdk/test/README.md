# TestEIP712Utils - 通用 EIP-712 测试工具库

## 🎯 概述

`TestEIP712Utils` 是一个专为 Solidity/Foundry 设计的通用 EIP-712 测试工具库，提供了一套完整的签名生成和验证解决方案。该工具库遵循"一套走天下"的设计理念，适用于所有基于 EIP-712 + msg.sender 的合约测试。

## 🚀 核心特性

- ✅ **100% 复用性** - 一套工具覆盖所有 EIP-712 场景
- ✅ **标准化流程** - 确保 msg.sender 一致性
- ✅ **完整覆盖** - 支持基础、批量、见证等所有签名类型
- ✅ **调试友好** - 详细的日志输出和验证功能
- ✅ **易于扩展** - 模块化设计，便于添加新功能

## 📁 文件结构

```
test/
├── utils/
│   └── TestEIP712Utils.sol          # 核心工具库
├── templates/
│   └── Permit2TestTemplate.sol      # 标准化测试模板
├── mock/
│   ├── MockERC20.sol               # 模拟 ERC20 代币
│   └── MockWitness.sol             # 模拟见证合约
└── README.md                       # 使用说明文档
```

## 🛠️ 核心函数

### 1. 基础签名生成

```solidity
function generateEIP712Signature(
    Vm vm,
    address spender,
    bytes32 domainSeparator,
    bytes32 structHash,
    uint256 signerSk
) internal returns (bytes memory signature)
```

### 2. 带见证的签名生成

```solidity
function generateEIP712SignatureWithWitness(
    Vm vm,
    address spender,
    bytes32 domainSeparator,
    ISignatureTransfer.PermitTransferFrom memory permit,
    bytes32 witness,
    string memory witnessTypeString,
    uint256 signerSk
) internal returns (bytes memory signature)
```

### 3. 批量签名生成

```solidity
function generateEIP712SignatureBatch(
    Vm vm,
    address spender,
    bytes32 domainSeparator,
    ISignatureTransfer.PermitBatchTransferFrom memory permitBatch,
    uint256 signerSk
) internal returns (bytes memory signature)
```

### 4. 授权签名生成

```solidity
function generateEIP712SignaturePermitSingle(
    Vm vm,
    address spender,
    bytes32 domainSeparator,
    IAllowanceTransfer.PermitSingle memory permitSingle,
    uint256 signerSk
) internal returns (bytes memory signature)
```

## 📝 使用示例

### 基础使用

```solidity
import {TestEIP712Utils} from "./utils/TestEIP712Utils.sol";

contract MyTest is Test {
    using TestEIP712Utils for *;
    
    function testBasicSignature() public {
        // 1. 准备数据
        ISignatureTransfer.PermitTransferFrom memory permit = ...;
        
        // 2. 生成签名
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712Signature(
            vm,
            SPENDER,
            domainSeparator,
            permit.hash(),
            ownerPrivateKey
        );
        
        // 3. 执行转移
        vm.prank(SPENDER);
        permit2.permitTransferFrom(permit, details, owner, signature);
        
        // 4. 验证结果
        assertEq(token.balanceOf(SPENDER), expectedAmount);
    }
}
```

### 带见证的使用

```solidity
function testWitnessSignature() public {
    // 1. 准备数据
    ISignatureTransfer.PermitTransferFrom memory permit = ...;
    bytes32 witness = MockWitness.hash(0);
    string memory witnessTypeString = "...";
    
    // 2. 生成带见证的签名
    bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
    bytes memory signature = TestEIP712Utils.generateEIP712SignatureWithWitness(
        vm,
        SPENDER,
        domainSeparator,
        permit,
        witness,
        witnessTypeString,
        ownerPrivateKey
    );
    
    // 3. 执行带见证的转移
    vm.prank(SPENDER);
    permit2.permitWitnessTransferFrom(permit, details, owner, witness, witnessTypeString, signature);
}
```

## 🔧 工具函数

### 签名验证

```solidity
// 验证签名有效性
bool isValid = TestEIP712Utils.verifySignature(finalHash, signature, expectedSigner);

// 输出详细验证信息
TestEIP712Utils.logSignatureVerification(finalHash, signature, expectedSigner);
```

### 环境信息

```solidity
// 输出测试环境信息
TestEIP712Utils.logTestEnvironment("testName", owner, spender, contractAddress);
```

### 哈希生成

```solidity
// 生成 EIP-712 最终哈希
bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, structHash);
```

## 🎯 应用场景

### 1. Uniswap Permit2 测试
- 基础签名转移
- 批量签名转移
- 带见证的签名转移
- 授权管理

### 2. 自定义 EIP-712 合约测试
- 多签合约
- 委托授权合约
- 跨链桥合约
- 复杂授权场景

### 3. CI/CD 自动化测试
- 多链测试
- 回归测试
- 性能测试
- 安全测试

## 🚀 快速开始

### 1. 复制工具库

将 `TestEIP712Utils.sol` 复制到你的测试目录：

```bash
cp test/utils/TestEIP712Utils.sol your-project/test/utils/
```

### 2. 导入并使用

```solidity
import {TestEIP712Utils} from "./utils/TestEIP712Utils.sol";

contract YourTest is Test {
    using TestEIP712Utils for *;
    
    function testYourContract() public {
        // 使用工具库生成签名
        bytes memory signature = TestEIP712Utils.generateEIP712Signature(...);
        
        // 执行测试逻辑
        // ...
    }
}
```

### 3. 运行测试

```bash
forge test --match-contract YourTest -vvv
```

## 🔍 调试技巧

### 1. 启用详细日志

```solidity
// 在测试中启用详细日志
TestEIP712Utils.logTestEnvironment("testName", owner, spender, contractAddress);
TestEIP712Utils.logSignatureVerification(finalHash, signature, expectedSigner);
```

### 2. 验证签名

```solidity
// 验证签名是否正确
bool isValid = TestEIP712Utils.verifySignature(finalHash, signature, expectedSigner);
require(isValid, "Signature verification failed");
```

### 3. 检查 msg.sender

确保在生成签名和调用合约时，`msg.sender` 都是相同的地址（通常是 `SPENDER`）。

## 📋 最佳实践

### 1. 标准流程

```solidity
// ✅ 正确的流程
vm.startPrank(SPENDER);
bytes32 structHash = permit.hash();  // msg.sender = SPENDER
bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
bytes memory signature = sign(finalHash);
vm.stopPrank();

vm.prank(SPENDER);
permit2.permitTransferFrom(..., signature, ...);  // msg.sender = SPENDER
```

### 2. 错误示例

```solidity
// ❌ 错误的流程 - msg.sender 不一致
bytes32 structHash = permit.hash();  // msg.sender = 测试合约地址
vm.prank(SPENDER);
permit2.permitTransferFrom(..., signature, ...);  // msg.sender = SPENDER
```

### 3. 测试组织

- 将通用函数放在工具库中
- 使用模板文件作为新测试的起点
- 保持测试函数简洁，专注于业务逻辑
- 添加详细的断言和错误信息

## 🎉 总结

`TestEIP712Utils` 工具库提供了一套完整的、可复用的 EIP-712 测试解决方案。通过使用这个工具库，你可以：

- 🚀 **快速上手** - 几分钟内完成 EIP-712 测试设置
- 🔄 **批量复用** - 一套代码覆盖所有相关场景
- 🛡️ **减少错误** - 标准化的流程避免常见问题
- 📊 **提高效率** - 专注于业务逻辑而非签名细节

现在你拥有了一个**生产级别的 EIP-712 测试框架**，可以自信地应用到任何基于 EIP-712 + msg.sender 的合约测试中！

---

**如有问题或需要进一步帮助，请参考模板文件或联系开发团队。** 