// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from '@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol';
import {OwnableUpgradeable} from '@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol';

/**
 * @title DataNode
 * @dev Transparent 代理背后的初始实现（仅业务/Ownable；升级由 ProxyAdmin 完成）
 */
contract DataNode is Initializable, OwnableUpgradeable {
  /// @dev 存储间隙，为未来升级预留（与 EmptyLogic 对齐）
  uint256[50] private __gap;

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor() {
    _disableInitializers();
  }

  /**
   * @dev 接收ETH的函数
   */
  // solhint-disable-next-line no-empty-blocks
  receive() external payable {}

  /**
   * @notice 返回当前实现版本
   * @return 版本字符串
   */
  function version() external pure returns (string memory) {
    return 'DataNode v2.0';
  }

  /**
   * @dev 初始化合约，设置所有者
   * @param initialOwner 将成为此节点所有者的地址
   */
  function initialize(address initialOwner) public initializer {
    __Ownable_init();
    _transferOwnership(initialOwner);
  }
}
