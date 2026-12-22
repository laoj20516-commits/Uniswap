// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Create2} from "@openzeppelin/contracts/utils/Create2.sol";

/**
 * @title IUpgradeableProxy
 * @notice 定义可升级代理的接口，用于类型安全的调用
 */
interface IUpgradeableProxy {
    function upgradeToAndCall(address newImplementation, bytes calldata data) external payable;
}

/**
 * @title SyncNodeFactory
 * @notice 同步节点工厂：创建/注册节点、审批实现、升级与 ops 索引。
 * @dev Factory 索引追踪的是节点 ops（资产操作员），不是 Ownable owner。
 *      Implementation Registry 同时绑定 UUPS UUID、版本与部署时代码哈希。
 *      createSpender(owner) 的入参仍是 Ownable 初始 owner（且初始 ops = owner）。
 */
contract SyncNodeFactory is AccessControl, ReentrancyGuard {
    // ==========  常量定义 ==========

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    // UUPS / ERC-1967 implementation slot UUID
    bytes32 private constant _IMPLEMENTATION_UUID =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    uint96 public constant ABSOLUTE_MAX_BATCH_SIZE = 100;

    // ==========  类型 ==========

    struct ImplementationInfo {
        bool approved;
        uint64 version;
        bytes32 codeHash;
    }

    // ==========  状态变量 ==========

    address public implementationTemplate;

    address[] public spenders;

    /// @notice ops 地址 → 其关联的代理列表（一对多）
    mapping(address => address[]) public opsToSpenders;

    /// @notice 代理在 opsToSpenders[ops] 中的位置（索引+1，0 表示不存在）
    mapping(address => uint256) private proxyIndex;

    /// @notice 代理 → 当前 ops
    mapping(address => address) public proxyToOps;

    /// @notice 某 ops 最近关联的 spender（兼容名；语义同 latestSpenderByOps）
    mapping(address => address) public userToSpender;

    mapping(address => bool) public isRegistered;

    uint96 public batchUpgradeLimit;

    /// @notice 单代理灰度升级目标
    mapping(address => address) public proxyUpgradeTarget;

    /// @notice 实现审批表
    mapping(address => ImplementationInfo) public implementations;

    /// @notice 工厂侧记录的当前实现（用于升级事件 oldImplementation）
    mapping(address => address) public proxyImplementation;

    /// @notice owner → 已为其创建的节点数；与 owner 一起组成下一个节点的 CREATE2 salt
    mapping(address => uint256) public spenderNonces;

    // ==========  事件 ==========

    event SpenderCreated(address indexed owner, address indexed spender);

    event SpenderUpgraded(
        address indexed proxy,
        address indexed oldImplementation,
        address indexed newImplementation,
        bytes data
    );

    event UpgradeFailed(
        address indexed proxy,
        address indexed targetImplementation,
        string reason
    );

    event OpsSynced(address indexed oldOps, address indexed newOps, address indexed proxy);

    event OpsMappingOverwritten(
        address indexed newOps,
        address indexed existingProxy,
        address indexed newProxy
    );

    event BatchOperationStarted(uint256 totalSpenders);

    event BatchOperationCompleted(uint256 total, uint256 success, uint256 failed);

    event ImplementationTemplateChanged(address indexed oldImpl, address indexed newImpl);

    event ProxyUpgradeTargetSet(address indexed proxy, address indexed oldTarget, address indexed newTarget);

    event UpgradePageProcessed(
        uint256 indexed cursor,
        uint256 indexed nextCursor,
        uint256 totalSpenders,
        uint256 processed
    );

    event ImplementationApproved(address indexed implementation, uint64 version, bytes32 codeHash);

    event ImplementationRevoked(address indexed implementation);

    error InvalidOpsUpdate(address proxy, address expectedOps, address suppliedOldOps);
    error OpsIndexCorrupted(address proxy, address ops);
    error InvalidUpgradeCursor(uint256 cursor, uint256 totalSpenders);
    error InvalidUpgradePageSize(uint256 pageSize, uint256 maximum);
    error ImplementationNotApproved(address implementation);

    /**
     * @param _implementationTemplate 初始实现模板（须为 UUPS；构造时自动 approve version=1）
     * @param _admin ADMIN_ROLE
     * @param _upgrader UPGRADER_ROLE
     */
    constructor(address _implementationTemplate, address _admin, address _upgrader) {
        require(_implementationTemplate != address(0), "Invalid implementation address");

        _approveImplementation(_implementationTemplate, 1);

        implementationTemplate = _implementationTemplate;
        batchUpgradeLimit = 20;

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);

        if (_admin != address(0)) {
            _grantRole(ADMIN_ROLE, _admin);
        } else {
            _grantRole(ADMIN_ROLE, msg.sender);
        }

        if (_upgrader != address(0)) {
            _grantRole(UPGRADER_ROLE, _upgrader);
        }
    }

    /**
     * @notice 审批可升级/可设为模板的实现
     */
    function approveImplementation(address implementation, uint64 version)
        external
        onlyRole(ADMIN_ROLE)
    {
        require(version > 0, "Invalid version");
        _approveImplementation(implementation, version);
    }

    /**
     * @notice 撤销实现审批（不会自动清除当前 template；升级到已撤销实现会失败）
     */
    function revokeImplementation(address implementation) external onlyRole(ADMIN_ROLE) {
        require(implementation != address(0), "Invalid implementation");
        delete implementations[implementation];
        emit ImplementationRevoked(implementation);
    }

    function setImplementationTemplate(address _implementationTemplate)
        external
        onlyRole(ADMIN_ROLE)
    {
        require(_implementationTemplate != address(0), "Invalid implementation");
        _requireApproved(_implementationTemplate);

        address oldImpl = implementationTemplate;
        implementationTemplate = _implementationTemplate;

        emit ImplementationTemplateChanged(oldImpl, _implementationTemplate);
    }

    function setProxyUpgradeTarget(address proxy, address target) external onlyRole(ADMIN_ROLE) {
        require(isRegistered[proxy], "Proxy not registered");

        address oldTarget = proxyUpgradeTarget[proxy];

        if (target == address(0)) {
            delete proxyUpgradeTarget[proxy];
        } else {
            _requireApproved(target);
            proxyUpgradeTarget[proxy] = target;
        }

        emit ProxyUpgradeTargetSet(proxy, oldTarget, target);
    }

    /**
     * @notice 预测下一次 createSpender(owner) 部署出的节点地址（CREATE2）
     * @dev 地址由 owner、spenderNonces[owner] 与当前 implementationTemplate 决定：
     *      该 owner 再创建节点或管理员更换模板后，预测值随之改变。
     */
    function predictSpenderAddress(address owner) external view returns (address) {
        require(owner != address(0), "Invalid owner address");
        return Create2.computeAddress(
            _spenderSalt(owner, spenderNonces[owner]), keccak256(_spenderInitCode(owner))
        );
    }

    /**
     * @notice 创建节点；`owner` 为 Ownable 初始 owner（初始 ops = owner）
     * @dev CREATE2 部署，地址可用 predictSpenderAddress 提前得到。登记与事件先于部署，
     *      初始化失败时整笔回滚。
     */
    function createSpender(address owner)
        external
        nonReentrant
        onlyRole(ADMIN_ROLE)
        returns (address spender)
    {
        require(owner != address(0), "Invalid owner address");
        _requireApproved(implementationTemplate);

        bytes memory initCode = _spenderInitCode(owner);
        bytes32 salt = _spenderSalt(owner, spenderNonces[owner]);
        spender = Create2.computeAddress(salt, keccak256(initCode));

        spenderNonces[owner] += 1;
        spenders.push(spender);
        isRegistered[spender] = true;
        proxyImplementation[spender] = implementationTemplate;

        // 初始 ops = owner
        opsToSpenders[owner].push(spender);
        proxyIndex[spender] = opsToSpenders[owner].length;
        proxyToOps[spender] = owner;

        address existingProxy = userToSpender[owner];
        if (existingProxy != address(0) && existingProxy != spender) {
            emit OpsMappingOverwritten(owner, existingProxy, spender);
        }
        userToSpender[owner] = spender;

        emit SpenderCreated(owner, spender);

        Create2.deploy(0, salt, initCode);
        return spender;
    }

    function updateBatchLimit(uint96 newLimit) external onlyRole(ADMIN_ROLE) {
        require(newLimit > 0 && newLimit <= ABSOLUTE_MAX_BATCH_SIZE, "Invalid batch size");
        batchUpgradeLimit = newLimit;
    }

    /**
     * @notice 在**单笔交易内**按 batchUpgradeLimit 分片 best-effort 升级全部节点
     * @dev 并不跨交易分页；大规模生产请用 upgradeSpendersPage(cursor, pageSize, data)
     */
    function batchUpgradeAllSpenders() external nonReentrant onlyRole(UPGRADER_ROLE) {
        uint256 totalSpenders = spenders.length;
        if (totalSpenders == 0) return;

        emit BatchOperationStarted(totalSpenders);

        uint256 batchCount = (totalSpenders + batchUpgradeLimit - 1) / batchUpgradeLimit;
        uint256 successCount = 0;
        uint256 failCount = 0;

        for (uint256 i = 0; i < batchCount;) {
            uint256 startIdx = i * batchUpgradeLimit;
            uint256 endIdx =
                (startIdx + batchUpgradeLimit > totalSpenders)
                    ? totalSpenders
                    : startIdx + batchUpgradeLimit;

            address[] memory batch = new address[](endIdx - startIdx);
            for (uint256 j = startIdx; j < endIdx;) {
                batch[j - startIdx] = spenders[j];
                unchecked {
                    ++j;
                }
            }

            (uint256 success, uint256 failed) = _batchUpgradeInternal(batch, "");
            unchecked {
                successCount += success;
                failCount += failed;
                ++i;
            }
        }

        emit BatchOperationCompleted(totalSpenders, successCount, failCount);
    }

    function batchUpgradeSpenders(address[] calldata proxyAddresses, bytes calldata data)
        external
        nonReentrant
        onlyRole(UPGRADER_ROLE)
    {
        require(proxyAddresses.length <= batchUpgradeLimit, "Batch too large");

        emit BatchOperationStarted(proxyAddresses.length);

        (uint256 success, uint256 failed) = _batchUpgradeInternal(proxyAddresses, data);

        emit BatchOperationCompleted(proxyAddresses.length, success, failed);
    }

    function upgradeSpender(address proxy) external nonReentrant onlyRole(UPGRADER_ROLE) {
        require(isRegistered[proxy], "Proxy not registered");
        _upgradeProxy(proxy, "");
    }

    function upgradeSpenderWithData(address proxy, bytes calldata data)
        external
        nonReentrant
        onlyRole(UPGRADER_ROLE)
    {
        require(isRegistered[proxy], "Proxy not registered");
        _upgradeProxy(proxy, data);
    }

    /**
     * @notice 原子升级 spenders[cursor:nextCursor)，供多笔交易遍历全部节点（生产路径）
     * @dev 每页独立交易；任一节点失败则整页回滚，不会产生半页升级。
     */
    function upgradeSpendersPage(uint256 cursor, uint256 pageSize, bytes calldata data)
        external
        nonReentrant
        onlyRole(UPGRADER_ROLE)
        returns (uint256 nextCursor, uint256 processed)
    {
        uint256 totalSpenders = spenders.length;
        if (cursor > totalSpenders) revert InvalidUpgradeCursor(cursor, totalSpenders);
        if (pageSize == 0 || pageSize > batchUpgradeLimit) {
            revert InvalidUpgradePageSize(pageSize, batchUpgradeLimit);
        }

        uint256 remaining = totalSpenders - cursor;
        processed = pageSize < remaining ? pageSize : remaining;
        nextCursor = cursor + processed;

        for (uint256 i = cursor; i < nextCursor;) {
            _upgradeProxy(spenders[i], data);
            unchecked {
                ++i;
            }
        }

        emit UpgradePageProcessed(cursor, nextCursor, totalSpenders, processed);
    }

    /**
     * @notice 由已注册代理在 ops 变更时调用，同步 Factory 索引
     */
    function syncOps(address oldOps, address newOps) external returns (bool) {
        require(isRegistered[msg.sender], "Caller not registered proxy");
        require(newOps != address(0), "Invalid new ops");

        address proxy = msg.sender;
        address currentOps = proxyToOps[proxy];
        if (oldOps != currentOps) {
            revert InvalidOpsUpdate(proxy, currentOps, oldOps);
        }
        if (oldOps == newOps) {
            emit OpsSynced(oldOps, newOps, proxy);
            return true;
        }

        uint256 idx = proxyIndex[proxy];
        address[] storage oldOpsSpenders = opsToSpenders[oldOps];
        if (idx == 0 || idx > oldOpsSpenders.length || oldOpsSpenders[idx - 1] != proxy) {
            revert OpsIndexCorrupted(proxy, oldOps);
        }

        uint256 lastIndex = oldOpsSpenders.length;
        if (idx != lastIndex) {
            address lastProxy = oldOpsSpenders[lastIndex - 1];
            oldOpsSpenders[idx - 1] = lastProxy;
            proxyIndex[lastProxy] = idx;
        }
        oldOpsSpenders.pop();
        delete proxyIndex[proxy];
        delete proxyToOps[proxy];
        _repairCompatibilityMapping(oldOps);

        opsToSpenders[newOps].push(proxy);
        proxyIndex[proxy] = opsToSpenders[newOps].length;
        proxyToOps[proxy] = newOps;

        address existingProxy = userToSpender[newOps];
        if (existingProxy != address(0) && existingProxy != proxy && isRegistered[existingProxy]) {
            emit OpsMappingOverwritten(newOps, existingProxy, proxy);
        }
        userToSpender[newOps] = proxy;

        emit OpsSynced(oldOps, newOps, proxy);
        return true;
    }

    function _repairCompatibilityMapping(address opsAccount) internal {
        address candidate = userToSpender[opsAccount];
        if (
            candidate == address(0) ||
            !isRegistered[candidate] ||
            proxyToOps[candidate] != opsAccount
        ) {
            address[] storage listed = opsToSpenders[opsAccount];
            userToSpender[opsAccount] =
                listed.length == 0 ? address(0) : listed[listed.length - 1];
        }
    }

    function isSpenderRegistered(address proxy) external view returns (bool) {
        return isRegistered[proxy];
    }

    function getAllSpenders() external view returns (address[] memory) {
        return spenders;
    }

    function getSpenderCount() external view returns (uint256) {
        return spenders.length;
    }

    function getOpsSpenders(address opsAccount) external view returns (address[] memory) {
        return opsToSpenders[opsAccount];
    }

    function getProxyOps(address proxy) external view returns (address) {
        return proxyToOps[proxy];
    }

    function isOpsOfProxy(address opsAccount, address proxy) external view returns (bool) {
        return proxyIndex[proxy] > 0 && proxyToOps[proxy] == opsAccount;
    }

    /// @notice 返回实现的审批状态、版本和部署时代码哈希
    function getImplementationInfo(address implementation)
        external
        view
        returns (bool approved, uint64 version, bytes32 codeHash)
    {
        ImplementationInfo memory info = implementations[implementation];
        return (info.approved, info.version, info.codeHash);
    }

    /// @notice 返回代理当前由 Factory 记录的 implementation
    function getProxyImplementation(address proxy) external view returns (address) {
        require(isRegistered[proxy], "Proxy not registered");
        return proxyImplementation[proxy];
    }

    /// @notice userToSpender 的语义别名
    function latestSpenderByOps(address opsAccount) external view returns (address) {
        return userToSpender[opsAccount];
    }

    function _spenderSalt(address owner, uint256 nonce) internal pure returns (bytes32) {
        // forge-lint: disable-next-line(asm-keccak256)
        return keccak256(abi.encode(owner, nonce));
    }

    function _spenderInitCode(address owner) internal view returns (bytes memory) {
        // All approved node implementations must expose the same initializer ABI.
        bytes memory initData =
            abi.encodeWithSignature("initialize(address,address)", owner, address(this));
        return bytes.concat(
            type(ERC1967Proxy).creationCode, abi.encode(implementationTemplate, initData)
        );
    }

    function _approveImplementation(address implementation, uint64 version) internal {
        require(implementation != address(0), "Invalid implementation");
        // version > 0 enforced by approveImplementation; constructor always passes 1.

        _checkImplementationUuid(implementation);

        bytes32 codeHash;
        /* solhint-disable no-inline-assembly */
        assembly {
            codeHash := extcodehash(implementation)
        }
        /* solhint-enable no-inline-assembly */
        // codeHash is non-zero whenever code.length > 0 (checked in UUID gate).

        ImplementationInfo memory previous = implementations[implementation];

        // Do not allow an approved implementation to be silently re-versioned
        // backwards. A new version must be explicitly approved with a higher
        // version number.
        if (previous.approved) {
            require(version > previous.version, "Version must increase");
        }

        implementations[implementation] =
            ImplementationInfo({approved: true, version: version, codeHash: codeHash});

        emit ImplementationApproved(implementation, version, codeHash);
    }

    function _requireApproved(address implementation) internal view {
        ImplementationInfo memory info = implementations[implementation];

        if (!info.approved) {
            revert ImplementationNotApproved(implementation);
        }

        require(implementation.code.length > 0, "Implementation has no code");

        bytes32 currentCodeHash;
        /* solhint-disable no-inline-assembly */
        assembly {
            currentCodeHash := extcodehash(implementation)
        }
        /* solhint-enable no-inline-assembly */

        require(currentCodeHash == info.codeHash, "Implementation code hash changed");
    }

    /// @dev Empty string means approved and code hash still matches.
    function _approvalFailureReason(address implementation)
        internal
        view
        returns (string memory)
    {
        ImplementationInfo memory info = implementations[implementation];
        if (!info.approved) {
            return "Implementation not approved";
        }
        if (implementation.code.length == 0) {
            return "Implementation has no code";
        }

        bytes32 currentCodeHash;
        /* solhint-disable no-inline-assembly */
        assembly {
            currentCodeHash := extcodehash(implementation)
        }
        /* solhint-enable no-inline-assembly */

        if (currentCodeHash != info.codeHash) {
            return "Implementation code hash changed";
        }
        return "";
    }

    function _checkImplementationUuid(address implementation) internal view {
        require(implementation.code.length > 0, "Implementation has no code");

        (bool success, bytes memory result) =
            implementation.staticcall(abi.encodeWithSignature("proxiableUUID()"));

        require(
            success && result.length == 32 && bytes32(result) == _IMPLEMENTATION_UUID,
            "Implementation is not UUPS compatible"
        );
    }

    function _resolveUpgradeTarget(address proxy) internal view returns (address target) {
        target = proxyUpgradeTarget[proxy];
        if (target == address(0)) {
            target = implementationTemplate;
        }
        _requireApproved(target);
    }

    function _batchUpgradeInternal(address[] memory proxyAddresses, bytes memory data)
        internal
        returns (uint256 success, uint256 failed)
    {
        success = 0;
        failed = 0;

        for (uint256 i = 0; i < proxyAddresses.length; i++) {
            address proxy = proxyAddresses[i];

            if (!isRegistered[proxy]) {
                failed++;
                emit UpgradeFailed(proxy, address(0), "Proxy not registered");
                continue;
            }

            bool upgradeSuccess = _upgradeProxyWithErrorHandling(proxy, data);
            if (upgradeSuccess) {
                success++;
            } else {
                failed++;
            }
        }
    }

    /// @dev Tracks proxyImplementation only after a successful factory-gated UUPS call.
    ///      Proxy upgrade authority is exclusive to this factory (trusted callee).
    // slither-disable-next-line reentrancy-no-eth
    function _upgradeProxyWithErrorHandling(address proxy, bytes memory data)
        internal
        returns (bool)
    {
        address targetImplementation = proxyUpgradeTarget[proxy];
        if (targetImplementation == address(0)) {
            targetImplementation = implementationTemplate;
        }

        string memory approvalReason = _approvalFailureReason(targetImplementation);
        if (bytes(approvalReason).length != 0) {
            emit UpgradeFailed(proxy, targetImplementation, approvalReason);
            return false;
        }

        address oldImplementation = proxyImplementation[proxy];

        // Batch callers are bounded by batchUpgradeLimit; callees are factory-deployed proxies
        // and a reverting proxy is caught here instead of blocking the batch.
        // slither-disable-next-line calls-loop
        try IUpgradeableProxy(proxy).upgradeToAndCall(targetImplementation, data) {
            proxyImplementation[proxy] = targetImplementation;
            emit SpenderUpgraded(proxy, oldImplementation, targetImplementation, data);
            return true;
        } catch Panic(uint256 errorCode) {
            emit UpgradeFailed(
                proxy,
                targetImplementation,
                // Fixed prefix + decimal digits only; not a hash preimage.
                // aderyn-ignore-next-line(abi-encode-packed-hash-collision)
                string(abi.encodePacked("Panic: ", _uintToString(errorCode)))
            );
            return false;
        } catch (bytes memory lowLevelData) {
            emit UpgradeFailed(proxy, targetImplementation, _extractErrorReason(lowLevelData));
            return false;
        }
    }

    /// @dev See `_upgradeProxyWithErrorHandling` — mapping update follows successful upgrade.
    // slither-disable-next-line reentrancy-no-eth
    function _upgradeProxy(address proxy, bytes memory data) internal {
        address targetImplementation = _resolveUpgradeTarget(proxy);
        address oldImplementation = proxyImplementation[proxy];

        // upgradeSpendersPage is atomic per page by design and bounded by batchUpgradeLimit;
        // the caller-supplied cursor can step past a proxy that keeps reverting.
        // slither-disable-next-line calls-loop
        IUpgradeableProxy(proxy).upgradeToAndCall(targetImplementation, data);
        proxyImplementation[proxy] = targetImplementation;
        emit SpenderUpgraded(proxy, oldImplementation, targetImplementation, data);
    }

    function _uintToString(uint256 value) internal pure returns (string memory) {
        if (value == 0) {
            return "0";
        }

        uint256 temp = value;
        uint256 digits;

        while (temp != 0) {
            digits++;
            temp /= 10;
        }

        bytes memory buffer = new bytes(digits);

        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }

        return string(buffer);
    }

    function _extractErrorReason(bytes memory returnData) internal pure returns (string memory) {
        if (returnData.length < 4) return "Unknown low-level error";

        bytes4 errorSelector;
        /* solhint-disable no-inline-assembly */
        assembly {
            errorSelector := mload(add(returnData, 32))
        }
        /* solhint-enable no-inline-assembly */

        if (errorSelector == bytes4(0x08c379a0)) {
            bytes memory revertData = new bytes(returnData.length - 4);
            for (uint256 i = 4; i < returnData.length; i++) {
                revertData[i - 4] = returnData[i];
            }

            if (revertData.length >= 96) {
                uint256 strLength;
                /* solhint-disable no-inline-assembly */
                assembly {
                    strLength := mload(add(revertData, 64))
                }
                /* solhint-enable no-inline-assembly */

                if (strLength > 0 && strLength < 1024 && revertData.length >= 64 + strLength) {
                    bytes memory strBytes = new bytes(strLength);
                    for (uint256 i = 0; i < strLength; i++) {
                        strBytes[i] = revertData[64 + i];
                    }
                    return string(strBytes);
                }
            }
            return "Error (undecodable)";
        }

        bytes memory hexErrorSelector = new bytes(10);
        hexErrorSelector[0] = "0";
        hexErrorSelector[1] = "x";
        bytes memory hexChars = "0123456789abcdef";

        for (uint256 i = 0; i < 4; i++) {
            uint8 value = uint8(returnData[i]);
            hexErrorSelector[2 + i * 2] = hexChars[value >> 4];
            hexErrorSelector[3 + i * 2] = hexChars[value & 0x0f];
        }

        // Fixed prefix + fixed-width hex selector; not a hash preimage.
        // aderyn-ignore-next-line(abi-encode-packed-hash-collision)
        return string(abi.encodePacked("Custom error: ", string(hexErrorSelector)));
    }
}
