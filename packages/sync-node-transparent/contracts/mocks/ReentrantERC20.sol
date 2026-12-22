// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title ReentrantERC20
 * @notice TEST ONLY. On transferFrom, calls back into `callbackTarget` with `callbackData` once and
 * records the revert data instead of bubbling it, so tests can assert which guard fired.
 */
contract ReentrantERC20 is ERC20 {
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackAttempted;
    bool public callbackSucceeded;
    bytes public callbackRevertData;

    constructor() ERC20("Reentrant", "REENT") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target, bytes calldata data) external {
        callbackTarget = target;
        callbackData = data;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        address target = callbackTarget;
        if (target != address(0)) {
            callbackTarget = address(0);
            callbackAttempted = true;
            (bool ok, bytes memory ret) = target.call(callbackData);
            callbackSucceeded = ok;
            callbackRevertData = ret;
        }

        return super.transferFrom(from, to, value);
    }
}
