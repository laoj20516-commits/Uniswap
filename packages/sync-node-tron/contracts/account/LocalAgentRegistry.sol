// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TIP712} from "@openzeppelin/tron-contracts/utils/cryptography/TIP712.sol";
import {ECDSA} from "@openzeppelin/tron-contracts/utils/cryptography/ECDSA.sol";

/**
 * @title LocalAgentRegistry (TRON)
 * @notice 登记“哪个本机代理获准用原生账户 A 的私钥签哪类 TRC-20 转账”。
 * @dev 这只是一张登记表：TRON 协议层只验 A 的 secp256k1 签名，不读本合约，所以它约束不了持有密文与密码的任何人，
 *      只约束读取并遵守本表的本机代理（签名前以只读调用查 {authorizationStatus}，不是 OK 就拒签）。
 *
 *      绑定：A 指定一个控制者（通常是 SyncAccount，经 passkey / 多签授权后由它调用本合约）。A 直接调用
 *      {setController}，或签 TIP-712 `SetController` 由任何人提交 {setControllerWithSig}；controller = 0 即解绑。
 *      每次绑定、解绑及 {revokeAll} 都使 A 的 epoch 加一，旧 epoch 下的全部授权立即失效。
 *
 *      授权：只有 A 当前的控制者能 {grant}；每条授权绑定 A、代理、代币、可选收款人、单笔上限及有效期。
 *      吊销：当前控制者或 A 本人都能 {revoke} 单条授权或 {revokeAll}。授权一经吊销不能恢复。
 *
 *      本表不记录累计额度：代理的转账不经过本合约，累计用量只能由代理在本地计数。
 */
