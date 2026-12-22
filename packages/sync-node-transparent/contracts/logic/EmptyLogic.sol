// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";

/**
 * @title EmptyLogic
 * @notice Bootstrap implementation and root of the strict upgrade line:
 *   EmptyLogic -> DataNode -> SyncEngineV2 -> SyncEngineV3 -> ...
 * Every later implementation inherits the previous one, so each step only appends storage.
 *
 * Upgrade authority:
 * Safe 2/3 -> TimelockController -> ProxyAdmin -> TransparentUpgradeableProxy
 *
 * This implementation contains no proxy-upgrade authority.
 */
contract EmptyLogic is Initializable, OwnableUpgradeable {
    error OnlyProxyAdmin();

    /**
     * @dev Guard for every upgrade-time reinitializer (initializeV2, initializeV3, ...).
     *
     * A TransparentUpgradeableProxy forwards nothing from its admin except upgradeToAndCall,
     * so `msg.sender == ProxyAdmin` is only reachable inside ProxyAdmin.upgradeAndCall.
     * Without this guard a public reinitializer can be front-run after a non-atomic upgrade
     * (upgradeAndCall with empty data). With it, governance can still finish the migration
     * later by calling upgradeAndCall again with the init data.
     *
     * `onlyOwner` is not an option: during upgradeAndCall the caller is the ProxyAdmin.
     */
    modifier onlyProxyAdmin() {
        if (msg.sender != ERC1967Utils.getAdmin()) {
            revert OnlyProxyAdmin();
        }
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address initialOwner) external initializer {
        if (initialOwner == address(0)) {
            revert OwnableInvalidOwner(address(0));
        }

        __Ownable_init(initialOwner);
    }

    function version() external pure virtual returns (string memory) {
        return "EmptyLogic v3.2-OZ5-Transparent";
    }
}
