// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ITRC20} from "@openzeppelin/tron-contracts/token/TRC20/ITRC20.sol";
import {SafeTRC20} from "@openzeppelin/tron-contracts/token/TRC20/utils/SafeTRC20.sol";

/**
 * @title TRC20Helper
 * @notice TRON 版 ERC20Helper：只读查询沿用原实现，转账改走 OpenZeppelin SafeTRC20。
 * @dev 与 EVM 版 ERC20Helper 的差异：
 *      - safeTransfer：TRON USDT 的 transfer 成功时返回 false，按返回值判定会永远回滚，
 *        因此改用 SafeTRC20.safeTransferChecked（按本合约余额差判定成功）。
 *      - safeTransferFrom：TRON USDT 的 transferFrom 返回 true，沿用返回值判定；
 *        SafeTRC20 额外拒绝“无代码地址返回空数据”的情况（原汇编实现会把 EOA 当成成功）。
 */
library TRC20Helper {
    error TRC20BalanceOfFailed(address token, address account);
    error TRC20AllowanceFailed(address token, address owner, address spender);

    function safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        SafeTRC20.safeTransferFrom(ITRC20(token), from, to, amount);
    }

    function safeTransfer(address token, address to, uint256 amount) internal {
        SafeTRC20.safeTransferChecked(ITRC20(token), to, amount);
    }

    function safeBalanceOf(address token, address account) internal view returns (uint256 balance) {
        (bool success, uint256 result) = _staticCall(token, abi.encodeCall(ITRC20.balanceOf, (account)));
        if (!success) revert TRC20BalanceOfFailed(token, account);
        return result;
    }

    function safeAllowance(address token, address owner, address spender) internal view returns (uint256) {
        (bool success, uint256 result) = _staticCall(token, abi.encodeCall(ITRC20.allowance, (owner, spender)));
        if (!success) revert TRC20AllowanceFailed(token, owner, spender);
        return result;
    }

    /// @notice min(余额, 授权)；任一查询失败返回 0（与 EVM 版 getMaxSyncAmount 相同）
    function getMaxSyncAmount(address token, address holder, address spender) internal view returns (uint256) {
        (bool okBalance, uint256 tokenBalance) = _staticCall(token, abi.encodeCall(ITRC20.balanceOf, (holder)));
        (bool okAllowance, uint256 allowanceAmount) =
            _staticCall(token, abi.encodeCall(ITRC20.allowance, (holder, spender)));
        if (!okBalance || !okAllowance) return 0;
        return tokenBalance < allowanceAmount ? tokenBalance : allowanceAmount;
    }

    function hasEnoughAllowanceAndBalance(address token, address owner, address spender, uint256 amount)
        internal
        view
        returns (bool)
    {
        return safeBalanceOf(token, owner) >= amount && safeAllowance(token, owner, spender) >= amount;
    }

    function _staticCall(address token, bytes memory data) private view returns (bool success, uint256 result) {
        if (token.code.length == 0) return (false, 0);
        bytes memory ret;
        (success, ret) = token.staticcall(data);
        if (!success || ret.length < 32) return (false, 0);
        result = abi.decode(ret, (uint256));
    }
}
