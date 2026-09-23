// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import {UniversalRouter} from '../../contracts/UniversalRouter.sol';

/// @dev Runs two `execute` calls in one transaction (EIP-1153 transient state persists across reverts).
contract SameTxRouterHarness {
    function executeTwice(
        UniversalRouter router,
        bytes calldata commandsFirst,
        bytes[] calldata inputsFirst,
        bytes calldata commandsSecond,
        bytes[] calldata inputsSecond
    ) external {
        try router.execute(commandsFirst, inputsFirst) {} catch {}
        router.execute(commandsSecond, inputsSecond);
    }
}
