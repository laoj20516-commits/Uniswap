// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from '@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol';
import {OwnableUpgradeable} from '@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol';

/**
 * @title EmptyLogic
 * @dev 初始资产处理模块实现（Transparent 模式：无 UUPS 升级入口）
 */
contract EmptyLogic is Initializable, OwnableUpgradeable {
  /// @dev 存储间隙，为未来升级预留
  uint256[50] private __gap;

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor() {
    _disableInitializers();
  }

  /**
   * @notice 返回当前实现版本
   * @return 版本字符串
   */
  function version() external pure returns (string memory) {
    return 'EmptyLogic v2.0';
  }

  /**
   * @dev 初始化合约，设置所有者
   * @param initialOwner 初始所有者地址
   */
  function initialize(address initialOwner) public initializer {
    __Ownable_init();
    _transferOwnership(initialOwner);
  }
}
