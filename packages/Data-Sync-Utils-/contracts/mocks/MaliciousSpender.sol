// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {DataNode} from "../proxy/DataNode.sol";
import {SyncNodeFactory} from "../factory/SyncNodeFactory.sol";

/**
 * @title MaliciousSpender
 * @notice 模拟恶意合约实现，用于测试系统对重入攻击的防护
 * @dev 尝试在升级时进行重入攻击
 */
contract MaliciousSpender is DataNode {
    // 记录重入尝试事件
    event ReentrancyAttempted(address caller, string action);
    
    // 重入攻击计数器
    uint256 private _reentrancyCounter;
    
    /**
     * @notice 构造函数
     */
    constructor() DataNode(address(0)) {
        _reentrancyCounter = 0;
    }
    
    /**
     * @notice 恶意升级函数，但必须遵守view限制
     * @dev 保持与父合约一致的view状态可变性
     */
    function _authorizeUpgrade(address /* newImplementation */) internal view override {
        super._authorizeUpgrade(address(0));
        // 在view函数中，我们不能修改状态或发送事件
        // 只能检查状态或返回值
        // 真正的恶意逻辑必须在其他非view函数中实现
    }
    
    /**
     * @notice 独立的重入尝试函数，不使用view修饰符
     */
    function attemptReentrancy(address /* newImplementation */) external {
        // 增加计数器，防止循环调用
        _reentrancyCounter++;
        emit ReentrancyAttempted(msg.sender, "upgrade");
        
        // 尝试重入攻击 - 创建新的代理
        if (factory != address(0)) {
            try SyncNodeFactory(factory).createSpender(address(this)) {
                // 成功重入
            } catch {
                // 重入失败，预期结果
            }
            
            // 尝试调用其他敏感函数
            try SyncNodeFactory(factory).upgradeSpender(address(this)) {
                // 成功重入
            } catch {
                // 重入失败，预期结果
            }
        }
    }
    
    /**
     * @notice 恶意初始化函数
     * @dev 尝试在初始化期间进行一些恶意操作
     * @custom:oz-upgrades-validate-as-initializer
     */
    function initialize(address _owner, address _factory) public override reinitializer(2) {
        super.initialize(_owner, _factory);
        
        emit ReentrancyAttempted(msg.sender, "initialize");
        
        // 尝试在初始化时进行恶意操作
        if (factory != address(0)) {
            try SyncNodeFactory(factory).syncOps(address(0), address(this)) {
                // 尝试篡改映射
            } catch {
                // 预期会失败
            }
        }
    }
    
    /**
     * @notice 恶意版本标识
     * @dev 提供一个特殊标识，表明这是恶意实现
     */
    function version() public pure override returns (string memory) {
        return "MaliciousSpender v1.0";
    }
}