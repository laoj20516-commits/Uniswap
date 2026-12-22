// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";

/// @notice Etch canonical Permit2 at the fixed mainnet address for v4-periphery tests.
/// @dev Permit2 (0.8.28) is pre-built in `packages/permit2` and copied into `foundry-out/` by
/// `scripts/forge-build.js`. We load runtime bytecode from that artifact JSON instead of
/// `vm.getDeployedCode`, which only resolves contracts compiled in the current project graph.
abstract contract DeployPermit2Local is Script {
    using stdJson for string;

    address constant PERMIT2_ADDRESS = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    function deployPermit2() public returns (address) {
        string memory path = string.concat(vm.projectRoot(), "/foundry-out/Permit2.sol/Permit2.json");
        string memory json = vm.readFile(path);
        bytes memory code = json.readBytes(".deployedBytecode.object");
        vm.etch(PERMIT2_ADDRESS, code);
        return PERMIT2_ADDRESS;
    }
}
