// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title TestToken
 * @dev 用于测试的ERC20代币
 */
contract TestToken is ERC20 {
    /**
     * @dev 构造函数
     * @param name 代币名称
     * @param symbol 代币符号
     */
    constructor(string memory name, string memory symbol) ERC20(name, symbol) {}
    
    /**
     * @dev 铸造代币（仅用于测试）
     * @param to 接收地址
     * @param amount 铸造数量
     */
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
    
    /**
     * @dev 销毁代币（仅用于测试）
     * @param from 销毁地址
     * @param amount 销毁数量
     */
    function burn(address from, uint256 amount) external {
        _burn(from, amount);
    }
} 