// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";

/**
 * @title EmptyLogic
 * @notice 一个最小化的可升级逻辑合约，用于测试和初始化
 * @dev 实现了基本的UUPS升级功能，支持工厂合约的升级授权
 */
// Init / layout stub only; ETH (if any) is recoverable after upgrade to SyncEngineV2.rescueETH.
// aderyn-ignore-next-line(contract-locks-ether)
contract EmptyLogic is 
    Initializable, 
    UUPSUpgradeable, 
    OwnableUpgradeable, 
    ReentrancyGuard, 
    PausableUpgradeable, 
    AccessControlUpgradeable 
{
    // 角色定义
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    
    // 状态变量 - 与 SyncEngineV2 保持一致
    address public ops;          // slot-0
    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    address public immutable permit2 = address(0); // immutable 不占 slot
    uint256 public maxBatchSize; // slot-1
    address public factory;      // slot-2
    
    // 自定义错误
    error InvalidImplementation(address implementation, address caller);
    
    // 自定义事件
    event Initialized(address indexed owner, address indexed factory);
    
    /**
     * @notice 返回当前实现版本
     * @return 版本字符串
     */
    function version() external pure returns (string memory) {
        return "EmptyLogic v1.3-RG-Layout";
    }
    
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }
    
    /**
     * @notice 初始化合约
     * @param owner_ 所有者地址
     * @param factory_ 工厂合约地址
     * @dev 初始化所有继承的合约并设置基本参数。owner_ 同时写入 ops，与 DataNode / SyncEngineV2 一样显式拒绝零地址
     */
    function initialize(address owner_, address factory_) public initializer {
        require(owner_ != address(0), "Owner=0");
        require(factory_ != address(0), "Factory=0");
        
        __Ownable_init(owner_);
        __Pausable_init();
        __AccessControl_init();
        
        // 设置初始状态
        ops = owner_;
        maxBatchSize = 50; // 默认值
        factory = factory_;
        
        // 授予初始角色
        _grantRole(DEFAULT_ADMIN_ROLE, owner_);
        _grantRole(UPGRADER_ROLE, owner_);
        
        // 发出初始化事件
        emit Initialized(owner_, factory_);
    }
    
    /**
     * @notice 授权升级函数
     * @param newImplementation 新实现地址
     * @dev 节点升级只能由创建该节点的工厂执行
     */
    function _authorizeUpgrade(address newImplementation) internal view override {
        if (msg.sender != factory || newImplementation == address(0)) {
            revert InvalidImplementation(newImplementation, msg.sender);
        }
    }
    
    /**
     * @notice 支持接收ETH
     * @dev 空实现是故意的，因为我们只需要能够接收ETH而不需要执行任何逻辑
     */
    /* solhint-disable no-empty-blocks */
    receive() external payable {}
    /* solhint-enable no-empty-blocks */
    
    // 预留存储空间，用于后续升级（与 DataNode / SyncEngineV2 同为 46）
    uint256[46] private __gap;
}