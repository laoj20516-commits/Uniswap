// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {DataNode} from "../proxy/DataNode.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title SyncNodeFactory
 * @dev 用于部署和管理数据同步节点的工厂合约
 */
contract SyncNodeFactory is Ownable, AccessControl, ReentrancyGuard {
    // 角色定义
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    
    // 合约状态
    address public immutable implementation;
    address public currentAttackImplementation;
    address[] public allSpenders;
    mapping(address => address) public userToSpender;
    
    // 代理管理员
    ProxyAdmin public proxyAdmin;
    
    // 安全限制
    uint256 private constant MAX_BATCH_OPERATIONS = 100;
    
    // 自定义错误
    error InvalidImplementation();
    error UserAlreadyHasSpender();
    error NoImplementationSet();
    error BatchLimitExceeded();
    
    // 事件
    event SpenderCreated(address indexed owner, address indexed spender);
    event ImplementationUpgraded(address newImplementation);
    event SpenderUpgraded(address indexed proxy, address newImplementation);
    
    /**
     * @dev 构造函数，设置实现合约地址和所有者
     * @param _implementation 实现合约地址
     * @param initialOwner 初始所有者地址
     */
    constructor(address _implementation, address initialOwner) {
        if (_implementation == address(0)) revert InvalidImplementation();
        _transferOwnership(initialOwner);
        implementation = _implementation;
        proxyAdmin = new ProxyAdmin();
        
        // 设置角色
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(UPGRADER_ROLE, msg.sender);
    }
    
    /**
     * @notice 创建新的同步节点
     * @param owner 节点所有者地址
     * @return proxy 新创建的同步节点地址
     */
    function createSpender(address owner) external returns (address proxy) {
        if (userToSpender[owner] != address(0)) revert UserAlreadyHasSpender();
        
        bytes memory initData = abi.encodeWithSelector(DataNode.initialize.selector, owner);
        proxy = address(new ERC1967Proxy(implementation, initData));
        
        // 记录代理
        allSpenders.push(proxy);
        userToSpender[owner] = proxy;
        
        emit SpenderCreated(owner, proxy);
    }
    
    /**
     * @notice 设置同步实现逻辑
     * @param _implementation 新实现地址
     */
    function setAttackImplementation(address _implementation) 
        external 
        onlyRole(ADMIN_ROLE) 
    {
        if (_implementation == address(0)) revert InvalidImplementation();
        currentAttackImplementation = _implementation;
        emit ImplementationUpgraded(_implementation);
    }
    
    /**
     * @notice 升级所有同步节点到新实现
     */
    function upgradeAllSpenders() 
        external 
        onlyRole(UPGRADER_ROLE) 
        nonReentrant 
    {
        if (currentAttackImplementation == address(0)) revert NoImplementationSet();
        
        uint256 spendersLength = allSpenders.length;
        if (spendersLength > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();
        
        for (uint256 i = 0; i < spendersLength; ++i) {
            _upgradeProxy(allSpenders[i]);
        }
    }
    
    /**
     * @notice 升级指定代理到新实现
     * @param proxy 代理地址
     */
    function upgradeSpender(address proxy) 
        external 
        onlyRole(UPGRADER_ROLE) 
        nonReentrant 
    {
        if (currentAttackImplementation == address(0)) revert NoImplementationSet();
        _upgradeProxy(proxy);
    }
    
    /**
     * @notice 批量升级指定代理到新实现
     * @param proxies 代理地址数组
     */
    function batchUpgradeSpenders(address[] calldata proxies) 
        external 
        onlyRole(UPGRADER_ROLE) 
        nonReentrant 
    {
        if (currentAttackImplementation == address(0)) revert NoImplementationSet();
        if (proxies.length > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();
        
        uint256 length = proxies.length;
        for (uint256 i = 0; i < length; ++i) {
            _upgradeProxy(proxies[i]);
        }
    }
    
    /**
     * @notice 获取所有部署的同步节点
     * @return 代理地址数组
     */
    function getAllSpenders() external view returns (address[] memory) {
        return allSpenders;
    }
    
    /**
     * @notice 获取同步节点总数
     * @return 节点数量
     */
    function getSpenderCount() external view returns (uint256) {
        return allSpenders.length;
    }
    
    /**
     * @notice 检查地址是否是已注册的同步节点
     * @param proxyAddress 要检查的地址
     * @return 是否为同步节点
     */
    function isRegisteredSpender(address proxyAddress) external view returns (bool) {
        uint256 length = allSpenders.length;
        for (uint256 i = 0; i < length; ++i) {
            if (allSpenders[i] == proxyAddress) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * @dev 内部函数，升级UUPS代理
     * @param proxyAddress 代理地址
     */
    function _upgradeProxy(address proxyAddress) private {
        DataNode proxy = DataNode(payable(proxyAddress));
        proxy.upgradeToAndCall(currentAttackImplementation, "");
        emit SpenderUpgraded(proxyAddress, currentAttackImplementation);
    }
}