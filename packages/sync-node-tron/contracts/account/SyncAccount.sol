// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Initializable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/tron-contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {TIP712Upgradeable} from "@openzeppelin/tron-contracts-upgradeable/utils/cryptography/TIP712Upgradeable.sol";
import {ECDSA} from "@openzeppelin/tron-contracts/utils/cryptography/ECDSA.sol";
import {P256} from "@openzeppelin/tron-contracts/utils/cryptography/P256.sol";
import {WebAuthn} from "@openzeppelin/tron-contracts/utils/cryptography/WebAuthn.sol";
import {P256Native} from "./P256Native.sol";

/**
 * @title SyncAccount (TRON)
 * @notice TRON 上的原子批量执行账户：一次调用内串行执行多笔合约调用并做链上后置校验，任一失败整笔回滚。
 * @dev TRON 一笔交易只有一个合约调用，且没有 EIP-7702 / ERC-4337，原生账户权限（TIP-16/105）只决定
 *      谁能替账户签交易、不能让地址带代码执行。原子性因此落在本合约账户地址上，而不是用户 EOA 地址。
 *
 *      授权模型：加权签名人（secp256k1 地址 / secp256r1 passkey），累计权重 ≥ threshold 才能执行。
 *      - EOA 直接调用 {execute}：调用者自身权重须 ≥ threshold（钱包确认交易即为明确批准）；
 *      - 任何人提交 {executeWithSignatures}：TIP-712 `Execute` 签名合计权重 ≥ threshold，顺序 nonce 防重放；
 *      - {isValidSignature}（TRC-1271）：同一组签名人对 `SyncAccountMessage(hash)` 签名，供 Permit2 等校验。
 *      签名人增删、阈值、UUPS 升级只能由账户自己调用（即经过上面任一授权路径的批量调用）。
 *
 *      WebAuthn 策略（v1.1）：P256 签名人可配置 rpIdHash 与最多 {MAX_WEBAUTHN_ORIGINS} 个 origin 哈希。
 *      有策略 → 只接受 WebAuthn 断言（rpIdHash、origin 取自账户存储，见 {P256Native-verifyWebAuthn}）；
 *      无策略 → 只接受原始 P256 签名。设置、清除策略都会切换该签名人的方案，只能经 onlySelf 并发出事件。
 *
 *      初始化版本：v1 实现用 `initializer`（版本 1）。本实现的两个初始化入口要求版本 0 并写入版本 2；
 *      {migrateWebAuthnPolicies} 只接受版本 1（v1 账户在 upgradeToAndCall 中原子迁移）并写入版本 2。
 *      版本检查在 `reinitializer` 之前执行。
 *
 *      存储使用 ERC-7201 命名空间，升级实现不得改动 {AccountStorage} 已有字段顺序，只能在末尾追加。
 */
