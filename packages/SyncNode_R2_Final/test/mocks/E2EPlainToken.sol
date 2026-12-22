// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice 6-decimal ERC-20 **without** EIP-2612 (no permit / nonces / DOMAIN_SEPARATOR), deployed on
///         Sepolia only to exercise the backend's approve(Permit2) fallback path.
contract E2EPlainToken {
    // ERC-20 getter names are fixed by the standard.
    // forge-lint: disable-next-line(screaming-snake-case-const)
    string public constant name = "SyncNode E2E Plain USD";
    // forge-lint: disable-next-line(screaming-snake-case-const)
    string public constant symbol = "snPLAIN";
    // forge-lint: disable-next-line(screaming-snake-case-const)
    uint8 public constant decimals = 6;

    address public immutable MINTER;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error OnlyMinter();
    error InsufficientBalance();
    error InsufficientAllowance();

    constructor(address minter) {
        MINTER = minter;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != MINTER) revert OnlyMinter();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < amount) revert InsufficientAllowance();
            allowance[from][msg.sender] = allowed - amount;
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        uint256 balance = balanceOf[from];
        if (balance < amount) revert InsufficientBalance();
        balanceOf[from] = balance - amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
