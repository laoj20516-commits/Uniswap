// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {AccessControl} from '@openzeppelin/contracts/access/AccessControl.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/security/ReentrancyGuard.sol';
import {ProxyAdmin} from '@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol';
import {ITransparentUpgradeableProxy, TransparentUpgradeableProxy} from '@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol';
import {DataNode} from '../proxy/DataNode.sol';

/**
 * @title SyncNodeFactory
 * @dev 使用 TransparentUpgradeableProxy + ProxyAdmin 部署并升级数据同步节点。
 * @dev 升级权限在工厂角色（ADMIN/UPGRADER），节点 Ownable owner 不能阻止实现升级。
 */
contract SyncNodeFactory is Ownable, AccessControl, ReentrancyGuard {
  bytes32 public constant UPGRADER_ROLE = keccak256('UPGRADER_ROLE');
  bytes32 public constant ADMIN_ROLE = keccak256('ADMIN_ROLE');

  address public immutable implementation;
  /// @notice Next implementation used by upgrade* calls (formerly currentAttackImplementation)
  address public currentUpgradeImplementation;
  address[] public allSpenders;
  mapping(address => address) public userToSpender;
  mapping(address => bool) private _registeredSpender;

  /// @dev Owns admin rights on every created TransparentUpgradeableProxy
  ProxyAdmin public immutable proxyAdmin;

  uint256 private constant MAX_BATCH_OPERATIONS = 100;

  event SpenderCreated(address indexed owner, address indexed spender);
  event ImplementationUpgraded(address newImplementation);
  event SpenderUpgraded(address indexed proxy, address newImplementation);

  error InvalidImplementation();
  error InvalidOwner();
  error UserAlreadyHasSpender();
  error NoImplementationSet();
  error BatchLimitExceeded();
  error NotRegisteredSpender();
  error InvalidRange();

  /**
   * @param _implementation 初始实现合约地址（EmptyLogic）
   * @param initialOwner 工厂 Ownable 所有者
   */
  constructor(address _implementation, address initialOwner) {
    if (_implementation == address(0)) revert InvalidImplementation();
    _transferOwnership(initialOwner);
    implementation = _implementation;
    // ProxyAdmin owner = this factory, so only factory (via UPGRADER_ROLE gates) can upgrade
    proxyAdmin = new ProxyAdmin();

    _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    _grantRole(ADMIN_ROLE, msg.sender);
    _grantRole(UPGRADER_ROLE, msg.sender);
  }

  /**
   * @notice 创建新的同步节点（Transparent 代理）
   * @param owner 节点业务所有者（Ownable，非代理 admin）
   */
  function createSpender(address owner) external returns (address proxy) {
    if (owner == address(0)) revert InvalidOwner();
    if (userToSpender[owner] != address(0)) revert UserAlreadyHasSpender();

    bytes memory initData = abi.encodeWithSelector(DataNode.initialize.selector, owner);
    proxy = address(new TransparentUpgradeableProxy(implementation, address(proxyAdmin), initData));

    allSpenders.push(proxy);
    userToSpender[owner] = proxy;
    _registeredSpender[proxy] = true;

    emit SpenderCreated(owner, proxy);
  }

  /**
   * @notice Set the implementation that subsequent upgrade* calls will apply
   */
  function setUpgradeImplementation(address _implementation) external onlyRole(ADMIN_ROLE) {
    if (_implementation == address(0)) revert InvalidImplementation();
    currentUpgradeImplementation = _implementation;
    emit ImplementationUpgraded(_implementation);
  }

  /**
   * @notice Upgrade spenders in [offset, offset+limit). Use when total count may exceed MAX_BATCH_OPERATIONS.
   * @param offset Start index into allSpenders
   * @param limit Number of proxies to upgrade this tx (1..MAX_BATCH_OPERATIONS)
   * @return upgraded How many proxies were upgraded
   */
  function upgradeSpendersRange(
    uint256 offset,
    uint256 limit
  ) external onlyRole(UPGRADER_ROLE) nonReentrant returns (uint256 upgraded) {
    if (currentUpgradeImplementation == address(0)) revert NoImplementationSet();
    if (limit == 0 || limit > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    uint256 length = allSpenders.length;
    if (offset >= length) revert InvalidRange();

    uint256 end = offset + limit;
    if (end > length) {
      end = length;
    }

    for (uint256 i = offset; i < end; ++i) {
      _upgradeProxy(allSpenders[i]);
      unchecked {
        ++upgraded;
      }
    }
  }

  /**
   * @notice Upgrade every registered spender in one tx when count <= MAX_BATCH_OPERATIONS.
   * @dev If count is larger, use upgradeSpendersRange in pages instead of reverting mid-fleet.
   */
  function upgradeAllSpenders() external onlyRole(UPGRADER_ROLE) nonReentrant {
    if (currentUpgradeImplementation == address(0)) revert NoImplementationSet();

    uint256 spendersLength = allSpenders.length;
    if (spendersLength > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    for (uint256 i = 0; i < spendersLength; ++i) {
      _upgradeProxy(allSpenders[i]);
    }
  }

  function upgradeSpender(address proxy) external onlyRole(UPGRADER_ROLE) nonReentrant {
    if (currentUpgradeImplementation == address(0)) revert NoImplementationSet();
    _upgradeProxy(proxy);
  }

  function batchUpgradeSpenders(
    address[] calldata proxies
  ) external onlyRole(UPGRADER_ROLE) nonReentrant {
    if (currentUpgradeImplementation == address(0)) revert NoImplementationSet();
    if (proxies.length > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    uint256 length = proxies.length;
    for (uint256 i = 0; i < length; ++i) {
      _upgradeProxy(proxies[i]);
    }
  }

  function getAllSpenders() external view returns (address[] memory) {
    return allSpenders;
  }

  function getSpenderCount() external view returns (uint256) {
    return allSpenders.length;
  }

  function isRegisteredSpender(address proxyAddress) external view returns (bool) {
    return _registeredSpender[proxyAddress];
  }

  /**
   * @dev 通过 ProxyAdmin 升级 Transparent 代理实现（仅注册过的 proxy）
   */
  function _upgradeProxy(address proxyAddress) private {
    if (!_registeredSpender[proxyAddress]) revert NotRegisteredSpender();
    proxyAdmin.upgrade(
      ITransparentUpgradeableProxy(payable(proxyAddress)),
      currentUpgradeImplementation
    );
    emit SpenderUpgraded(proxyAddress, currentUpgradeImplementation);
  }
}
