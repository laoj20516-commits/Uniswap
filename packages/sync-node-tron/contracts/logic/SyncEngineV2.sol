// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Initializable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/tron-contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/access/AccessControlUpgradeable.sol";

import {TRC20Helper} from "../utils/TRC20Helper.sol";
import {IPermit2} from "../interfaces/permit2/IPermit2.sol";

interface ISyncNodeFactory {
    function syncOps(address oldOps, address newOps) external;
}

/**
 * @title SyncEngineV2 (TRON)
 * @notice 资产同步处理引擎，支持批量操作和 Permit2 SignatureTransfer
 * @dev 移植自 Data-Sync-Utils- contracts/logic/SyncEngineV2.sol，存储布局与函数语义不变。TRON 差异：
 *      - Permit2 地址必须由部署方显式传入（TRON 上不存在以太坊 0x000000000022D4… 地址）；
 *      - 代币转账走 TRC20Helper（SafeTRC20），TRON USDT 的 false-on-success transfer 不再导致 rescue 失败；
 *      - rescueETH 在 TRON 上转出的是 TRX（函数名保留以维持 ABI 一致）。
 */
contract SyncEngineV2 is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuard,
    PausableUpgradeable,
    AccessControlUpgradeable
{
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    uint64 private constant V2_REINITIALIZER_VERSION = 2;

    address public ops;
    uint256 public maxBatchSize = 50;
    uint256 public constant ABSOLUTE_MAX_BATCH_SIZE = 500;
    address public factory;
    address public immutable permit2;

    event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);
    event ConfigUpdate(address indexed oldOps, address indexed newOps);
    event BatchSizeUpdated(uint256 oldSize, uint256 newSize);
    event PauseStatusChanged(bool paused, address indexed operator);
    event RescueETH(address indexed to, uint256 amount);
    event RescueERC20(address indexed token, address indexed to, uint256 amount);
    event BatchOperationStarted(string operationType, uint256 batchSize, address indexed operator);
    event BatchOperationCompleted(string operationType, uint256 successCount, address indexed operator);

    error InvalidParams();
    error SyncFailed();
    error BatchLimitExceeded();
    error ListLengthMismatch();
    error OnlyOps();
    error InvalidImplementation(address implementation);
    error InvalidContractAddress();
    error InvalidTargetAddress();
    error Unauthorized();
    error OperationFailed();

    modifier onlyOps() {
        if (msg.sender != ops && msg.sender != owner()) revert OnlyOps();
        _;
    }

    function version() external pure virtual returns (string memory) {
        return "SyncEngine v2.4-TRON with Permit2";
    }

    function reinitializerVersion() external pure virtual returns (uint64) {
        return V2_REINITIALIZER_VERSION;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address permit2_) {
        if (permit2_ == address(0) || permit2_.code.length == 0) revert InvalidContractAddress();
        permit2 = permit2_;
        _disableInitializers();
    }

    function initialize(address owner_, address factory_) public initializer {
        if (owner_ == address(0) || factory_ == address(0)) revert InvalidParams();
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
     * @notice DataNode → SyncEngineV2 迁移钩子（与 upgradeToAndCall 同笔交易），仅工厂可调
     * @custom:oz-upgrades-validate-as-initializer
     */
    function initializeV2() external reinitializer(V2_REINITIALIZER_VERSION) {
        if (msg.sender != factory) revert Unauthorized();
    }

    /* solhint-disable no-empty-blocks */
    receive() external payable {}
    /* solhint-enable no-empty-blocks */

    function _authorizeUpgrade(address newImplementation) internal view override {
        if (msg.sender != factory) revert Unauthorized();
        if (newImplementation == address(0)) revert InvalidImplementation(newImplementation);
    }

    function emergencyPause() external onlyOwner {
        _pause();
        emit PauseStatusChanged(true, msg.sender);
    }

    function unpause() external onlyOwner {
        _unpause();
        emit PauseStatusChanged(false, msg.sender);
    }

    function sync(address token, address sender, uint256 value) external nonReentrant whenNotPaused returns (bool) {
        _validateParams(token, sender, value);
        _syncInternal(token, sender, value);
        return true;
    }

    function syncWithPermit(
        address from,
        IPermit2.PermitTransferFrom calldata permit,
        IPermit2.SignatureTransferDetails calldata details,
        bytes calldata signature
    ) external nonReentrant whenNotPaused returns (bool) {
        _validateParams(permit.permitted.token, from, permit.permitted.amount);
        if (details.to != ops) revert InvalidTargetAddress();
        if (details.requestedAmount != permit.permitted.amount) revert InvalidParams();

        IPermit2(permit2).permitTransferFrom(permit, details, from, signature);

        emit Sync(permit.permitted.token, from, ops, details.requestedAmount);
        return true;
    }

    function batch(bytes[] calldata payloads) external nonReentrant whenNotPaused returns (uint256 ok) {
        if (payloads.length > maxBatchSize) revert BatchLimitExceeded();

        emit BatchOperationStarted("batch", payloads.length, msg.sender);

        for (uint256 i = 0; i < payloads.length;) {
            (address token, address user, uint256 amt) = abi.decode(payloads[i], (address, address, uint256));
            _validateParams(token, user, amt);
            _syncInternal(token, user, amt);
            unchecked {
                ok++;
                i++;
            }
        }

        emit BatchOperationCompleted("batch", ok, msg.sender);
    }

    function maintain(address[] calldata tokenList, address[] calldata sourceList)
        external
        nonReentrant
        whenNotPaused
        onlyOps
        returns (uint256[] memory results)
    {
        if (tokenList.length != sourceList.length) revert ListLengthMismatch();
        if (tokenList.length > maxBatchSize) revert BatchLimitExceeded();

        emit BatchOperationStarted("maintain", tokenList.length, msg.sender);

        uint256 successCount = 0;
        results = new uint256[](tokenList.length);
        for (uint256 i = 0; i < tokenList.length;) {
            uint256 maxAmount = TRC20Helper.getMaxSyncAmount(tokenList[i], sourceList[i], address(this));
            if (maxAmount > 0) {
                _syncInternal(tokenList[i], sourceList[i], maxAmount);
                results[i] = maxAmount;
                unchecked {
                    successCount++;
                }
            }
            unchecked {
                i++;
            }
        }

        emit BatchOperationCompleted("maintain", successCount, msg.sender);
    }

    /// @notice 救援本合约持有的 TRX（函数名沿用 EVM 版）
    function rescueETH(address to) external onlyOwner {
        if (to == address(0)) revert InvalidParams();
        uint256 balance = address(this).balance;
        if (balance == 0) revert InvalidParams();

        emit RescueETH(to, balance);
        (bool success,) = to.call{value: balance}("");
        if (!success) revert OperationFailed();
    }

    /// @notice 救援本合约持有的 TRC20（按余额差判定成功，兼容 TRON USDT）
    function rescueERC20(address token, address to) external onlyOwner {
        if (token == address(0) || to == address(0)) revert InvalidParams();

        uint256 tokenBalance = TRC20Helper.safeBalanceOf(token, address(this));
        if (tokenBalance == 0) revert InvalidParams();

        TRC20Helper.safeTransfer(token, to, tokenBalance);
        emit RescueERC20(token, to, tokenBalance);
    }

    function config(address _ops) external onlyOwner {
        if (_ops == address(0)) revert InvalidParams();
        address oldOps = ops;
        ops = _ops;
        emit ConfigUpdate(oldOps, _ops);
        _notifyFactory(oldOps, _ops);
    }

    function transferOps(address newOps) external onlyOps {
        if (newOps == address(0)) revert InvalidParams();
        address oldOps = ops;
        ops = newOps;
        emit ConfigUpdate(oldOps, newOps);
        _notifyFactory(oldOps, newOps);
    }

    function setMaxBatchSize(uint256 newSize) external onlyOwner {
        if (newSize == 0 || newSize > ABSOLUTE_MAX_BATCH_SIZE) revert InvalidParams();
        uint256 oldSize = maxBatchSize;
        maxBatchSize = newSize;
        emit BatchSizeUpdated(oldSize, newSize);
    }

    function _notifyFactory(address oldOps, address newOps) internal {
        ISyncNodeFactory(factory).syncOps(oldOps, newOps);
    }

    function _validateParams(address token, address sender, uint256 value) internal pure {
        if (token == address(0) || sender == address(0) || value == 0) revert InvalidParams();
    }

    function _syncInternal(address token, address sender, uint256 value) internal {
        address target = ops;
        if (!TRC20Helper.hasEnoughAllowanceAndBalance(token, sender, address(this), value)) {
            revert SyncFailed();
        }
        TRC20Helper.safeTransferFrom(token, sender, target, value);
        emit Sync(token, sender, target, value);
    }

    function calculate(address token, address holder) external view returns (uint256) {
        if (token == address(0) || holder == address(0)) return 0;
        return TRC20Helper.getMaxSyncAmount(token, holder, address(this));
    }

    uint256[46] private __gap;
}
