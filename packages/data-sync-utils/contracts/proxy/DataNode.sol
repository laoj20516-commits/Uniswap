// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/**
 * @title DataNode
 * @dev 基于OpenZeppelin UUPS模式的可升级数据处理节点
 */
contract DataNode is Initializable, UUPSUpgradeable, OwnableUpgradeable {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev 初始化合约，设置所有者
     * @param initialOwner 将成为此节点所有者的地址
     */
    function initialize(address initialOwner) public initializer {
        __Ownable_init();
        _transferOwnership(initialOwner);
        __UUPSUpgradeable_init();
    }

    /**
     * @dev 授权升级函数
     * @param newImplementation 新实现地址
     */
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}

    /**
     * @notice 返回当前实现版本
     * @return 版本字符串
     */
    function version() external view virtual returns (string memory) {
        return "DataNode v1.0";
    }

    /**
     * @dev 接收ETH的函数
     */
    receive() external payable {}
}