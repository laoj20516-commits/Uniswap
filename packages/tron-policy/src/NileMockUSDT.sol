// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;
/// @notice Testnet only. Owner-only mint, zero-first approve, configurable false/no-return behavior.
contract NileMockUSDT {
    string public constant name = "Policy Test USDT";
    string public constant symbol = "TEST-USDT";
    uint8 public constant decimals = 6;
    address public immutable minter = msg.sender;
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;
    uint256 public mode;
    function mint(address to,uint256 amount) external {require(msg.sender==minter,"minter");balanceOf[to]+=amount;}
    function setMode(uint256 value) external {require(msg.sender==minter,"minter");mode=value;}
    function approve(address to,uint256 amount) external returns(bool) {
        require(amount==0 || allowance[msg.sender][to]==0,"zero first");allowance[msg.sender][to]=amount;return true;
    }
    function transferFrom(address from,address to,uint256 amount) external returns(bool) {
        if(mode==1)return false;
        require(balanceOf[from]>=amount && allowance[from][msg.sender]>=amount,"funds/allowance");
        balanceOf[from]-=amount;balanceOf[to]+=amount;allowance[from][msg.sender]-=amount;
        if(mode==2)assembly{return(0,0)}
        return true;
    }
}
