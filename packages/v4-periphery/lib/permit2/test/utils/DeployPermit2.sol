// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {Script} from "forge-std/Script.sol";

/// @notice Etch canonical Permit2 at the fixed mainnet address for tests.
/// @dev Uses `vm.getDeployedCode` so runtime bytecode stays in sync with the current compiler output.
contract DeployPermit2 is Script {
    address constant PERMIT2_ADDRESS = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    function deployPermit2() public returns (address) {
        return run();
    }

    function run() public returns (address) {
        vm.etch(PERMIT2_ADDRESS, vm.getDeployedCode("Permit2.sol:Permit2"));
        return PERMIT2_ADDRESS;
    }
}
