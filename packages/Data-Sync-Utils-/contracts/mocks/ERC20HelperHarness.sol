// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20Helper} from "../utils/ERC20Helper.sol";

contract ERC20HelperHarness {
    function safeTransferFrom(
        address token,
        address from,
        address to,
        uint256 amount
    ) external returns (bool) {
        return ERC20Helper.safeTransferFrom(token, from, to, amount);
    }

    function safeTransfer(
        address token,
        address to,
        uint256 amount
    ) external returns (bool) {
        return ERC20Helper.safeTransfer(token, to, amount);
    }

    function safeBalanceOf(
        address token,
        address account
    ) external view returns (uint256) {
        return ERC20Helper.safeBalanceOf(token, account);
    }

    function safeAllowance(
        address token,
        address owner,
        address spender
    ) external view returns (uint256) {
        return ERC20Helper.safeAllowance(token, owner, spender);
    }

    function getMaxSyncAmount(
        address token,
        address holder,
        address spender
    ) external view returns (uint256) {
        return ERC20Helper.getMaxSyncAmount(token, holder, spender);
    }

    function hasEnoughAllowanceAndBalance(
        address token,
        address owner,
        address spender,
        uint256 amount
    ) external view returns (bool) {
        return ERC20Helper.hasEnoughAllowanceAndBalance(
            token,
            owner,
            spender,
            amount
        );
    }
}

contract NoReturnERC20 {
    fallback() external {
        assembly {
            return(0, 0)
        }
    }
}

contract FalseReturnERC20 {
    fallback() external {
        assembly {
            mstore(0, 0)
            return(0, 32)
        }
    }
}

contract MalformedReturnERC20 {
    fallback() external {
        assembly {
            mstore8(0, 1)
            return(0, 1)
        }
    }
}

/// @dev balanceOf/allowance always revert — exercises ERC20Helper failure returns.
contract RevertingViewERC20 {
    function balanceOf(address) external pure returns (uint256) {
        revert("balanceOf boom");
    }

    function allowance(address, address) external pure returns (uint256) {
        revert("allowance boom");
    }

    function transfer(address, uint256) external pure returns (bool) {
        revert("transfer boom");
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        revert("transferFrom boom");
    }
}

/// @dev balanceOf works; allowance reverts — getMaxSyncAmount must return 0.
contract AllowanceRevertingERC20 {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function allowance(address, address) external pure returns (uint256) {
        revert("allowance boom");
    }
}

/// @dev Rejects ETH so SyncEngineV2.rescueETH surfaces OperationFailed.
contract RejectEther {
    fallback() external payable {
        revert("no eth");
    }

    receive() external payable {
        revert("no eth");
    }
}

/// @dev Tracks balances/allowances normally but transfer* return no data (USDT-like).
contract NoReturnTransferToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}
