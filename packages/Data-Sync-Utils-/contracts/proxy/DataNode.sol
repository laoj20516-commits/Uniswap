// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";

/**
 * @title IDataNode
 * @notice 数据处理节点的最小接口定义
 */
interface IDataNode {
    function initialize(address owner, address factory) external;
    function permit2() external view returns (address);
    function version() external pure returns (string memory);
    /// forge-lint: disable-next-item(mixed-case-function)
    function proxiableUUID() external view returns (bytes32);
}

interface IDataNodeFactory {
    function syncOps(address oldOps, address newOps) external;
}

/**
 * @title DataNode
 * @notice V1 稳定基线：与 SyncEngineV2 / EmptyLogic 同构的 UUPS 存储布局
 * @dev 继承树在 V1 即钉入 ReentrancyGuard + Pausable，避免 V2 升级时突然增加父合约槽。
 *      业务变量顺序：ops → maxBatchSize → factory（permit2 为 immutable，不占槽）。
 *      升级权限仅限 Factory；节点 owner 的 UPGRADER_ROLE 不能绕过 Factory。
 */
// V1 has no payable entrypoints; any forced ETH is recoverable after upgrade to SyncEngineV2.rescueETH.
// aderyn-ignore-next-line(contract-locks-ether)
contract DataNode is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuard,
    PausableUpgradeable,
    AccessControlUpgradeable
{
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    // 状态变量 - 与 SyncEngineV2 / EmptyLogic 保持一致的存储布局
    address public ops; // slot after OZ parents
    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    address public immutable permit2; // immutable 不占存储槽
    uint256 public maxBatchSize;
    address public factory;

    address private constant OFFICIAL_PERMIT2 =
        0x000000000022D473030F116dDEE9F6B43aC78BA3;

    error InvalidContractAddress();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _permit2) {
        if (_permit2 != address(0)) {
            if (_permit2.code.length == 0) revert InvalidContractAddress();
            permit2 = _permit2;
        } else {
            permit2 = OFFICIAL_PERMIT2;
        }
        _disableInitializers();
    }

    /**
     * @notice 初始化合约（V1：一次性完成 Ownable/Pausable/AccessControl）
     * @dev UUPSUpgradeable / ReentrancyGuard 在 OZ 5.6 无状态、无初始化函数；
     *      重入标志在 ERC-7201 槽中，0 与 NOT_ENTERED 一样视为未进入
     */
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

    /**
     * @notice 授权升级：仅创建该节点的 Factory 可升级
     */
    function _authorizeUpgrade(address newImplementation) internal view virtual override {
        if (msg.sender != factory) revert("Unauthorized upgrade");
        if (newImplementation == address(0)) revert("Invalid implementation: Zero address");
    }

    function version() external pure virtual returns (string memory) {
        return "DataNode v1.0-RG-Layout (SyncEngine v2.3 compatible)";
    }

    /**
     * @notice 暂停（固定 Pausable 存储布局，供 V2 复用）
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice 取消暂停
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice 设置操作员并同步 Factory 索引
     */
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

    // ReentrancyGuard + Pausable 各占 1 个 gap 槽位语义；合同预留从 48 调整为 46
    uint256[46] private __gap;
}