contract SyncAccount is Initializable, UUPSUpgradeable, TIP712Upgradeable {
    enum SignerKind {
        None,
        K1,
        P256
    }

    struct SignerInit {
        SignerKind kind;
        address k1;
        bytes32 qx;
        bytes32 qy;
        uint64 weight;
    }

    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    struct Check {
        address target;
        bytes data;
        bytes32 resultHash;
    }

    struct Signature {
        uint8 scheme;
        bytes32 signerId;
        bytes data;
    }

    struct P256Key {
        bytes32 qx;
        bytes32 qy;
    }

    /// @dev `originHashes` are keccak256(bytes(origin)) of the exact serialized origin, e.g. "https://wallet.example.com".
    struct WebAuthnPolicyInit {
        bytes32 signerId;
        bytes32 rpIdHash;
        bytes32[] originHashes;
    }

    /// @dev `originCount > 0` is what marks a signer as WebAuthn-only.
    struct WebAuthnPolicy {
        uint8 originCount;
        bytes32 rpIdHash;
        bytes32[4] originHashes;
    }

    /// @custom:storage-location erc7201:syncnode.storage.SyncAccount
    struct AccountStorage {
        mapping(bytes32 => SignerKind) kinds;
        mapping(bytes32 => uint64) weights;
        mapping(bytes32 => P256Key) p256Keys;
        bytes32[] signerIds;
        mapping(bytes32 => uint256) signerIndex;
        uint64 threshold;
        uint64 totalWeight;
        uint256 nonce;
        // v1.1
        mapping(bytes32 => WebAuthnPolicy) webAuthnPolicies;
    }

    // keccak256(abi.encode(uint256(keccak256("syncnode.storage.SyncAccount")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant ACCOUNT_STORAGE = 0x3df725e012769953860104f3fa573e752c3aa2b777119920e7c8e2ac4f8b9100;

    /// @dev 签名方案：TIP-712 摘要直签（TronLink `_signTypedData`）、TRON 个人消息（`signMessageV2` 签 32 字节摘要）、
    ///      secp256r1 原始签名、WebAuthn 断言（passkey，要求 UP+UV）。
    uint8 public constant SCHEME_K1_TYPED = 1;
    uint8 public constant SCHEME_K1_TRON_MESSAGE = 2;
    uint8 public constant SCHEME_P256 = 3;
    uint8 public constant SCHEME_WEBAUTHN = 4;

    uint256 public constant MAX_SIGNERS = 16;
    uint256 public constant MAX_CALLS = 16;
    uint256 public constant MAX_CHECKS = 16;
    uint256 public constant MAX_WEBAUTHN_ORIGINS = 4;

    uint64 private constant V1_INITIALIZED_VERSION = 1;
    uint64 private constant INITIALIZED_VERSION = 2;
    bytes32 private constant EMPTY_ORIGIN_HASH = keccak256("");

    bytes32 public constant CALL_TYPEHASH = keccak256("Call(address target,uint256 value,bytes data)");
    bytes32 public constant CHECK_TYPEHASH = keccak256("Check(address target,bytes data,bytes32 resultHash)");
    bytes32 public constant EXECUTE_TYPEHASH = keccak256(
        "Execute(Call[] calls,Check[] checks,uint256 nonce,uint256 deadline)Call(address target,uint256 value,bytes data)Check(address target,bytes data,bytes32 resultHash)"
    );
    bytes32 public constant MESSAGE_TYPEHASH = keccak256("SyncAccountMessage(bytes32 hash)");

    bytes4 private constant TRC1271_MAGIC = 0x1626ba7e;
    uint256 private constant DIRECT_NONCE = type(uint256).max;

    address public immutable factory;

    event SignerAdded(bytes32 indexed signerId, SignerKind kind, uint64 weight);
    event SignerRemoved(bytes32 indexed signerId);
    event ThresholdChanged(uint64 oldThreshold, uint64 newThreshold);
    event WebAuthnPolicySet(bytes32 indexed signerId, bytes32 rpIdHash, bytes32[] originHashes);
    event WebAuthnPolicyCleared(bytes32 indexed signerId);
    event Executed(
        bytes32 indexed callsHash, bytes32 indexed checksHash, uint256 nonce, address indexed submitter, uint256 weight
    );

    error OnlyFactory();
    error OnlySelf();
    error InvalidSigner(uint256 index);
    error DuplicateSigner(bytes32 signerId);
    error UnknownSigner(bytes32 signerId);
    error TooManySigners();
    error InvalidThreshold(uint64 threshold, uint64 totalWeight);
    error InsufficientWeight(uint256 weight, uint64 threshold);
    error SignaturesNotSorted(uint256 index);
    error InvalidSignature(uint256 index);
    error InvalidNonce(uint256 expected, uint256 actual);
    error SignatureExpired(uint256 deadline);
    error TooManyOperations();
    error InvalidCallTarget(uint256 index);
    error CallFailed(uint256 index, bytes reason);
    error CheckFailed(uint256 index, bytes32 actualHash);
    error InvalidWebAuthnPolicy(uint256 index);
    error NoWebAuthnPolicy(bytes32 signerId);
    error UnexpectedInitializedVersion(uint64 expected, uint64 actual);

    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelf();
        _;
    }

    /// @dev Listed before `reinitializer`, so a wrong starting version reverts with this error, not InvalidInitialization.
    modifier whenInitializedVersion(uint64 expected) {
        uint64 actual = _getInitializedVersion();
        if (actual != expected) revert UnexpectedInitializedVersion(expected, actual);
        _;
    }

    modifier onlyFactory() {
        if (msg.sender != factory) revert OnlyFactory();
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address factory_) {
        factory = factory_;
        _disableInitializers();
    }

    receive() external payable {}

    function initialize(SignerInit[] calldata signers, uint64 threshold_)
        external
        onlyFactory
        whenInitializedVersion(0)
        reinitializer(INITIALIZED_VERSION)
    {
        _initializeAccount(signers, threshold_);
    }

    /// @notice 带 WebAuthn 策略的初始化；策略进入代理 initcode，因而参与 CREATE2 地址计算。
    function initializeWithWebAuthn(
        SignerInit[] calldata signers,
        uint64 threshold_,
        WebAuthnPolicyInit[] calldata policies
    ) external onlyFactory whenInitializedVersion(0) reinitializer(INITIALIZED_VERSION) {
        _initializeAccount(signers, threshold_);
        _setWebAuthnPolicies(policies);
    }

    /// @notice v1 账户升级时在同一笔 upgradeToAndCall 中写入策略；只接受初始化版本 1，执行一次。
    function migrateWebAuthnPolicies(WebAuthnPolicyInit[] calldata policies)
        external
        onlySelf
        whenInitializedVersion(V1_INITIALIZED_VERSION)
        reinitializer(INITIALIZED_VERSION)
    {
        _setWebAuthnPolicies(policies);
    }

    function version() external pure virtual returns (string memory) {
        return "SyncAccount v1.1-TRON (weighted K1/P256, TIP-7951, WebAuthn origin policy)";
    }

    // ---------------------------------------------------------------- execution

    /// @notice 签名人 EOA 直接调用；调用者权重须 ≥ threshold。
    function execute(Call[] calldata calls, Check[] calldata checks) external payable returns (bytes[] memory) {
        uint256 weight = _k1Weight(msg.sender);
        uint64 threshold_ = _s().threshold;
        if (weight < threshold_) revert InsufficientWeight(weight, threshold_);
        return _run(calls, checks, DIRECT_NONCE, weight);
    }

    /// @notice 工厂在同一笔交易里部署并执行时使用；`authorizer` 恒为工厂的 msg.sender。
    function executeFromFactory(address authorizer, Call[] calldata calls, Check[] calldata checks)
        external
        payable
        onlyFactory
        returns (bytes[] memory)
    {
        uint256 weight = _k1Weight(authorizer);
        uint64 threshold_ = _s().threshold;
        if (weight < threshold_) revert InsufficientWeight(weight, threshold_);
        return _run(calls, checks, DIRECT_NONCE, weight);
    }

    /// @notice 任何人可提交；签名按 signerId 严格递增排列，合计权重 ≥ threshold。
    function executeWithSignatures(
        Call[] calldata calls,
        Check[] calldata checks,
        uint256 nonce_,
        uint256 deadline,
        Signature[] memory signatures
    ) external returns (bytes[] memory) {
        AccountStorage storage $ = _s();
        if (nonce_ != $.nonce) revert InvalidNonce($.nonce, nonce_);
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        bytes32 digest = hashExecute(calls, checks, nonce_, deadline);
        uint256 weight = _verifySignatures(digest, signatures);
        if (weight < $.threshold) revert InsufficientWeight(weight, $.threshold);
        $.nonce = nonce_ + 1;
        return _run(calls, checks, nonce_, weight);
    }

    /// @notice TRC-1271：`signature` 为 abi.encode(Signature[])，签的是本账户域下的 `SyncAccountMessage(hash)`。
    ///         编码错误或任一签名无效时返回 0xffffffff，不回滚。
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(MESSAGE_TYPEHASH, hash)));
        try this.signatureWeight(digest, signature) returns (uint256 weight) {
            return weight >= _s().threshold ? TRC1271_MAGIC : bytes4(0xffffffff);
        } catch {
            return bytes4(0xffffffff);
        }
    }

    /// @notice 解码 abi.encode(Signature[]) 并返回对 `digest` 的有效签名合计权重；任一签名无效即回滚。
    function signatureWeight(bytes32 digest, bytes calldata signature) external view returns (uint256) {
        return _verifySignatures(digest, abi.decode(signature, (Signature[])));
    }

    // ---------------------------------------------------------------- self-administration

    function addSigner(SignerInit calldata signer) external onlySelf {
        if (_s().signerIds.length >= MAX_SIGNERS) revert TooManySigners();
        _addSigner(signer, 0);
    }

    function removeSigner(bytes32 signerId) external onlySelf {
        AccountStorage storage $ = _s();
        uint256 index = $.signerIndex[signerId];
        if (index == 0) revert UnknownSigner(signerId);
        uint64 weight = $.weights[signerId];
        if ($.totalWeight - weight < $.threshold) revert InvalidThreshold($.threshold, $.totalWeight - weight);

        bytes32 last = $.signerIds[$.signerIds.length - 1];
        $.signerIds[index - 1] = last;
        $.signerIndex[last] = index;
        $.signerIds.pop();
        delete $.signerIndex[signerId];
        delete $.kinds[signerId];
        delete $.weights[signerId];
        delete $.p256Keys[signerId];
        if ($.webAuthnPolicies[signerId].originCount != 0) {
            delete $.webAuthnPolicies[signerId];
            emit WebAuthnPolicyCleared(signerId);
        }
        $.totalWeight -= weight;
        emit SignerRemoved(signerId);
    }

    function setThreshold(uint64 threshold_) external onlySelf {
        _setThreshold(threshold_);
    }

    /// @notice 设置或替换策略（例如更换域名）；未配置的签名人由此从原始 P256 切换为只用 WebAuthn。
    function setWebAuthnPolicies(WebAuthnPolicyInit[] calldata policies) external onlySelf {
        _setWebAuthnPolicies(policies);
    }

    /// @notice 清除策略会让该签名人重新只接受原始 P256 签名（方案切换）。
    function clearWebAuthnPolicy(bytes32 signerId) external onlySelf {
        AccountStorage storage $ = _s();
        if ($.webAuthnPolicies[signerId].originCount == 0) revert NoWebAuthnPolicy(signerId);
        delete $.webAuthnPolicies[signerId];
        emit WebAuthnPolicyCleared(signerId);
    }

    function _authorizeUpgrade(address) internal view override onlySelf {}

    // ---------------------------------------------------------------- views

    function nonce() external view returns (uint256) {
        return _s().nonce;
    }

    function threshold() external view returns (uint64) {
        return _s().threshold;
    }

    function totalWeight() external view returns (uint64) {
        return _s().totalWeight;
    }

    function signerWeight(bytes32 signerId) external view returns (uint64) {
        return _s().weights[signerId];
    }

    function p256Key(bytes32 signerId) external view returns (bytes32 qx, bytes32 qy) {
        P256Key storage key = _s().p256Keys[signerId];
        return (key.qx, key.qy);
    }

    /// @notice 空 `originHashes` 表示未配置（该签名人只接受原始 P256）。
    function webAuthnPolicy(bytes32 signerId) external view returns (bytes32 rpIdHash, bytes32[] memory originHashes) {
        WebAuthnPolicy storage policy = _s().webAuthnPolicies[signerId];
        return (policy.rpIdHash, _originHashes(policy));
    }

    function initializedVersion() external view returns (uint64) {
        return _getInitializedVersion();
    }

    function getSigners() external view returns (bytes32[] memory ids, SignerKind[] memory kinds, uint64[] memory weights) {
        AccountStorage storage $ = _s();
        ids = $.signerIds;
        kinds = new SignerKind[](ids.length);
        weights = new uint64[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            kinds[i] = $.kinds[ids[i]];
            weights[i] = $.weights[ids[i]];
        }
    }

    function k1SignerId(address signer) public pure returns (bytes32) {
        return bytes32(uint256(uint160(signer)));
    }

    function p256SignerId(bytes32 qx, bytes32 qy) public pure returns (bytes32) {
        return keccak256(abi.encode(qx, qy));
    }

    function hashExecute(Call[] calldata calls, Check[] calldata checks, uint256 nonce_, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(EXECUTE_TYPEHASH, _hashCalls(calls), _hashChecks(checks), nonce_, deadline))
        );
    }

    function hashMessage(bytes32 hash) external view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(MESSAGE_TYPEHASH, hash)));
    }

    // ---------------------------------------------------------------- internals

    function _run(Call[] calldata calls, Check[] calldata checks, uint256 nonce_, uint256 weight)
        private
        returns (bytes[] memory results)
    {
        if (calls.length == 0 || calls.length > MAX_CALLS || checks.length > MAX_CHECKS) revert TooManyOperations();
        results = new bytes[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            Call calldata c = calls[i];
            if (c.target == address(0)) revert InvalidCallTarget(i);
            (bool ok, bytes memory ret) = c.target.call{value: c.value}(c.data);
            if (!ok) revert CallFailed(i, ret);
            results[i] = ret;
        }
        for (uint256 i = 0; i < checks.length; i++) {
            Check calldata k = checks[i];
            (bool ok, bytes memory ret) = k.target.staticcall(k.data);
            bytes32 actual = ok ? keccak256(ret) : bytes32(0);
            if (!ok || actual != k.resultHash) revert CheckFailed(i, actual);
        }
        emit Executed(_hashCalls(calls), _hashChecks(checks), nonce_, msg.sender, weight);
    }

    function _verifySignatures(bytes32 digest, Signature[] memory signatures) private view returns (uint256 weight) {
        AccountStorage storage $ = _s();
        bytes32 previous;
        for (uint256 i = 0; i < signatures.length; i++) {
            Signature memory sig = signatures[i];
            if (i > 0 && sig.signerId <= previous) revert SignaturesNotSorted(i);
            previous = sig.signerId;
            if ($.weights[sig.signerId] == 0) revert UnknownSigner(sig.signerId);
            if (!_checkSignature($, digest, sig.scheme, sig.signerId, sig.data)) revert InvalidSignature(i);
            weight += $.weights[sig.signerId];
        }
    }

    function _checkSignature(
        AccountStorage storage $,
        bytes32 digest,
        uint8 scheme,
        bytes32 signerId,
        bytes memory data
    ) private view returns (bool) {
        SignerKind kind = $.kinds[signerId];
        if (scheme == SCHEME_K1_TYPED || scheme == SCHEME_K1_TRON_MESSAGE) {
            if (kind != SignerKind.K1) return false;
            bytes32 hash = scheme == SCHEME_K1_TYPED
                ? digest
                : keccak256(abi.encodePacked("\x19TRON Signed Message:\n32", digest));
            (address recovered, ECDSA.RecoverError error,) = ECDSA.tryRecover(hash, data);
            return error == ECDSA.RecoverError.NoError && k1SignerId(recovered) == signerId;
        }
        if (kind != SignerKind.P256) return false;
        P256Key storage key = $.p256Keys[signerId];
        WebAuthnPolicy storage policy = $.webAuthnPolicies[signerId];
        if (scheme == SCHEME_P256) {
            if (policy.originCount != 0 || data.length != 64) return false;
            (bytes32 r, bytes32 s) = abi.decode(data, (bytes32, bytes32));
            return P256Native.verify(digest, r, s, key.qx, key.qy);
        }
        if (scheme == SCHEME_WEBAUTHN) {
            if (policy.originCount == 0) return false;
            WebAuthn.WebAuthnAuth memory auth = abi.decode(data, (WebAuthn.WebAuthnAuth));
            return P256Native.verifyWebAuthn(digest, auth, key.qx, key.qy, policy.rpIdHash, _originHashes(policy));
        }
        return false;
    }

    function _initializeAccount(SignerInit[] calldata signers, uint64 threshold_) private {
        __TIP712_init("SyncAccount", "1");
        if (signers.length == 0 || signers.length > MAX_SIGNERS) revert TooManySigners();
        for (uint256 i = 0; i < signers.length; i++) {
            _addSigner(signers[i], i);
        }
        _setThreshold(threshold_);
    }

    /// @dev Each entry targets a registered P256 signer once per call, with a non-zero rpIdHash and
    ///      1..MAX_WEBAUTHN_ORIGINS distinct origin hashes, none of them zero or keccak256("").
    function _setWebAuthnPolicies(WebAuthnPolicyInit[] calldata policies) private {
        AccountStorage storage $ = _s();
        if (policies.length > MAX_SIGNERS) revert InvalidWebAuthnPolicy(MAX_SIGNERS);
        for (uint256 i = 0; i < policies.length; i++) {
            WebAuthnPolicyInit calldata p = policies[i];
            bytes32[] calldata origins = p.originHashes;
            if ($.kinds[p.signerId] != SignerKind.P256 || p.rpIdHash == bytes32(0)) revert InvalidWebAuthnPolicy(i);
            if (origins.length == 0 || origins.length > MAX_WEBAUTHN_ORIGINS) revert InvalidWebAuthnPolicy(i);
            for (uint256 j = 0; j < i; j++) {
                if (policies[j].signerId == p.signerId) revert InvalidWebAuthnPolicy(i);
            }
            WebAuthnPolicy storage policy = $.webAuthnPolicies[p.signerId];
            for (uint256 j = 0; j < origins.length; j++) {
                if (origins[j] == bytes32(0) || origins[j] == EMPTY_ORIGIN_HASH) revert InvalidWebAuthnPolicy(i);
                for (uint256 k = 0; k < j; k++) {
                    if (origins[k] == origins[j]) revert InvalidWebAuthnPolicy(i);
                }
                policy.originHashes[j] = origins[j];
            }
            for (uint256 j = origins.length; j < MAX_WEBAUTHN_ORIGINS; j++) {
                delete policy.originHashes[j];
            }
            policy.originCount = uint8(origins.length);
            policy.rpIdHash = p.rpIdHash;
            emit WebAuthnPolicySet(p.signerId, p.rpIdHash, origins);
        }
    }

    function _originHashes(WebAuthnPolicy storage policy) private view returns (bytes32[] memory origins) {
        origins = new bytes32[](policy.originCount);
        for (uint256 i = 0; i < origins.length; i++) {
            origins[i] = policy.originHashes[i];
        }
    }

    function _k1Weight(address signer) private view returns (uint256) {
        AccountStorage storage $ = _s();
        bytes32 id = k1SignerId(signer);
        return $.kinds[id] == SignerKind.K1 ? $.weights[id] : 0;
    }

    function _addSigner(SignerInit calldata signer, uint256 index) private {
        AccountStorage storage $ = _s();
        if (signer.weight == 0) revert InvalidSigner(index);
        bytes32 id;
        if (signer.kind == SignerKind.K1) {
            if (signer.k1 == address(0) || signer.qx != 0 || signer.qy != 0) revert InvalidSigner(index);
            id = k1SignerId(signer.k1);
        } else if (signer.kind == SignerKind.P256) {
            if (signer.k1 != address(0) || !P256.isValidPublicKey(signer.qx, signer.qy)) {
                revert InvalidSigner(index);
            }
            id = p256SignerId(signer.qx, signer.qy);
            $.p256Keys[id] = P256Key(signer.qx, signer.qy);
        } else {
            revert InvalidSigner(index);
        }
        if ($.signerIndex[id] != 0) revert DuplicateSigner(id);
        $.kinds[id] = signer.kind;
        $.weights[id] = signer.weight;
        $.signerIds.push(id);
        $.signerIndex[id] = $.signerIds.length;
        $.totalWeight += signer.weight;
        emit SignerAdded(id, signer.kind, signer.weight);
    }

    function _setThreshold(uint64 threshold_) private {
        AccountStorage storage $ = _s();
        if (threshold_ == 0 || threshold_ > $.totalWeight) revert InvalidThreshold(threshold_, $.totalWeight);
        emit ThresholdChanged($.threshold, threshold_);
        $.threshold = threshold_;
    }

    function _hashCalls(Call[] calldata calls) private pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            hashes[i] = keccak256(abi.encode(CALL_TYPEHASH, calls[i].target, calls[i].value, keccak256(calls[i].data)));
        }
        return keccak256(abi.encodePacked(hashes));
    }

    function _hashChecks(Check[] calldata checks) private pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](checks.length);
        for (uint256 i = 0; i < checks.length; i++) {
            hashes[i] =
                keccak256(abi.encode(CHECK_TYPEHASH, checks[i].target, keccak256(checks[i].data), checks[i].resultHash));
        }
        return keccak256(abi.encodePacked(hashes));
    }

    function _s() private pure returns (AccountStorage storage $) {
        assembly {
            $.slot := ACCOUNT_STORAGE
        }
    }
}
