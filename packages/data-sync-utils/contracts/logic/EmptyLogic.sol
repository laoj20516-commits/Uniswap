// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/**
 * @title EmptyLogic
 * @notice Minimal initial implementation for a user TransparentUpgradeableProxy.
 *
 * @dev Storage layout (must stay aligned with DataNode and SyncEngineV2 consumption of this gap):
 * Initializable + OwnableUpgradeable, then uint256[50] __gap reserved for SyncEngine state.
 *
 * No UUPS entry points — upgrades go through Factory → ProxyAdmin.
 */
contract EmptyLogic is Initializable, OwnableUpgradeable {
  /// @dev Reserved for SyncEngineV2: ops + reentrancy + pause + remaining gap (50 slots total).
  uint256[50] private __gap;

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor() {
    _disableInitializers();
  }

  function version() external pure returns (string memory) {
    return "EmptyLogic v2.1";
  }

  function initialize(address initialOwner) public initializer {
    require(initialOwner != address(0), "INVALID_OWNER");
    __Ownable_init();
    _transferOwnership(initialOwner);
  }
}
