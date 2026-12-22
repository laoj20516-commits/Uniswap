// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy, TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {DataNode} from "../proxy/DataNode.sol";

/**
 * @title SyncNodeFactory
 * @notice Deploys and upgrades per-user TransparentUpgradeableProxy nodes.
 *
 * @dev Upgrade path:
 * Governance (ADMIN/UPGRADER) → Factory → ProxyAdmin → TransparentUpgradeableProxy
 *
 * Node Ownable owner controls business functions after upgrade; it cannot change implementation.
 */
contract SyncNodeFactory is Ownable, AccessControl, ReentrancyGuard {
  bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
  bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

  address public immutable implementation;
  /// @notice Next implementation applied by upgrade* calls
  address public currentUpgradeImplementation;
  /// @notice Optional migration calldata for ProxyAdmin.upgradeAndCall (e.g. initializeV2())
  bytes public currentUpgradeCallData;

  address[] public allSpenders;
  mapping(address => address) public userToSpender;
  mapping(address => bool) private _registeredSpender;

  ProxyAdmin public immutable proxyAdmin;

  uint256 private constant MAX_BATCH_OPERATIONS = 100;

  event SpenderCreated(address indexed owner, address indexed spender);
  event ImplementationUpgraded(address indexed newImplementation);
  event UpgradePlanUpdated(
    address indexed implementation,
    bytes32 indexed callDataHash,
    bool hasCallData
  );
  event SpenderUpgraded(
    address indexed proxy,
    address indexed newImplementation,
    bool migrationExecuted
  );

  error InvalidImplementation();
  error InvalidOwner();
  error UserAlreadyHasSpender();
  error NoImplementationSet();
  error BatchLimitExceeded();
  error NotRegisteredSpender();
  error InvalidRange();
  error UnauthorizedCreator();

  /**
   * @param _implementation Initial node implementation (EmptyLogic / DataNode)
   * @param initialOwner Governance address receiving Ownable + AccessControl roles
   */
  constructor(address _implementation, address initialOwner) {
    if (_implementation == address(0) || _implementation.code.length == 0) {
      revert InvalidImplementation();
    }
    if (initialOwner == address(0)) {
      revert InvalidOwner();
    }

    implementation = _implementation;
    // OZ 4.x: ProxyAdmin owner = msg.sender = this factory
    proxyAdmin = new ProxyAdmin();

    _transferOwnership(initialOwner);
    _grantRole(DEFAULT_ADMIN_ROLE, initialOwner);
    _grantRole(ADMIN_ROLE, initialOwner);
    _grantRole(UPGRADER_ROLE, initialOwner);
  }

  /**
   * @notice Create the caller own node, or ADMIN_ROLE may provision for a user.
   * @dev Prevents arbitrary third parties from griefing userToSpender mappings.
   */
  function createSpender(address owner) external nonReentrant returns (address proxy) {
    if (owner == address(0)) revert InvalidOwner();
    if (msg.sender != owner && !hasRole(ADMIN_ROLE, msg.sender)) {
      revert UnauthorizedCreator();
    }
    if (userToSpender[owner] != address(0)) revert UserAlreadyHasSpender();

    bytes memory initData = abi.encodeWithSelector(DataNode.initialize.selector, owner);
    proxy = address(new TransparentUpgradeableProxy(implementation, address(proxyAdmin), initData));

    allSpenders.push(proxy);
    userToSpender[owner] = proxy;
    _registeredSpender[proxy] = true;

    emit SpenderCreated(owner, proxy);
  }

  /**
   * @notice Set next implementation without migration calldata.
   */
  function setUpgradeImplementation(address newImplementation) external onlyRole(ADMIN_ROLE) {
    _setUpgradePlan(newImplementation, bytes(""));
  }

  /**
   * @notice Set implementation + migration calldata executed via upgradeAndCall.
   * @dev For SyncEngineV2: migrationData = abi.encodeCall(SyncEngineV2.initializeV2, ())
   */
  function setUpgradeImplementationAndCall(
    address newImplementation,
    bytes calldata migrationCallData
  ) external onlyRole(ADMIN_ROLE) {
    _setUpgradePlan(newImplementation, migrationCallData);
  }

  function clearUpgradeCallData() external onlyRole(ADMIN_ROLE) {
    delete currentUpgradeCallData;
    emit UpgradePlanUpdated(currentUpgradeImplementation, bytes32(0), false);
  }

  function upgradeSpendersRange(
    uint256 offset,
    uint256 limit
  ) external onlyRole(UPGRADER_ROLE) nonReentrant returns (uint256 upgraded) {
    _requireUpgradePlan();
    if (limit == 0 || limit > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    uint256 length = allSpenders.length;
    if (offset >= length) revert InvalidRange();

    uint256 end = offset + limit;
    if (end > length) {
      end = length;
    }

    for (uint256 i = offset; i < end; ) {
      _upgradeProxy(allSpenders[i]);
      unchecked {
        ++i;
        ++upgraded;
      }
    }
  }

  function upgradeAllSpenders() external onlyRole(UPGRADER_ROLE) nonReentrant {
    _requireUpgradePlan();

    uint256 spendersLength = allSpenders.length;
    if (spendersLength > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    for (uint256 i = 0; i < spendersLength; ) {
      _upgradeProxy(allSpenders[i]);
      unchecked {
        ++i;
      }
    }
  }

  function upgradeSpender(address proxy) external onlyRole(UPGRADER_ROLE) nonReentrant {
    _requireUpgradePlan();
    _upgradeProxy(proxy);
  }

  function batchUpgradeSpenders(
    address[] calldata proxies
  ) external onlyRole(UPGRADER_ROLE) nonReentrant {
    _requireUpgradePlan();
    if (proxies.length > MAX_BATCH_OPERATIONS) revert BatchLimitExceeded();

    uint256 length = proxies.length;
    for (uint256 i = 0; i < length; ) {
      _upgradeProxy(proxies[i]);
      unchecked {
        ++i;
      }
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

  function _setUpgradePlan(address newImplementation, bytes memory migrationCallData) private {
    if (newImplementation == address(0) || newImplementation.code.length == 0) {
      revert InvalidImplementation();
    }

    currentUpgradeImplementation = newImplementation;
    currentUpgradeCallData = migrationCallData;

    emit ImplementationUpgraded(newImplementation);
    emit UpgradePlanUpdated(
      newImplementation,
      keccak256(migrationCallData),
      migrationCallData.length != 0
    );
  }

  function _upgradeProxy(address proxyAddress) private {
    if (!_registeredSpender[proxyAddress]) revert NotRegisteredSpender();

    address target = currentUpgradeImplementation;
    bytes memory migration = currentUpgradeCallData;

    if (migration.length == 0) {
      proxyAdmin.upgrade(ITransparentUpgradeableProxy(payable(proxyAddress)), target);
      emit SpenderUpgraded(proxyAddress, target, false);
      return;
    }

    proxyAdmin.upgradeAndCall(
      ITransparentUpgradeableProxy(payable(proxyAddress)),
      target,
      migration
    );
    emit SpenderUpgraded(proxyAddress, target, true);
  }

  function _requireUpgradePlan() private view {
    address target = currentUpgradeImplementation;
    if (target == address(0) || target.code.length == 0) {
      revert NoImplementationSet();
    }
  }
}
