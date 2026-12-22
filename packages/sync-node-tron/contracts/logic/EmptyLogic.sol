// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Initializable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/tron-contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/AccessControlUpgradeable.sol";

/**
 * @title EmptyLogic (TRON)
 * @notice 最小化的可升级逻辑合约，用于测试和初始化；移植自 Data-Sync-Utils-，布局与 DataNode / SyncEngineV2 一致
 */
contract EmptyLogic is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuard,
    PausableUpgradeable,
    AccessControlUpgradeable
{
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    address public ops;
    address public immutable permit2 = address(0);
    uint256 public maxBatchSize;
    address public factory;

    error InvalidImplementation(address implementation, address caller);

    event Initialized(address indexed owner, address indexed factory);

    function version() external pure returns (string memory) {
        return "EmptyLogic v1.3-RG-Layout-TRON";
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address owner_, address factory_) public initializer {
        require(owner_ != address(0), "Owner=0");
        require(factory_ != address(0), "Factory=0");

        __Ownable_init(owner_);
        __Pausable_init();
        __AccessControl_init();

        ops = owner_;
        maxBatchSize = 50;
        factory = factory_;

        _grantRole(DEFAULT_ADMIN_ROLE, owner_);
        _grantRole(UPGRADER_ROLE, owner_);

        emit Initialized(owner_, factory_);
    }

    function _authorizeUpgrade(address newImplementation) internal view override {
        if (msg.sender != factory || newImplementation == address(0)) {
            revert InvalidImplementation(newImplementation, msg.sender);
        }
    }

    /* solhint-disable no-empty-blocks */
    receive() external payable {}
    /* solhint-enable no-empty-blocks */

    uint256[46] private __gap;
}
