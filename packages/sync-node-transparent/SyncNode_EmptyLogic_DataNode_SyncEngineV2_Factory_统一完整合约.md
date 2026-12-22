# SyncNode --- 四合约统一完整源码

> **已过时（v3.1 快照）**：当前源码以 `contracts/` 为准。之后的变更：
> `DataNode is EmptyLogic`、`SyncEngineV2 is DataNode`、新增 `SyncEngineV3 is SyncEngineV2`
> （Permit2 AllowanceTransfer 拉币）；`initializeV2` / `initializeV3` 增加
> `onlyProxyAdmin`（`msg.sender == ERC1967Utils.getAdmin()`），防止非原子升级后被抢跑；
> `SyncEngineV2.initialize(owner, ops)` 已删除（节点只能从工厂的 EmptyLogic 起步）。
> 详见 `README.md`。
>
> 状态：**Production Release Candidate Source Baseline / Validation
> Pending**
>
> 架构：**Safe 2/3 → TimelockController → ProxyAdmin →
> TransparentUpgradeableProxy**
>
> 目标构建：Solidity 0.8.26 / OpenZeppelin Contracts 5.6.1 / Contracts
> Upgradeable 5.6.1 / optimizer 200 / viaIR=false / Cancun
>
> 重要：`SyncEngineV2.initializeV2` 已移除 `onlyOwner`。原因：经
> OZ 5.x `ProxyAdmin.upgradeAndCall()` 原子调用时 `msg.sender == ProxyAdmin`
> 而非 owner，`onlyOwner` 会导致升级+初始化 revert。现由 `reinitializer(2)`
> 与"仅 ProxyAdmin 可触发 upgradeAndCall"共同约束。该修复仍须通过真实
> 集成测试确认；测试 PASS 前，本文件不能被描述为"已经验证完成的生产最终版"。

------------------------------------------------------------------------

## 1. contracts/logic/EmptyLogic.sol

``` solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from
    "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from
    "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/**
 * @title EmptyLogic
 * @notice Bootstrap implementation for SyncNode Transparent Proxy.
 *
 * Upgrade authority:
 * Safe 2/3 -> TimelockController -> ProxyAdmin -> TransparentUpgradeableProxy
 *
 * This implementation contains no proxy-upgrade authority.
 */
contract EmptyLogic is Initializable, OwnableUpgradeable {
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
        return "EmptyLogic v3.1-OZ5-Transparent";
    }
}
```

------------------------------------------------------------------------

## 2. contracts/proxy/DataNode.sol

``` solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from
    "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from
    "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/**
 * @title DataNode
 * @notice Transparent Proxy compatible node implementation.
 *
 * Upgrade authority belongs exclusively to ProxyAdmin.
 *
 * No UUPSUpgradeable.
 * No upgradeTo().
 * No upgradeToAndCall().
 * No _authorizeUpgrade().
 */
contract DataNode is Initializable, OwnableUpgradeable {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    receive() external payable {}

    function initialize(address initialOwner) external initializer {
        if (initialOwner == address(0)) {
            revert OwnableInvalidOwner(address(0));
        }

        __Ownable_init(initialOwner);
    }

    function version() external pure virtual returns (string memory) {
        return "DataNode v3.1-OZ5-Transparent";
    }
}
```

------------------------------------------------------------------------

## 3. contracts/logic/SyncEngineV2.sol

``` solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from
    "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from
    "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {PausableUpgradeable} from
    "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

// OZ 5.x no longer ships ReentrancyGuardUpgradeable; the non-upgradeable guard uses
// ERC-7201 namespaced storage and is proxy-safe (no __ReentrancyGuard_init needed).
import {ReentrancyGuard} from
    "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {IERC20} from
    "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from
    "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title SyncEngineV2
 * @notice Transparent Proxy compatible synchronization engine.
 *
 * Governance:
 * Safe 2/3
 *   -> TimelockController
 *      -> ProxyAdmin
 *         -> TransparentUpgradeableProxy
 *            -> delegatecall SyncEngineV2
 *
 * This implementation contains no proxy-upgrade authority.
 *
 * Asset security invariant:
 * source = msg.sender
 * target = ops
 */
contract SyncEngineV2 is
    Initializable,
    OwnableUpgradeable,
    ReentrancyGuard,
    PausableUpgradeable
{
    using SafeERC20 for IERC20;

    address public ops;

    event ConfigUpdate(address indexed oldOps, address indexed newOps);

    event Sync(
        address indexed token,
        address indexed source,
        address indexed target,
        uint256 amount
    );

    event PauseStatusChanged(bool paused, address indexed operator);
    event RescueETH(address indexed to, uint256 amount);

    error InvalidAddress();
    error InvalidAmount();
    error ETHTransferFailed();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    receive() external payable {}

    function initialize(
        address initialOwner,
        address initialOps
    ) external initializer {
        if (initialOwner == address(0) || initialOps == address(0)) {
            revert InvalidAddress();
        }

        __Ownable_init(initialOwner);
        __Pausable_init();

        ops = initialOps;
    }

    /**
     * @dev Upgrade-time reinitializer, invoked atomically by
     * ProxyAdmin.upgradeAndCall(proxy, SyncEngineV2, initData).
     *
     * MUST NOT be `onlyOwner`: upgradeAndCall makes the proxy delegatecall into
     * this function, so `msg.sender == ProxyAdmin` (not the node owner). An
     * `onlyOwner` guard would revert and make the atomic upgrade+init impossible.
     *
     * Authority is already enforced by:
     *   - reinitializer(2): runs exactly once at version 2;
     *   - the upgrade path: only ProxyAdmin (<- TimelockController <- Safe 2/3)
     *     can trigger upgradeAndCall.
     */
    function initializeV2(
        address initialOps
    ) external reinitializer(2) {
        if (initialOps == address(0)) {
            revert InvalidAddress();
        }

        __Pausable_init();

        ops = initialOps;
    }

    function config(address newOps) external onlyOwner {
        if (newOps == address(0)) {
            revert InvalidAddress();
        }

        address oldOps = ops;
        ops = newOps;

        emit ConfigUpdate(oldOps, newOps);
    }

    function emergencyPause() external onlyOwner {
        _pause();
        emit PauseStatusChanged(true, msg.sender);
    }

    function unpause() external onlyOwner {
        _unpause();
        emit PauseStatusChanged(false, msg.sender);
    }

    /**
     * @notice Transfer caller-owned ERC20 assets to configured ops.
     *
     * Critical invariant:
     * source = msg.sender
     * target = ops
     *
     * No arbitrary third-party source parameter exists.
     */
    function sync(
        address token,
        uint256 amount
    ) external nonReentrant whenNotPaused returns (bool) {
        if (token == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0) {
            revert InvalidAmount();
        }

        address target = ops;

        if (target == address(0)) {
            revert InvalidAddress();
        }

        IERC20(token).safeTransferFrom(msg.sender, target, amount);

        emit Sync(token, msg.sender, target, amount);

        return true;
    }

    function rescueETH(
        address payable to,
        uint256 amount
    ) external onlyOwner nonReentrant {
        if (to == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0 || amount > address(this).balance) {
            revert InvalidAmount();
        }

        (bool success, ) = to.call{value: amount}("");

        if (!success) {
            revert ETHTransferFailed();
        }

        emit RescueETH(to, amount);
    }

    function version() external pure virtual returns (string memory) {
        return "SyncEngineV2 v2.0-OZ5-Transparent";
    }
}
```

------------------------------------------------------------------------

## 4. contracts/factory/SyncNodeFactory.sol

``` solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from
    "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from
    "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {TransparentUpgradeableProxy} from
    "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";

import {EmptyLogic} from
    "../logic/EmptyLogic.sol";

/**
 * @title SyncNodeFactory
 * @notice OpenZeppelin 5.x TransparentUpgradeableProxy node factory.
 *
 *                    Safe 2/3
 *                       |
 *                       v
 *               TimelockController
 *                 /             \
 *                v               v
 *      SyncNodeFactory       ProxyAdmin #N
 *               |                 |
 *             create              | upgradeAndCall
 *               |                 |
 *               v                 v
 *          TransparentUpgradeableProxy
 *                       |
 *                  delegatecall
 *                       |
 *                       v
 *                 Implementation
 *
 * Factory responsibilities:
 * - create node proxies
 * - initialize node ownership
 * - maintain proxy registry
 * - governance-controlled node creation
 *
 * Factory deliberately does NOT:
 * - upgrade proxies
 * - own ProxyAdmin
 * - expose a second upgrade path
 * - process user assets
 *
 * IMPORTANT:
 * OZ 5.x TransparentUpgradeableProxy creates an associated
 * ProxyAdmin during construction.
 *
 * proxyAdminOwner is the initial OWNER of that ProxyAdmin.
 * It is NOT the actual ProxyAdmin contract address.
 */
contract SyncNodeFactory is AccessControl, ReentrancyGuard {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    address public immutable implementation;
    address public immutable proxyAdminOwner;

    address[] private _allSpenders;

    mapping(address => address) public userToSpender;
    mapping(address => bool) private _registeredSpender;

    event SpenderCreated(
        address indexed owner,
        address indexed spender,
        address indexed proxyAdminOwner
    );

    error InvalidImplementation();
    error InvalidOwner();
    error InvalidAdmin();
    error InvalidProxyAdminOwner();
    error UserAlreadyHasSpender();
    error InvalidRange();

    constructor(
        address initialImplementation,
        address initialAdmin,
        address initialProxyAdminOwner
    ) {
        if (
            initialImplementation == address(0) ||
            initialImplementation.code.length == 0
        ) {
            revert InvalidImplementation();
        }

        if (initialAdmin == address(0)) {
            revert InvalidAdmin();
        }

        if (initialProxyAdminOwner == address(0)) {
            revert InvalidProxyAdminOwner();
        }

        implementation = initialImplementation;
        proxyAdminOwner = initialProxyAdminOwner;

        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(ADMIN_ROLE, initialAdmin);
    }

    function createSpender()
        external
        nonReentrant
        returns (address proxy)
    {
        proxy = _createSpender(msg.sender);
    }

    function createSpenderFor(
        address nodeOwner
    )
        external
        onlyRole(ADMIN_ROLE)
        nonReentrant
        returns (address proxy)
    {
        proxy = _createSpender(nodeOwner);
    }

    function _createSpender(
        address nodeOwner
    )
        private
        returns (address proxy)
    {
        if (nodeOwner == address(0)) {
            revert InvalidOwner();
        }

        if (userToSpender[nodeOwner] != address(0)) {
            revert UserAlreadyHasSpender();
        }

        bytes memory initData =
            abi.encodeCall(
                EmptyLogic.initialize,
                (nodeOwner)
            );

        TransparentUpgradeableProxy newProxy =
            new TransparentUpgradeableProxy(
                implementation,
                proxyAdminOwner,
                initData
            );

        proxy = address(newProxy);

        _allSpenders.push(proxy);
        userToSpender[nodeOwner] = proxy;
        _registeredSpender[proxy] = true;

        emit SpenderCreated(
            nodeOwner,
            proxy,
            proxyAdminOwner
        );
    }

    function getSpenderCount()
        external
        view
        returns (uint256)
    {
        return _allSpenders.length;
    }

    function getSpenderAt(
        uint256 index
    )
        external
        view
        returns (address)
    {
        return _allSpenders[index];
    }

    function getSpenders(
        uint256 offset,
        uint256 limit
    )
        external
        view
        returns (address[] memory result)
    {
        uint256 length = _allSpenders.length;

        if (offset > length) {
            revert InvalidRange();
        }

        if (limit == 0 || offset == length) {
            return new address[](0);
        }

        uint256 remaining = length - offset;
        uint256 size = limit < remaining ? limit : remaining;

        result = new address[](size);

        for (uint256 i = 0; i < size;) {
            result[i] = _allSpenders[offset + i];

            unchecked {
                ++i;
            }
        }
    }

    function isRegisteredSpender(
        address proxy
    )
        external
        view
        returns (bool)
    {
        return _registeredSpender[proxy];
    }

    function getSpender(
        address nodeOwner
    )
        external
        view
        returns (address)
    {
        return userToSpender[nodeOwner];
    }
}
```

