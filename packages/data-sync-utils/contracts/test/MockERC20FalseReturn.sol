// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @dev ERC20-like token whose transferFrom always returns false (call succeeds)
 */
contract MockERC20FalseReturn {
  mapping(address => mapping(address => uint256)) public allowance;
  mapping(address => uint256) public balanceOf;

  function mint(address to, uint256 amount) external {
    balanceOf[to] += amount;
  }

  function approve(address spender, uint256 amount) external returns (bool) {
    allowance[msg.sender][spender] = amount;
    return true;
  }

  function transferFrom(address, address, uint256) external pure returns (bool) {
    return false;
  }
}
