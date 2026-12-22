// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title MockRouter
 * @notice Test double for allowlisted Uniswap-style router calls from SyncEngineV2.swapWithPermit2.
 * @dev Pulls tokenIn from msg.sender (Proxy), mints/transfers tokenOut to recipient 1:1.
 */
contract MockRouter {
  error TransferInFailed();
  error TransferOutFailed();

  function swapExact(
    address tokenIn,
    address tokenOut,
    uint256 amountIn,
    address recipient
  ) external returns (uint256 amountOut) {
    bool okIn = IERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);
    if (!okIn) revert TransferInFailed();

    // Prefer mint when available (MockERC20); otherwise transfer from this contract balance.
    // solhint-disable-next-line avoid-low-level-calls
    (bool minted, ) = tokenOut.call(
      abi.encodeWithSignature("mint(address,uint256)", recipient, amountIn)
    );
    if (!minted) {
      bool okOut = IERC20(tokenOut).transfer(recipient, amountIn);
      if (!okOut) revert TransferOutFailed();
    }
    return amountIn;
  }
}