contract LocalAgentRegistry is TIP712 {
    enum Status {
        OK,
        UNKNOWN_GRANT,
        OWNER_MISMATCH,
        AGENT_MISMATCH,
        TOKEN_MISMATCH,
        RECIPIENT_MISMATCH,
        AMOUNT_EXCEEDED,
        REVOKED,
        STALE_BINDING,
        NOT_YET_VALID,
        EXPIRED
    }

    struct Grant {
        address owner;
        address controller;
        bytes32 agentId;
        address token;
        /// @dev address(0) = 任意收款人（A 自己除外）。
        address recipient;
        uint256 maxAmount;
        uint64 notBefore;
        uint64 notAfter;
        uint64 epoch;
        bool revoked;
    }

    uint8 public constant SCHEME_K1_TYPED = 1;
    uint8 public constant SCHEME_K1_TRON_MESSAGE = 2;
    uint64 public constant MAX_GRANT_DURATION = 90 days;

    bytes32 public constant SET_CONTROLLER_TYPEHASH =
        keccak256("SetController(address owner,address controller,uint256 nonce,uint256 deadline)");

    mapping(address owner => address) public controllerOf;
    mapping(address owner => uint64) public epochOf;
    mapping(address owner => uint256) public setControllerNonce;
    mapping(uint256 grantId => Grant) private _grants;
    uint256 public grantCount;

    event ControllerSet(address indexed owner, address indexed controller, uint64 epoch);
    event AllRevoked(address indexed owner, address indexed by, uint64 epoch);
    event Granted(
        uint256 indexed grantId,
        address indexed owner,
        bytes32 indexed agentId,
        address controller,
        address token,
        address recipient,
        uint256 maxAmount,
        uint64 notBefore,
        uint64 notAfter,
        uint64 epoch
    );
    event Revoked(uint256 indexed grantId, address indexed by);

    error NotController(address owner, address caller);
    error NotOwnerOrController(address caller);
    error InvalidController();
    error InvalidGrant();
    error UnknownGrant(uint256 grantId);
    error AlreadyRevoked(uint256 grantId);
    error InvalidNonce(uint256 expected, uint256 actual);
    error SignatureExpired(uint256 deadline);
    error InvalidSignature();

    constructor() TIP712("LocalAgentRegistry", "1") {}

    // ---------------------------------------------------------------- binding

    /// @notice A 直接调用：设置或更换控制者；`controller` 为 0 即解绑。
    function setController(address controller) external {
        _setController(msg.sender, controller);
    }

    /// @notice A 离线签 TIP-712 `SetController`，任何人代为提交（例如中继付能量）。
    function setControllerWithSig(
        address owner,
        address controller,
        uint256 nonce_,
        uint256 deadline,
        uint8 scheme,
        bytes calldata signature
    ) external {
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        uint256 expected = setControllerNonce[owner];
        if (nonce_ != expected) revert InvalidNonce(expected, nonce_);
        bytes32 digest = hashSetController(owner, controller, nonce_, deadline);
        if (scheme == SCHEME_K1_TRON_MESSAGE) {
            digest = keccak256(abi.encodePacked("\x19TRON Signed Message:\n32", digest));
        } else if (scheme != SCHEME_K1_TYPED) {
            revert InvalidSignature();
        }
        (address recovered, ECDSA.RecoverError error,) = ECDSA.tryRecover(digest, signature);
        if (error != ECDSA.RecoverError.NoError || recovered != owner || owner == address(0)) revert InvalidSignature();
        setControllerNonce[owner] = expected + 1;
        _setController(owner, controller);
    }

    // ---------------------------------------------------------------- grants

    function grant(
        address owner,
        bytes32 agentId,
        address token,
        address recipient,
        uint256 maxAmount,
        uint64 notBefore,
        uint64 notAfter
    ) external returns (uint256 grantId) {
        address controller = controllerOf[owner];
        if (controller == address(0) || msg.sender != controller) revert NotController(owner, msg.sender);
        if (
            agentId == bytes32(0) || token == address(0) || recipient == owner || maxAmount == 0
                || notAfter <= notBefore || notAfter <= block.timestamp || notAfter - notBefore > MAX_GRANT_DURATION
        ) revert InvalidGrant();
        uint64 epoch = epochOf[owner];
        grantId = ++grantCount;
        _grants[grantId] = Grant({
            owner: owner,
            controller: controller,
            agentId: agentId,
            token: token,
            recipient: recipient,
            maxAmount: maxAmount,
            notBefore: notBefore,
            notAfter: notAfter,
            epoch: epoch,
            revoked: false
        });
        emit Granted(grantId, owner, agentId, controller, token, recipient, maxAmount, notBefore, notAfter, epoch);
    }

    /// @notice A 本人或 A 当前的控制者吊销单条授权。
    function revoke(uint256 grantId) external {
        Grant storage g = _grants[grantId];
        if (g.owner == address(0)) revert UnknownGrant(grantId);
        _requireOwnerOrController(g.owner);
        if (g.revoked) revert AlreadyRevoked(grantId);
        g.revoked = true;
        emit Revoked(grantId, msg.sender);
    }

    /// @notice A 本人或 A 当前的控制者使 A 名下全部授权失效，绑定关系保留。
    function revokeAll(address owner) external {
        _requireOwnerOrController(owner);
        uint64 epoch = ++epochOf[owner];
        emit AllRevoked(owner, msg.sender, epoch);
    }

    // ---------------------------------------------------------------- views

    /// @notice 代理签名前调用：除 OK 以外的任何结果都必须拒签。
    function authorizationStatus(uint256 grantId, address owner, bytes32 agentId, address token, address recipient, uint256 amount)
        public
        view
        returns (Status)
    {
        Grant storage g = _grants[grantId];
        if (g.owner == address(0)) return Status.UNKNOWN_GRANT;
        if (g.owner != owner) return Status.OWNER_MISMATCH;
        if (g.agentId != agentId) return Status.AGENT_MISMATCH;
        if (g.token != token) return Status.TOKEN_MISMATCH;
        if (recipient == address(0) || recipient == owner || (g.recipient != address(0) && g.recipient != recipient)) {
            return Status.RECIPIENT_MISMATCH;
        }
        if (amount == 0 || amount > g.maxAmount) return Status.AMOUNT_EXCEEDED;
        if (g.revoked) return Status.REVOKED;
        if (g.epoch != epochOf[owner]) return Status.STALE_BINDING;
        if (block.timestamp < g.notBefore) return Status.NOT_YET_VALID;
        if (block.timestamp >= g.notAfter) return Status.EXPIRED;
        return Status.OK;
    }

    function isAuthorized(uint256 grantId, address owner, bytes32 agentId, address token, address recipient, uint256 amount)
        external
        view
        returns (bool)
    {
        return authorizationStatus(grantId, owner, agentId, token, recipient, amount) == Status.OK;
    }

    function getGrant(uint256 grantId) external view returns (Grant memory) {
        return _grants[grantId];
    }

    function hashSetController(address owner, address controller, uint256 nonce_, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(SET_CONTROLLER_TYPEHASH, owner, controller, nonce_, deadline)));
    }

    function version() external pure returns (string memory) {
        return "LocalAgentRegistry v1-TRON";
    }

    // ---------------------------------------------------------------- internals

    function _setController(address owner, address controller) private {
        if (controller == owner) revert InvalidController();
        controllerOf[owner] = controller;
        uint64 epoch = ++epochOf[owner];
        emit ControllerSet(owner, controller, epoch);
    }

    function _requireOwnerOrController(address owner) private view {
        if (msg.sender != owner && (controllerOf[owner] == address(0) || msg.sender != controllerOf[owner])) {
            revert NotOwnerOrController(msg.sender);
        }
    }
}
