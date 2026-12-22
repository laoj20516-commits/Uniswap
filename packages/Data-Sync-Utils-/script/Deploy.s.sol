// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {EmptyLogic} from "../contracts/logic/EmptyLogic.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";

/**
 * @title Deploy
 * @notice Local-only Foundry mirror of Hardhat `scripts/deploy.ts` DataNode-first init.
 * @dev NON-PRODUCTION. Restricted to chainId 31337. Public / Sepolia / Mainnet must use
 *      Hardhat `yarn init:sepolia` (governance, Timelock, evidence, fee gates).
 *
 * Flow (matches deploy.ts default, PIN unset):
 *   EmptyLogic → Factory(seed) → DataNode approve(v1)+setTemplate → SyncEngineV2 approve(v2)
 * Optional escape hatch: env PIN_SYNCENGINE_TEMPLATE=true pins SyncEngine as template.
 *
 * Admin/upgrader = broadcast signer (`msg.sender`). Optional DEPLOYER_ADDRESS must match
 * that signer when set (guards against key/env mismatch).
 */
contract Deploy is Script {
    uint256 internal constant _LOCAL_CHAIN_ID = 31337;

    function run() public {
        require(
            block.chainid == _LOCAL_CHAIN_ID,
            "Deploy.s.sol is local-only (31337); use Hardhat deploy.ts for Sepolia/Mainnet"
        );

        address expectedDeployer = vm.envOr("DEPLOYER_ADDRESS", address(0));
        bool pinSyncEngine = vm.envOr("PIN_SYNCENGINE_TEMPLATE", false);

        // The signer comes from Foundry's keystore/hardware-wallet CLI options.
        vm.startBroadcast();

        address deployer = msg.sender;
        if (expectedDeployer != address(0)) {
            require(
                deployer == expectedDeployer,
                "DEPLOYER_ADDRESS must match broadcast signer"
            );
        }
        require(deployer != address(0), "Invalid deployer address");

        // address(0) → canonical Permit2 immutable (same as Hardhat deploy.ts).
        EmptyLogic emptyLogic = new EmptyLogic();
        SyncNodeFactory factory = new SyncNodeFactory(
            address(emptyLogic),
            deployer,
            deployer
        );

        DataNode dataNode = new DataNode(address(0));
        factory.approveImplementation(address(dataNode), 1);
        factory.setImplementationTemplate(address(dataNode));

        SyncEngineV2 syncEngineV2 = new SyncEngineV2(address(0));
        require(
            dataNode.permit2() == syncEngineV2.permit2(),
            "Permit2 mismatch between DataNode and SyncEngineV2"
        );
        factory.approveImplementation(address(syncEngineV2), 2);

        if (pinSyncEngine) {
            factory.setImplementationTemplate(address(syncEngineV2));
        }

        vm.stopBroadcast();

        console2.log("NON-PRODUCTION local Deploy.s.sol (DataNode-first)");
        console2.log("EmptyLogic:", address(emptyLogic));
        console2.log("SyncNodeFactory:", address(factory));
        console2.log("DataNode (default template unless pinned):", address(dataNode));
        console2.log("SyncEngineV2 (approved v2):", address(syncEngineV2));
        console2.log("implementationTemplate:", factory.implementationTemplate());
        console2.log("deployer:", deployer);
        console2.log("PIN_SYNCENGINE_TEMPLATE:", pinSyncEngine);
    }
}
