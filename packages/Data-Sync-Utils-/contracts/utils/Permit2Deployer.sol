// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title DevPermit2Deployer
 * @notice 仅供 Hardhat 本地链测试 CREATE/CREATE2 行为。
 * @dev 生产环境必须使用已经存在的官方 Permit2，禁止部署替代实现。
 */
contract DevPermit2Deployer {
    error LocalDevelopmentOnly(uint256 chainId);
    // 官方Permit2地址
    address public constant OFFICIAL_PERMIT2_ADDRESS = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    
    // 部署事件
    event Permit2Deployed(address indexed deployer, address indexed deployedAt, string strategy);
    
    /**
     * @dev 合约构造函数
     * @notice 空实现是故意的，因为不需要初始化任何状态
     */
    constructor() {
        if (block.chainid != 31337) {
            revert LocalDevelopmentOnly(block.chainid);
        }
    }
    
    /**
     * @notice 在目标地址部署合约
     * @param bytecode 要部署的合约字节码
     * @param salt CREATE2盐值
     * @return 部署的合约地址
     * @dev 使用内联汇编是必要的，因为CREATE2只能通过汇编代码调用
     */
    function deployWithCreate2(bytes memory bytecode, bytes32 salt) public returns (address) {
        address addr;
        /* solhint-disable no-inline-assembly */
        assembly {
            addr := create2(
                0,          // 不发送ETH
                add(bytecode, 0x20),
                mload(bytecode),
                salt
            )
            
            if iszero(extcodesize(addr)) {
                revert(0, 0)
            }
        }
        /* solhint-enable no-inline-assembly */
        
        emit Permit2Deployed(msg.sender, addr, "CREATE2");
        return addr;
    }
    
    /**
     * @notice 使用CREATE2尝试部署到官方Permit2地址
     * @param bytecode 要部署的合约字节码
     * @return success 是否成功
     * @return deployedAt 部署地址
     */
    function tryDeployToOfficialAddress(bytes memory bytecode) public returns (bool success, address deployedAt) {
        // 计算当前字节码与salt组合的可能CREATE2地址
        bytes32 salt = bytes32(0);
        
        // 寻找可能会创建官方地址的盐值
        for (uint256 i = 0; i < 1000; i++) {
            salt = keccak256(abi.encodePacked(i, msg.sender));
            address computedAddress = computeCreate2Address(salt, bytecode);
            
            if (computedAddress == OFFICIAL_PERMIT2_ADDRESS) {
                // 找到了匹配的盐值，尝试部署
                try this.deployWithCreate2(bytecode, salt) returns (address deployed) {
                    return (true, deployed);
                } catch {
                    return (false, address(0));
                }
            }
        }
        
        // 没有找到匹配的盐值，直接返回失败
        return (false, address(0));
    }
    
    /**
     * @notice 预先计算使用CREATE2部署的合约地址
     * @param salt 盐值
     * @param bytecode 合约字节码
     * @return 计算的部署地址
     */
    function computeCreate2Address(bytes32 salt, bytes memory bytecode) public view returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(
            bytes1(0xff),
            address(this),
            salt,
            keccak256(bytecode)
        )))));
    }
    
    /**
     * @notice 部署标准Permit2合约
     * @param bytecode 标准Permit2合约字节码
     * @return 部署的合约地址
     * @dev 使用内联汇编是必要的，因为CREATE只能通过汇编代码调用
     */
    function deployStandardPermit2(bytes memory bytecode) public returns (address) {
        address deployed;
        /* solhint-disable no-inline-assembly */
        assembly {
            deployed := create(
                0,          // 不发送ETH
                add(bytecode, 0x20),
                mload(bytecode)
            )
            
            if iszero(extcodesize(deployed)) {
                revert(0, 0)
            }
        }
        /* solhint-enable no-inline-assembly */
        
        emit Permit2Deployed(msg.sender, deployed, "CREATE");
        return deployed;
    }
    
    /**
     * @notice 尝试使用标准方法部署到官方地址
     * @param bytecode 合约字节码
     * @return 是否成功
     */
    function attemptDeployToOfficial(bytes memory bytecode) public returns (bool) {
        // 这个函数演示如何尝试在本地模拟网络直接将合约部署到官方地址
        // 注意：这在真实网络上不会成功，但在本地Hardhat网络上可能适用
        try this.deployAtAddress(OFFICIAL_PERMIT2_ADDRESS, bytecode) {
            return true;
        } catch {
            return false;
        }
    }
    
    /**
     * @dev 在指定地址部署合约
     * @param targetAddress 要部署合约的目标地址
     * @param bytecode 编译后的合约字节码（包括构造函数参数）
     * @notice 内联汇编是必要的，因为需要低级别地操作内存和部署过程
     */
    function deployAtAddress(address targetAddress, bytes memory bytecode) external {
        // 使用汇编代码尝试在目标地址部署
        /* solhint-disable no-inline-assembly */
        assembly {
            // 创建从内存中的合约
            let deployedAddress := create(0, add(bytecode, 0x20), mload(bytecode))
            
            // 失败时revert
            if iszero(deployedAddress) { 
                revert(0, 0)
            }
            
            // 检查部署地址是否匹配目标地址
            if iszero(eq(deployedAddress, targetAddress)) {
                mstore(0, 0x8bae3d9500000000000000000000000000000000000000000000000000000000) // 错误选择器
                mstore(4, deployedAddress) // 实际部署地址
                mstore(36, targetAddress)  // 目标地址
                revert(0, 68)
            }
        }
        /* solhint-enable no-inline-assembly */
    }
}