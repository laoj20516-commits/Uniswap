// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TRC1967Proxy} from "@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol";
import {AccessControl} from "@openzeppelin/tron-contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/tron-contracts/utils/ReentrancyGuard.sol";
import {Create2} from "@openzeppelin/tron-contracts/utils/Create2.sol";

interface IUpgradeableProxy {
    function upgradeToAndCall(address newImplementation, bytes calldata data) external payable;
}

/**
 * @title SyncNodeFactory (TRON)
 * @notice 同步节点工厂：创建/注册节点、审批实现、升级与 ops 索引。
 * @dev 移植自 Data-Sync-Utils- contracts/factory/SyncNodeFactory.sol。TRON 差异：
 *      - 代理为 OpenZeppelin TRON 的 TRC1967Proxy（实现槽与 ERC-1967 相同）；
 *      - CREATE2 地址按 TIP-26 的 0x41 前缀计算（EVM 为 0xff），部署后要求实际地址等于预测地址，
 *        前缀或 initcode 不一致时整笔回滚，而不是把错误地址登记进索引。
 */
contract SyncNodeFactory is AccessControl, ReentrancyGuard {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    bytes32 private constant _IMPLEMENTATION_UUID =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    uint96 public constant ABSOLUTE_MAX_BATCH_SIZE = 100;

    struct ImplementationInfo {
        bool approved;
        uint64 version;
        bytes32 codeHash;
    }

    address public implementationTemplate;
    address[] public spenders;
    mapping(address => address[]) public opsToSpenders;
    mapping(address => uint256) private proxyIndex;
    mapping(address => address) public proxyToOps;
    mapping(address => address) public userToSpender;
    mapping(address => bool) public isRegistered;
    uint96 public batchUpgradeLimit;
    mapping(address => address) public proxyUpgradeTarget;
    mapping(address => ImplementationInfo) public implementations;
    mapping(address => address) public proxyImplementation;
    mapping(address => uint256) public spenderNonces;

    event SpenderCreated(address indexed owner, address indexed spender);
    event SpenderUpgraded(
        address indexed proxy, address indexed oldImplementation, address indexed newImplementation, bytes data
    );
    event UpgradeFailed(address indexed proxy, address indexed targetImplementation, string reason);
    event OpsSynced(address indexed oldOps, address indexed newOps, address indexed proxy);
    event OpsMappingOverwritten(address indexed newOps, address indexed existingProxy, address indexed newProxy);
    event BatchOperationStarted(uint256 totalSpenders);
    event BatchOperationCompleted(uint256 total, uint256 success, uint256 failed);
    event ImplementationTemplateChanged(address indexed oldImpl, address indexed newImpl);
    event ProxyUpgradeTargetSet(address indexed proxy, address indexed oldTarget, address indexed newTarget);
    event UpgradePageProcessed(
        uint256 indexed cursor, uint256 indexed nextCursor, uint256 totalSpenders, uint256 processed
    );
    event ImplementationApproved(address indexed implementation, uint64 version, bytes32 codeHash);
    event ImplementationRevoked(address indexed implementation);

    error InvalidOpsUpdate(address proxy, address expectedOps, address suppliedOldOps);
    error OpsIndexCorrupted(address proxy, address ops);
    error InvalidUpgradeCursor(uint256 cursor, uint256 totalSpenders);
    error InvalidUpgradePageSize(uint256 pageSize, uint256 maximum);
    error ImplementationNotApproved(address implementation);
    error SpenderAddressMismatch(address predicted, address deployed);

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

    function approveImplementation(address implementation, uint64 version) external onlyRole(ADMIN_ROLE) {
        require(version > 0, "Invalid version");
        _approveImplementation(implementation, version);
    }

    function revokeImplementation(address implementation) external onlyRole(ADMIN_ROLE) {
        require(implementation != address(0), "Invalid implementation");
        delete implementations[implementation];
        emit ImplementationRevoked(implementation);
    }

    function setImplementationTemplate(address _implementationTemplate) external onlyRole(ADMIN_ROLE) {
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
     * @notice 预测下一次 createSpender(owner) 部署出的节点地址（TVM CREATE2，0x41 前缀）
     * @dev 返回 20 字节地址；TRON Base58 形式为 0x41‖地址 的 Base58Check。
     */
    function predictSpenderAddress(address owner) external view returns (address) {
        require(owner != address(0), "Invalid owner address");
        return _computeSpenderAddress(_spenderSalt(owner, spenderNonces[owner]), keccak256(_spenderInitCode(owner)));
    }

    function createSpender(address owner) external nonReentrant onlyRole(ADMIN_ROLE) returns (address spender) {
        require(owner != address(0), "Invalid owner address");
        _requireApproved(implementationTemplate);

        bytes memory initCode = _spenderInitCode(owner);
        bytes32 salt = _spenderSalt(owner, spenderNonces[owner]);
        spender = _computeSpenderAddress(salt, keccak256(initCode));

        spenderNonces[owner] += 1;
        spenders.push(spender);
        isRegistered[spender] = true;
        proxyImplementation[spender] = implementationTemplate;

        opsToSpenders[owner].push(spender);
        proxyIndex[spender] = opsToSpenders[owner].length;
        proxyToOps[spender] = owner;

        address existingProxy = userToSpender[owner];
        if (existingProxy != address(0) && existingProxy != spender) {
            emit OpsMappingOverwritten(owner, existingProxy, spender);
        }
        userToSpender[owner] = spender;

        emit SpenderCreated(owner, spender);

        address deployed = Create2.deploy(0, salt, initCode);
        if (deployed != spender) revert SpenderAddressMismatch(spender, deployed);
        return spender;
    }

    function updateBatchLimit(uint96 newLimit) external onlyRole(ADMIN_ROLE) {
        require(newLimit > 0 && newLimit <= ABSOLUTE_MAX_BATCH_SIZE, "Invalid batch size");
        batchUpgradeLimit = newLimit;
    }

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
                (startIdx + batchUpgradeLimit > totalSpenders) ? totalSpenders : startIdx + batchUpgradeLimit;

            address[] memory page = new address[](endIdx - startIdx);
            for (uint256 j = startIdx; j < endIdx;) {
                page[j - startIdx] = spenders[j];
                unchecked {
                    ++j;
                }
            }

            (uint256 success, uint256 failed) = _batchUpgradeInternal(page, "");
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
        if (candidate == address(0) || !isRegistered[candidate] || proxyToOps[candidate] != opsAccount) {
            address[] storage listed = opsToSpenders[opsAccount];
            userToSpender[opsAccount] = listed.length == 0 ? address(0) : listed[listed.length - 1];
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

    function getImplementationInfo(address implementation)
        external
        view
        returns (bool approved, uint64 version, bytes32 codeHash)
    {
        ImplementationInfo memory info = implementations[implementation];
        return (info.approved, info.version, info.codeHash);
    }

    function getProxyImplementation(address proxy) external view returns (address) {
        require(isRegistered[proxy], "Proxy not registered");
        return proxyImplementation[proxy];
    }

    function latestSpenderByOps(address opsAccount) external view returns (address) {
        return userToSpender[opsAccount];
    }

    /// @dev TVM CREATE2（0x41）。仅 EVM 测试替身可覆盖为 0xff；生产部署不得覆盖。
    function _computeSpenderAddress(bytes32 salt, bytes32 initCodeHash) internal view virtual returns (address) {
        return Create2.computeAddress(salt, initCodeHash);
    }

    function _spenderSalt(address owner, uint256 nonce) internal pure returns (bytes32) {
        return keccak256(abi.encode(owner, nonce));
    }

    function _spenderInitCode(address owner) internal view returns (bytes memory) {
        bytes memory initData = abi.encodeWithSignature("initialize(address,address)", owner, address(this));
        return bytes.concat(type(TRC1967Proxy).creationCode, abi.encode(implementationTemplate, initData));
    }

    function _approveImplementation(address implementation, uint64 version) internal {
        require(implementation != address(0), "Invalid implementation");

        _checkImplementationUuid(implementation);

        bytes32 codeHash = implementation.codehash;

        ImplementationInfo memory previous = implementations[implementation];
        if (previous.approved) {
            require(version > previous.version, "Version must increase");
        }

        implementations[implementation] = ImplementationInfo({approved: true, version: version, codeHash: codeHash});

        emit ImplementationApproved(implementation, version, codeHash);
    }

    function _requireApproved(address implementation) internal view {
        ImplementationInfo memory info = implementations[implementation];

        if (!info.approved) {
            revert ImplementationNotApproved(implementation);
        }

        require(implementation.code.length > 0, "Implementation has no code");
        require(implementation.codehash == info.codeHash, "Implementation code hash changed");
    }

    function _approvalFailureReason(address implementation) internal view returns (string memory) {
        ImplementationInfo memory info = implementations[implementation];
        if (!info.approved) {
            return "Implementation not approved";
        }
        if (implementation.code.length == 0) {
            return "Implementation has no code";
        }
        if (implementation.codehash != info.codeHash) {
            return "Implementation code hash changed";
        }
        return "";
    }

    function _checkImplementationUuid(address implementation) internal view {
        require(implementation.code.length > 0, "Implementation has no code");

        (bool success, bytes memory result) = implementation.staticcall(abi.encodeWithSignature("proxiableUUID()"));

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
        for (uint256 i = 0; i < proxyAddresses.length; i++) {
            address proxy = proxyAddresses[i];

            if (!isRegistered[proxy]) {
                failed++;
                emit UpgradeFailed(proxy, address(0), "Proxy not registered");
                continue;
            }

            if (_upgradeProxyWithErrorHandling(proxy, data)) {
                success++;
            } else {
                failed++;
            }
        }
    }

    function _upgradeProxyWithErrorHandling(address proxy, bytes memory data) internal returns (bool) {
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

        try IUpgradeableProxy(proxy).upgradeToAndCall(targetImplementation, data) {
            proxyImplementation[proxy] = targetImplementation;
            emit SpenderUpgraded(proxy, oldImplementation, targetImplementation, data);
            return true;
        } catch Panic(uint256 errorCode) {
            emit UpgradeFailed(
                proxy, targetImplementation, string(abi.encodePacked("Panic: ", _uintToString(errorCode)))
            );
            return false;
        } catch (bytes memory lowLevelData) {
            emit UpgradeFailed(proxy, targetImplementation, _extractErrorReason(lowLevelData));
            return false;
        }
    }

    function _upgradeProxy(address proxy, bytes memory data) internal {
        address targetImplementation = _resolveUpgradeTarget(proxy);
        address oldImplementation = proxyImplementation[proxy];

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

        bytes4 errorSelector = bytes4(returnData);

        if (errorSelector == bytes4(0x08c379a0)) {
            if (returnData.length >= 4 + 96) {
                bytes memory revertData = new bytes(returnData.length - 4);
                for (uint256 i = 4; i < returnData.length; i++) {
                    revertData[i - 4] = returnData[i];
                }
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

        return string(abi.encodePacked("Custom error: ", string(hexErrorSelector)));
    }
}
