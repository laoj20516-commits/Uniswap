// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/**
 * @title DataNode
 * @notice Initial implementation behind a user TransparentUpgradeableProxy (not the proxy itself).
 *
 * @dev Storage must match EmptyLogic: OwnableUpgradeable + __gap[50].
 * receive() does not occupy storage.
 */
contract DataNode is Initializable, OwnableUpgradeable {
  uint256[50] private __gap;

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor() {
    _disableInitializers();
  }

  // solhint-disable-next-line no-empty-blocks
  receive() external payable {}

  function version() external pure returns (string memory) {
    return "DataNode v2.1";
  }

  function initialize(address initialOwner) public initializer {
    require(initialOwner != address(0), "INVALID_OWNER");
    __Ownable_init();
    _transferOwnership(initialOwner);
  }
}
