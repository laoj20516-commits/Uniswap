// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/**
 * @notice Test-only ERC-20 whose `approve` returns `false` without changing the allowance and
 *         without reverting. Never allowlisted outside tests (design §5.3 / T3).
 */
contract FalseApproveToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function approve(address, uint256) external pure returns (bool) {
        return false;
    }

    /// Test setup only: an allowance that existed before the batch (T3b).
    function setAllowance(address owner, address spender, uint256 amount) external {
        allowance[owner][spender] = amount;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount && balanceOf[from] >= amount, "FALSE_APPROVE_TOKEN: insufficient");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
