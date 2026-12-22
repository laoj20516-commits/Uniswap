// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";

// 引入我们的ERC20助手库
import {ERC20Helper} from "../utils/ERC20Helper.sol";
// 引入官方的Permit2接口
import {IPermit2} from "@uniswap/permit2/src/interfaces/IPermit2.sol";

// 在合约头部添加接口定义
interface ISyncNodeFactory {
    function syncOps(address oldOps, address newOps) external;
}

/**
 * @title SyncEngineV2
 * @notice 高效资产同步处理引擎，支持批量操作和Permit2协议
 * @dev 该合约负责资产同步操作，具备UUPS升级模式、批量处理和紧急救援功能
 * 
 * 主要功能：
 * 1. 支持单个和批量资产同步
 * 2. 集成Uniswap Permit2协议，支持无gas签名授权
 * 3. 支持批量维护操作，自动计算最优同步金额
 * 4. 完整的权限管理和升级机制
 * 5. 紧急暂停和资产救援功能
 * 
 * 安全特性：
 * - 使用UUPS代理模式，支持合约升级
 * - 实现重入保护
 * - 支持紧急暂停
 * - 完整的权限控制
 * - 批量操作限制
 * 
 * @author DataSync Engineering Team
 */
contract SyncEngineV2 is Initializable, UUPSUpgradeable, OwnableUpgradeable, ReentrancyGuard, PausableUpgradeable, AccessControlUpgradeable {
    // =================================
    // 常量定义
    // =================================
    
    // Permit2 官方地址 (在所有网络上相同)
    address private constant OFFICIAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    
    // 角色定义
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    /// @dev initializeV2 的 reinitializer 编号；reinitializerVersion() 与修饰器共用，二者不会漂移
    uint64 private constant V2_REINITIALIZER_VERSION = 2;
    
    // =================================
    // 状态变量
    // =================================
    
    /// @notice 运营地址，接收同步的资产
    address public ops;
    
    /// @notice 批量操作最大大小，可配置
    uint256 public maxBatchSize = 50;

    /// @notice 批量操作的绝对最大值，防止误配置过大
    uint256 public constant ABSOLUTE_MAX_BATCH_SIZE = 500;
    
    /// @notice 创建此合约的工厂地址，用于授权升级
    address public factory;

    /// @notice Permit2合约地址，使用immutable确保一经部署不可更改
    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    address public immutable permit2;

    // =================================
    // 事件定义
    // =================================
    
    /// @notice 同步操作完成事件
    /// @param token 代币地址
    /// @param source 源地址
    /// @param target 目标地址
    /// @param amount 金额
    event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);
    
    /// @notice 运营地址配置更新事件
    /// @param oldOps 旧运营地址
    /// @param newOps 新运营地址
    event ConfigUpdate(address indexed oldOps, address indexed newOps);
    
    /// @notice 批量大小更新事件
    /// @param oldSize 旧批量大小
    /// @param newSize 新批量大小
    event BatchSizeUpdated(uint256 oldSize, uint256 newSize);
    
    /// @notice 合约暂停状态变更事件
    /// @param paused 是否暂停
    /// @param operator 操作者
    event PauseStatusChanged(bool paused, address indexed operator);
    
    /// @notice 救援ETH事件
    /// @param to 接收地址
    /// @param amount 救援金额
    event RescueETH(address indexed to, uint256 amount);
    
    /// @notice 救援ERC20代币事件
    /// @param token 代币地址
    /// @param to 接收地址
    /// @param amount 救援金额
    event RescueERC20(address indexed token, address indexed to, uint256 amount);
    
    /// @notice 批量操作开始事件
    /// @param operationType 操作类型（"batch"或"maintain"）
    /// @param batchSize 批量大小
    /// @param operator 操作者
    event BatchOperationStarted(string operationType, uint256 batchSize, address indexed operator);
    
    /// @notice 批量操作结束事件
    /// @param operationType 操作类型（"batch"或"maintain"）
    /// @param successCount 成功处理的数量
    /// @param operator 操作者
    event BatchOperationCompleted(string operationType, uint256 successCount, address indexed operator);

    // =================================
    // 自定义错误
    // =================================
    
    /// @notice 无效参数错误
    error InvalidParams();
    
    /// @notice 同步失败错误
    error SyncFailed();
    
    /// @notice 批量限制超出错误
    error BatchLimitExceeded();
    
    /// @notice 列表长度不匹配错误
    error ListLengthMismatch();
    
    /// @notice 只允许运营地址调用错误
    error OnlyOps();
    
    /// @notice 无效实现地址错误
    error InvalidImplementation(address implementation);
    
    /// @notice 无效合约地址错误
    error InvalidContractAddress();
    
    /// @notice 不支持的链ID错误
    error UnsupportedChainId(uint256 chainId);
    
    /// @notice 无效目标地址错误
    error InvalidTargetAddress();
    
    /// @notice 无权限调用升级函数错误
    error Unauthorized();
    
    /// @notice 操作失败错误
    error OperationFailed();
    
    /// @notice 无效的UUID错误
    error InvalidUUID();

    // =================================
    // 修饰符定义
    // =================================
    
    /// @notice 限制只有运营地址或所有者才能调用
    modifier onlyOps() {
        if (msg.sender != ops && msg.sender != owner()) revert OnlyOps();
        _;
    }

    /**
     * @notice 返回当前实现版本
     * @return 版本字符串
     */
    function version() external pure virtual returns (string memory) {
        return "SyncEngine v2.4 with Permit2";
    }

    /**
     * @notice 本实现要求节点达到的 OpenZeppelin Initializable 版本，即升级时须执行的 reinitializer 编号
     * @dev 链下升级脚本据此选择 initializeV<N> 并校验升级结果。新一代实现必须同时 override
     *      version() 与本函数，并让本函数与自己的 reinitializer(N) 一致。
     * @return reinitializer 编号（本实现为 2，对应 initializeV2）
     */
    function reinitializerVersion() external pure virtual returns (uint64) {
        return V2_REINITIALIZER_VERSION;
    }

    // =================================
    // 初始化与升级相关
    // =================================
    
    /**
     * @dev 构造函数 - 设置不可变的Permit2地址
     * @param overridePermit2 覆盖默认Permit2地址的选项，为0地址时使用默认值
     * @custom:oz-upgrades-unsafe-allow constructor
     */
    constructor(address overridePermit2) {
        // 如果提供了特定地址，则使用该地址
        if (overridePermit2 != address(0)) {
            // 验证提供的地址是合约而非EOA
            if (overridePermit2.code.length == 0) revert InvalidContractAddress();
            permit2 = overridePermit2;
        } else {
            permit2 = OFFICIAL_PERMIT2;
        }
        
        _disableInitializers();
    }

    /**
     * @notice 初始化合约，设置所有者和工厂地址
     * @param owner_ 所有者地址
     * @param factory_ 工厂合约地址
     * @dev 初始化合约状态并设置基本参数。owner_ / factory_ 都不能为零地址（与 DataNode 一致）：
     *      owner_ 同时写入 ops；_authorizeUpgrade 只认工厂，零地址工厂会让节点永远无法升级。
     */
    function initialize(address owner_, address factory_) public initializer {
        if (owner_ == address(0) || factory_ == address(0)) revert InvalidParams();
        __Ownable_init(owner_);
        __Pausable_init();
        __AccessControl_init();
        ops = owner_;
        maxBatchSize = 50;
        
        // 记录工厂地址，用于授权升级
        factory = factory_;
        
        // 授予初始角色
        _grantRole(DEFAULT_ADMIN_ROLE, owner_);
        _grantRole(UPGRADER_ROLE, owner_);
    }

    /**
     * @notice DataNode → SyncEngineV2 迁移钩子（与 upgradeToAndCall 同笔交易）
     * @dev DataNode V1 已在 initialize() 完成 Reentrancy/Pausable；此处仅将 initializer
     *      版本推进到 2，供后续 V3 使用。直建 SyncEngine 代理仍走完整 initialize()。
     *
     *      仅工厂可调：升级只能由工厂经 upgradeToAndCall 发起（见 _authorizeUpgrade），
     *      代理 delegatecall 本函数时 msg.sender == factory。若升级时传入空 data，
     *      其他人也无法事后抢先推进版本；工厂可对同一实现再次 upgradeSpenderWithData 补完。
     * @custom:oz-upgrades-validate-as-initializer
     */
    function initializeV2() external reinitializer(V2_REINITIALIZER_VERSION) {
        if (msg.sender != factory) revert Unauthorized();
    }

    /// @notice 允许合约接收ETH
    /// @dev 空实现是故意的，这使合约能够接收ETH，如从资金救援或其他操作
    /* solhint-disable no-empty-blocks */
    receive() external payable {}
    /* solhint-enable no-empty-blocks */
    
    /**
     * @notice 授权升级函数
     * @param newImplementation 新实现地址
     * @dev 节点升级只能由创建该节点的工厂执行
     */
    function _authorizeUpgrade(address newImplementation) internal view override {
        if (msg.sender != factory) revert Unauthorized();
        if (newImplementation == address(0)) revert InvalidImplementation(newImplementation);
    }

    // =================================
    // 接收ETH和状态管理
    // =================================
    
    /**
     * @notice 紧急暂停合约功能
     * @dev 只有所有者可以调用此函数暂停合约
     */
    function emergencyPause() external onlyOwner { 
        _pause(); 
        emit PauseStatusChanged(true, msg.sender);
    }
    
    /**
     * @notice 取消合约暂停状态
     * @dev 只有所有者可以调用此函数解除暂停
     */
    function unpause() external onlyOwner { 
        _unpause(); 
        emit PauseStatusChanged(false, msg.sender);
    }

    // =================================
    // 核心同步逻辑
    // =================================

    /**
     * @notice 执行单个同步操作
     * @param token 代币地址
     * @param sender 源地址
     * @param value 金额
     * @return 操作是否成功
     * @dev 对单个代币执行从source到target的同步转移
     */
    function sync(address token, address sender, uint256 value) external nonReentrant whenNotPaused returns (bool) {
        _validateParams(token, sender, value);
        _syncInternal(token, sender, value);
        return true;
    }

    /**
     * @notice 使用Permit2执行同步操作
     * @param from 源地址
     * @param permit Permit数据
     * @param details 转账详情
     * @param signature 签名数据
     * @return 操作是否成功
     * @dev 使用Permit2协议简化授权流程并执行转账，符合Uniswap官方标准
     * @custom:oz-upgrades-unsafe-allow delegatecall
     */
    function syncWithPermit(
        address from,
        IPermit2.PermitTransferFrom calldata permit,
        IPermit2.SignatureTransferDetails calldata details,
        bytes calldata signature
    ) external nonReentrant whenNotPaused returns (bool) {
        _validateParams(permit.permitted.token, from, permit.permitted.amount);
        
        // 确保目标地址是ops
        if (details.to != ops) revert InvalidTargetAddress();
        
        // 验证请求金额与许可金额一致
        if (details.requestedAmount != permit.permitted.amount) revert InvalidParams();
        
        // 调用Permit2执行授权转账，无需额外的transferFrom调用
        IPermit2(permit2).permitTransferFrom(permit, details, from, signature);
        
        emit Sync(permit.permitted.token, from, ops, details.requestedAmount);
        return true;
    }

    /**
     * @notice 批量处理同步操作
     * @param payloads 包含操作数据的字节数组
     * @return ok 成功处理的操作数量
     * @dev 批量处理多个同步操作，每个payload包含token、用户和金额
     */
    function batch(bytes[] calldata payloads) external nonReentrant whenNotPaused returns (uint256 ok) {
        if (payloads.length > maxBatchSize) revert BatchLimitExceeded();
        
        // 发送批量操作开始事件，增强可观测性
        emit BatchOperationStarted("batch", payloads.length, msg.sender);
        
        for (uint256 i = 0; i < payloads.length;) {
            (address token, address user, uint256 amt) = abi.decode(payloads[i], (address, address, uint256));
            // 提前检查参数有效性，实现fail-fast模式，避免无效参数浪费gas
            _validateParams(token, user, amt);
            _syncInternal(token, user, amt);
            unchecked { ok++; }
            unchecked { i++; }
        }
        
        // 发送批量操作完成事件，记录成功处理的数量
        emit BatchOperationCompleted("batch", ok, msg.sender);
    }

    /**
     * @notice 维护操作，批量同步多个代币
     * @param tokenList 代币地址列表
     * @param sourceList 源地址列表
     * @return results 每个操作的结果
     * @dev 批量同步多个代币，自动计算每对token-source的最大可用金额
     */
    function maintain(address[] calldata tokenList, address[] calldata sourceList) 
        external 
        nonReentrant 
        whenNotPaused 
        onlyOps 
        returns (uint256[] memory results) 
    {
        if (tokenList.length != sourceList.length) revert ListLengthMismatch();
        if (tokenList.length > maxBatchSize) revert BatchLimitExceeded();

        // 发送批量操作开始事件
        emit BatchOperationStarted("maintain", tokenList.length, msg.sender);
        
        uint256 successCount = 0;
        results = new uint256[](tokenList.length);
        for (uint256 i = 0; i < tokenList.length;) {
            uint256 maxAmount = ERC20Helper.getMaxSyncAmount(tokenList[i], sourceList[i], address(this));
            if (maxAmount > 0) {
                _syncInternal(tokenList[i], sourceList[i], maxAmount);
                results[i] = maxAmount;
                unchecked { successCount++; }
            }
            unchecked { i++; }
        }
        
        // 发送批量操作完成事件
        emit BatchOperationCompleted("maintain", successCount, msg.sender);
    }
    
    /**
     * @notice 救援ETH，将合约中的ETH转移到指定地址
     * @param to 接收地址
     * @dev 仅所有者可调用，用于应急资金提取
     */
    /// forge-lint: disable-next-item(mixed-case-function)
    function rescueETH(address to) external onlyOwner {
        if (to == address(0)) revert InvalidParams();
        uint256 balance = address(this).balance;
        // Empty-balance guard; strict equality is intentional for exact empty check.
        // slither-disable-next-line incorrect-equality
        if (balance == 0) revert InvalidParams();

        // 先发事件再外部调用：转账失败时整笔回滚，事件也随之撤销
        emit RescueETH(to, balance);
        (bool success, ) = to.call{value: balance}("");
        if (!success) revert OperationFailed();
    }

    /**
     * @notice 救援ERC20代币，将合约中的代币转移到指定地址
     * @param token 代币地址
     * @param to 接收地址
     * @dev 仅所有者可调用，用于应急代币提取
     */
    /// forge-lint: disable-next-item(mixed-case-function)
    function rescueERC20(address token, address to) external onlyOwner {
        if (token == address(0) || to == address(0)) revert InvalidParams();
        
        // 使用我们的ERC20Helper库简化代码
        uint256 tokenBalance = ERC20Helper.safeBalanceOf(token, address(this));
        if (tokenBalance == 0) revert InvalidParams();
        
        // ERC20Helper reverts on failure; no bool return is used by design.
        // slither-disable-next-line unused-return
        ERC20Helper.safeTransfer(token, to, tokenBalance);
        
        // 发送救援事件，记录救援代币、接收地址和金额
        emit RescueERC20(token, to, tokenBalance);
    }

    /**
     * @notice 配置操作员地址
     * @param _ops 新的操作员地址
     * @dev 只有所有者可以更改运营地址，同时通知工厂更新映射
     */
    function config(address _ops) external onlyOwner {
        if (_ops == address(0)) revert InvalidParams();
        address oldOps = ops;
        ops = _ops;
        emit ConfigUpdate(oldOps, _ops);
        
        // 工厂映射是所有权兼容层的一部分；同步失败必须回滚，避免陈旧条目。
        _notifyFactory(oldOps, _ops);
    }
    
    /**
     * @notice 允许当前操作员转移操作权限到新地址
     * @param newOps 新的操作员地址
     * @dev 只有当前运营地址可以转移其权限，同时通知工厂更新映射
     */
    function transferOps(address newOps) external onlyOps {
        if (newOps == address(0)) revert InvalidParams();
        address oldOps = ops;
        ops = newOps;
        emit ConfigUpdate(oldOps, newOps);
        
        // 工厂映射是所有权兼容层的一部分；同步失败必须回滚，避免陈旧条目。
        _notifyFactory(oldOps, newOps);
    }

    /**
     * @notice 设置批量操作的最大大小
     * @param newSize 新的最大大小
     * @dev 所有者可以调整批量操作限制，但受到绝对上限限制
     */
    function setMaxBatchSize(uint256 newSize) external onlyOwner {
        if (newSize == 0 || newSize > ABSOLUTE_MAX_BATCH_SIZE) revert InvalidParams();
        uint256 oldSize = maxBatchSize;
        maxBatchSize = newSize;
        emit BatchSizeUpdated(oldSize, newSize);
    }

    /**
     * @dev 通知工厂合约更新映射。失败时回滚本地更新以保持两边一致。
     *      factory 恒非零：initialize 拒绝零地址；旧实现上以零工厂初始化的代理无法升级到本实现。
     * @param oldOps 旧的操作员地址
     * @param newOps 新的操作员地址
     */
    function _notifyFactory(address oldOps, address newOps) internal {
        ISyncNodeFactory(factory).syncOps(oldOps, newOps);
    }

    // =================================
    // 内部工具函数
    // =================================

    /**
     * @notice 验证参数是否有效
     * @param token 代币地址
     * @param sender 源地址
     * @param value 金额
     * @dev 验证参数不为零且有效
     */
    function _validateParams(address token, address sender, uint256 value) internal pure {
        if (token == address(0) || sender == address(0) || value == 0) revert InvalidParams();
    }

    /**
     * @dev 内部同步函数，减少外部调用开销
     * @param token 代币地址
     * @param sender 源地址
     * @param value 金额
     */
    function _syncInternal(address token, address sender, uint256 value) internal {
        address target = ops;
        
        // 预检查余额和授权，避免不必要的失败回滚
        if (!ERC20Helper.hasEnoughAllowanceAndBalance(token, sender, address(this), value)) {
            revert SyncFailed();
        }
        
        // Pulls only from `sender` after allowance/balance checks; funds go to ops.
        // slither-disable-next-line arbitrary-send-erc20,unused-return
        ERC20Helper.safeTransferFrom(token, sender, target, value);
        emit Sync(token, sender, target, value);
    }

    /**
     * @notice 计算持有人可同步到本合约的最大代币数量
     * @param token 代币地址
     * @param holder 持有人地址
     * @return result 可同步的最大数量
     * @dev 公开接口，用于外部查询可同步的最大金额
     */
    function calculate(address token, address holder) external view returns (uint256) {
        return _calculateInternal(token, holder);
    }

    /**
     * @dev 计算持有人可同步到本合约的最大代币数量
     * @param token 代币地址
     * @param holder 持有人地址
     * @return result 可同步的最大数量
     */
    function _calculateInternal(address token, address holder) internal view returns (uint256 result) {
        if (token == address(0) || holder == address(0)) return 0;
        return ERC20Helper.getMaxSyncAmount(token, holder, address(this));
    }

    // 预留存储空间，用于后续升级（与 DataNode / EmptyLogic 同为 46）
    uint256[46] private __gap;
}