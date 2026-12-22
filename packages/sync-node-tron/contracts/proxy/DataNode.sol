// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Initializable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/tron-contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/AccessControlUpgradeable.sol";

interface IDataNode {
    function initialize(address owner, address factory) external;
    function permit2() external view returns (address);
    function version() external pure returns (string memory);
    function proxiableUUID() external view returns (bytes32);
}

interface IDataNodeFactory {
    function syncOps(address oldOps, address newOps) external;
}

/**
 * @title DataNode (TRON)
 * @notice V1 稳定基线：与 SyncEngineV2 / EmptyLogic 同构的 UUPS 存储布局
 * @dev 移植自 Data-Sync-Utils- contracts/proxy/DataNode.sol，存储布局不变：
 *      ops → maxBatchSize → factory → __gap[46]（permit2 为 immutable，不占槽）。
 *      TRON 差异：没有以太坊 Permit2 默认地址，构造参数必须是已部署的 Permit2 合约（Nile/主网各不相同）。
 *      升级权限仅限 Factory；节点 owner 的 UPGRADER_ROLE 不能绕过 Factory。
 */
contract DataNode is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuard,
    PausableUpgradeable,
    AccessControlUpgradeable
{
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    address public ops;
    address public immutable permit2;
    uint256 public maxBatchSize;
    address public factory;

    error InvalidContractAddress();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _permit2) {
        if (_permit2 == address(0) || _permit2.code.length == 0) revert InvalidContractAddress();
        permit2 = _permit2;
        _disableInitializers();
    }

    function initialize(address owner_, address factory_) public virtual initializer {
        if (factory_ == address(0)) revert("Factory cannot be zero address");
        if (owner_ == address(0)) revert("Owner cannot be zero address");

        __Ownable_init(owner_);
        __Pausable_init();
        __AccessControl_init();

        ops = owner_;
        maxBatchSize = 50;
        factory = factory_;

        _grantRole(DEFAULT_ADMIN_ROLE, owner_);
        _grantRole(UPGRADER_ROLE, owner_);
    }

    function _authorizeUpgrade(address newImplementation) internal view virtual override {
        if (msg.sender != factory) revert("Unauthorized upgrade");
        if (newImplementation == address(0)) revert("Invalid implementation: Zero address");
    }

    function version() external pure virtual returns (string memory) {
        return "DataNode v1.0-RG-Layout-TRON (SyncEngine v2.3 compatible)";
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setOps(address newOps) external onlyOwner {
        if (newOps == address(0)) revert("Operations address cannot be zero");

        address oldOps = ops;
        if (oldOps == newOps) {
            return;
        }

        ops = newOps;
        IDataNodeFactory(factory).syncOps(oldOps, newOps);
    }

    function setMaxBatchSize(uint256 newSize) external onlyOwner {
        if (newSize == 0) revert("Batch size cannot be zero");
        maxBatchSize = newSize;
    }

    function canUpgrade(address account) external view returns (bool) {
        return account == factory;
    }

    uint256[46] private __gap;
}
