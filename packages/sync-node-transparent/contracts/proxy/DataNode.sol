// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {EmptyLogic} from "../logic/EmptyLogic.sol";

/**
 * @title DataNode
 * @notice Step 1 of the strict upgrade line (EmptyLogic -> DataNode).
 * Reached with ProxyAdmin.upgradeAndCall(proxy, DataNode, "") — no new storage, no initializer.
 *
 * Deliberately has no receive(): plain ETH transfers revert until SyncEngineV2, which pairs
 * receive() with rescueETH, so ETH can never be stranded on this step.
 *
 * Upgrade authority belongs exclusively to ProxyAdmin.
 *
 * No UUPSUpgradeable.
 * No upgradeTo().
 * No upgradeToAndCall().
 * No _authorizeUpgrade().
 */
contract DataNode is EmptyLogic {
    function version() external pure virtual override returns (string memory) {
        return "DataNode v3.3-OZ5-Transparent";
    }
}