------------------------------------------------------------------------

## 统一架构

``` text
Safe 2/3
   |
   v
TimelockController
   |------------------------------|
   v                              v
SyncNodeFactory              ProxyAdmin #N
   |                              |
   | create                       | upgradeAndCall
   v                              v
TransparentUpgradeableProxy
   |
   | delegatecall
   v
EmptyLogic / DataNode
   |
   v
SyncEngineV2
```

## 资产边界

``` text
User
  |
  | ERC20 approval to NodeProxy
  v
NodeProxy
  |
  | sync(token, amount)
  v
SyncEngineV2
  |
  | safeTransferFrom(msg.sender, ops, amount)
  v
ops
```

禁止存在第二条升级通道：

``` text
UUPSUpgradeable       NONE
_authorizeUpgrade     NONE
UPGRADER_ROLE         NONE
Factory upgrade       NONE
arbitrary sender      NONE

唯一升级链：
Safe -> Timelock -> ProxyAdmin -> TransparentUpgradeableProxy
```

## Release Gate

在正式生产发布前必须通过：

1.  Solidity/OZ 精确版本锁定并真实编译。
2.  `EmptyLogic -> SyncEngineV2` storage-layout validation。
3.  `DataNode -> SyncEngineV2` storage-layout validation。
4.  原生 OZ 5.6.1 `ProxyAdmin.upgradeAndCall()` 集成测试。
5.  验证 `initializeV2` 经 `ProxyAdmin.upgradeAndCall()` 原子执行成功
    （已移除 `onlyOwner`），且二次调用因 `reinitializer(2)` 被拒绝。
6.  initializer / reinitializer / implementation-lock 测试。
7.  Safe -\> Timelock -\> ProxyAdmin 权限与延迟治理测试。
8.  Sepolia 全流程验证。
9.  冻结 ABI、storage layout、bytecode hash、部署地址、交易哈希与
    manifest。

当前准确状态：

**SOURCE BASELINE FROZEN / PARTIALLY VALIDATED**

独立落地实现：`packages/sync-node-transparent/`（solc 0.8.26 / OZ 5.6.1 /
optimizer 200 / viaIR=false / Cancun），与 UUPS+Permit2 包完全隔离。

已验证（随该包的集成测试通过）：

- 编译成功（含两处修复：`initializeV2` 去除 `onlyOwner`；`ReentrancyGuardUpgradeable`
  在 OZ 5.6.1 不存在，改用 `@openzeppelin/contracts/utils/ReentrancyGuard`）。
- `EmptyLogic → SyncEngineV2` 经原生 `ProxyAdmin.upgradeAndCall()` 原子升级 + `initializeV2` 成功。
- 二次 `initializeV2` 被 `reinitializer(2)` 拒绝。
- 仅 ProxyAdmin owner 能升级（陌生人被拒）。
- 升级后 `sync()` 把 `msg.sender` 的 ERC20 转到 `ops`。
- ProxyAdmin owner = 配置的 `proxyAdminOwner`，不是 Factory。

仍 PENDING（Release Gate 7–9）：Safe→Timelock→ProxyAdmin 权限与延迟治理测试、
storage-layout 基线冻结、Sepolia 全流程、ABI/bytecode/部署 manifest 冻结。
