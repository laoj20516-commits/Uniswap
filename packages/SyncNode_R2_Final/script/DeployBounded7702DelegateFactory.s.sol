// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {Bounded7702DelegateFactory} from "../contracts/Bounded7702DelegateFactory.sol";

/**
 * @notice Deploys the CREATE2 factory for Bounded7702Delegate policies. It has no constructor
 *         arguments and no admin: policies (and their delegates) are created on demand by the
 *         backend relayer. Set DELEGATE_FACTORY_ADDRESS to the logged address.
 *
 * Broadcast with `npm run deploy:delegate-factory` (scripts/forgeDeploy.ts).
 */
contract DeployBounded7702DelegateFactory is Script {
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;

    function run() external returns (Bounded7702DelegateFactory factory) {
        require(block.chainid == SEPOLIA_CHAIN_ID, "Sepolia only");
        vm.startBroadcast();
        factory = new Bounded7702DelegateFactory();
        vm.stopBroadcast();
        console2.log("DELEGATE_FACTORY_ADDRESS=", address(factory));
    }
}
