// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAllowanceTransfer} from "../interfaces/IAllowanceTransfer.sol";
import {Level3PolicyTypes} from "./Level3PolicyTypes.sol";

interface IERC20Minimal {
    function allowance(address owner, address spender) external view returns (uint256);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/**
 * @title Level3PolicySpender
 * @notice Non-upgradeable, one-deployment-one-policy spender for Level 3 V6.2.
 *         `activateByOwner` only flips activation after verifying existing allowances;
 *         it never calls approve/permit/transfer. Pull requires STANDING mode + operator,
 *         or PER_OPERATION mode + owner-signed Operation (EOA / ERC-1271).
 */
contract Level3PolicySpender {
    using Level3PolicyTypes for Level3PolicyTypes.Policy;
    using Level3PolicyTypes for Level3PolicyTypes.Operation;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant NAME_HASH = keccak256("Level3PolicySpender");
    bytes32 private constant VERSION_HASH = keccak256("1");
    bytes4 private constant ERC1271_MAGIC = 0x1626ba7e;
    uint256 private constant SECP256K1_HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    Level3PolicyTypes.Policy public policy;
    bytes32 public immutable POLICY_HASH;
    uint256 private immutable _CACHED_CHAIN_ID;
    bytes32 private immutable _CACHED_DOMAIN_SEPARATOR;

    bool public activated;
    bool public paused;
    bool public revoked;
    uint256 public spentLifetime;
    mapping(uint256 => uint256) public spentByDay;
    mapping(uint256 => bool) public operationNonceUsed;

    uint256 private _locked = 1;

    error InvalidPolicy();
    error Unauthorized();
    error AlreadyActivated();
    error NotActivated();
    error PolicyRevoked();
    error PolicyPaused();
    error PolicyExpired();
    error AllowanceInsufficient();
    error Permit2Expired();
    error WrongMode();
    error AmountZero();
    error ExceedsMaxPerOperation();
    error ExceedsDailyBudget();
    error ExceedsLifetimeBudget();
    error BadRecipient();
    error OperationExpired();
    error OperationNonceUsed();
    error PolicyHashMismatch();
    error InvalidSignature();
    error TransferFailed();
    error Reentrancy();

    event Activated(address indexed owner, bytes32 indexed policyHash, uint48 permit2Expiration);
    event Pulled(
        address indexed owner, address indexed token, address indexed treasury, uint256 amount, uint256 spentLifetime
    );
    event Paused(address indexed by);
    event Unpaused(address indexed by);
    event Revoked(address indexed by);
    event OperationNonceInvalidated(address indexed owner, uint256 indexed nonce);

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(Level3PolicyTypes.Policy memory p) {
        if (
            p.owner == address(0) || p.token == address(0) || p.permit2 == address(0) || p.treasury == address(0)
                || p.operator == address(0) || p.maxPerOperation == 0 || p.maxPerDay == 0 || p.lifetimeBudget == 0
                || p.expiration <= block.timestamp || p.version == 0
        ) revert InvalidPolicy();
        if (p.maxPerOperation > p.maxPerDay || p.maxPerDay > p.lifetimeBudget) revert InvalidPolicy();

        policy = p;
        POLICY_HASH = p.hashPolicy();
        _CACHED_CHAIN_ID = block.chainid;
        _CACHED_DOMAIN_SEPARATOR = _buildDomainSeparator();
    }

    /// @notice EIP-712 domain separator; recomputed if the chain id differs from deployment (fork safety).
    function DOMAIN_SEPARATOR() public view returns (bytes32) {
        return block.chainid == _CACHED_CHAIN_ID ? _CACHED_DOMAIN_SEPARATOR : _buildDomainSeparator();
    }

    /**
     * @notice Owner-only activation. Verifies ERC-20→Permit2 and Permit2→this allowances;
     *         never creates them. Does not transfer tokens.
     * @param expectedPolicyHash The policy hash the owner was shown; must equal POLICY_HASH so the
     *        activation calldata itself names the exact policy being approved.
     */
    function activateByOwner(bytes32 expectedPolicyHash) external nonReentrant {
        Level3PolicyTypes.Policy memory p = policy;
        if (msg.sender != p.owner) revert Unauthorized();
        if (expectedPolicyHash != POLICY_HASH) revert PolicyHashMismatch();
        if (revoked) revert PolicyRevoked();
        if (paused) revert PolicyPaused();
        if (block.timestamp >= p.expiration) revert PolicyExpired();
        if (activated) revert AlreadyActivated();

        if (IERC20Minimal(p.token).allowance(p.owner, p.permit2) < p.lifetimeBudget) {
            revert AllowanceInsufficient();
        }
        (uint160 amount, uint48 expiration,) = IAllowanceTransfer(p.permit2).allowance(p.owner, p.token, address(this));
        if (amount != p.lifetimeBudget) revert AllowanceInsufficient();
        if (expiration <= block.timestamp || expiration > p.expiration) revert Permit2Expired();

        activated = true;
        emit Activated(p.owner, POLICY_HASH, expiration);
    }

    function pause() external {
        Level3PolicyTypes.Policy memory p = policy;
        if (msg.sender != p.owner && msg.sender != p.guardian) revert Unauthorized();
        if (revoked) revert PolicyRevoked();
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external {
        Level3PolicyTypes.Policy memory p = policy;
        if (msg.sender != p.owner && msg.sender != p.guardian) revert Unauthorized();
        if (revoked) revert PolicyRevoked();
        paused = false;
        emit Unpaused(msg.sender);
    }

    /// @notice Irreversible. Clearing ERC-20/Permit2 allowances is a separate owner action.
    function revoke() external {
        Level3PolicyTypes.Policy memory p = policy;
        if (msg.sender != p.owner) revert Unauthorized();
        revoked = true;
        emit Revoked(msg.sender);
    }

    /**
     * @notice Owner cancels a signed-but-unexecuted PER_OPERATION instruction.
     * @dev Effective only once mined before any executeAuthorized using the same nonce;
     *      a pending cancel can still be front-run by a holder of the signature.
     */
    function invalidateNonce(uint256 nonce) external {
        if (msg.sender != policy.owner) revert Unauthorized();
        if (operationNonceUsed[nonce]) revert OperationNonceUsed();
        operationNonceUsed[nonce] = true;
        emit OperationNonceInvalidated(msg.sender, nonce);
    }

    function pull(uint160 amount) external nonReentrant {
        Level3PolicyTypes.Policy memory p = policy;
        if (p.mode != Level3PolicyTypes.AuthorizationMode.STANDING) revert WrongMode();
        if (msg.sender != p.operator) revert Unauthorized();
        _executePull(p, uint256(amount), p.treasury, bytes32(0));
    }

    /**
     * @notice Executes an owner-signed PER_OPERATION instruction.
     * @dev Permissionless submission: owner, token, amount, recipient (= treasury), operation type,
     *      nonce and deadline are all fixed by the owner's signature, so the submitter cannot alter
     *      the outcome.
     */
    function executeAuthorized(Level3PolicyTypes.Operation calldata op, bytes calldata signature)
        external
        nonReentrant
    {
        Level3PolicyTypes.Policy memory p = policy;
        if (p.mode != Level3PolicyTypes.AuthorizationMode.PER_OPERATION) revert WrongMode();
        if (op.policyHash != POLICY_HASH) revert PolicyHashMismatch();
        if (op.owner != p.owner || op.token != p.token) revert Unauthorized();
        if (op.recipient != p.treasury) revert BadRecipient();
        if (block.timestamp >= op.deadline) revert OperationExpired();
        if (operationNonceUsed[op.nonce]) revert OperationNonceUsed();
        if (p.permittedOperations != bytes32(0) && op.operationType != p.permittedOperations) {
            revert Unauthorized();
        }

        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR(), op.hashOperation()));
        if (!_isValidOwnerSignature(p.owner, digest, signature)) revert InvalidSignature();

        operationNonceUsed[op.nonce] = true;
        _executePull(p, op.amount, op.recipient, op.operationType);
    }

    function remainingLifetime() public view returns (uint256) {
        Level3PolicyTypes.Policy memory p = policy;
        if (spentLifetime >= p.lifetimeBudget) return 0;
        return p.lifetimeBudget - spentLifetime;
    }

    /**
     * @notice Unspent amount for the current UTC day (`block.timestamp / 1 days`).
     * @dev Days are calendar UTC days, not rolling 24h windows: up to 2 × maxPerDay can move across
     *      a midnight boundary. maxPerOperation and lifetimeBudget still apply.
     */
    function remainingDailyBudget() public view returns (uint256) {
        Level3PolicyTypes.Policy memory p = policy;
        uint256 day = block.timestamp / 1 days;
        uint256 spent = spentByDay[day];
        if (spent >= p.maxPerDay) return 0;
        return p.maxPerDay - spent;
    }

    function _executePull(
        Level3PolicyTypes.Policy memory p,
        uint256 amount,
        address recipient,
        bytes32 /* operationType */
    ) internal {
        if (!activated) revert NotActivated();
        if (revoked) revert PolicyRevoked();
        if (paused) revert PolicyPaused();
        if (block.timestamp >= p.expiration) revert PolicyExpired();
        if (amount == 0) revert AmountZero();
        if (amount > p.maxPerOperation) revert ExceedsMaxPerOperation();
        if (recipient != p.treasury) revert BadRecipient();

        uint256 day = block.timestamp / 1 days;
        uint256 daySpent = spentByDay[day];
        if (daySpent + amount > p.maxPerDay) revert ExceedsDailyBudget();
        if (spentLifetime + amount > p.lifetimeBudget) revert ExceedsLifetimeBudget();

        (uint160 allowed, uint48 expiration,) = IAllowanceTransfer(p.permit2).allowance(p.owner, p.token, address(this));
        if (uint256(allowed) < amount) revert AllowanceInsufficient();
        if (expiration <= block.timestamp) revert Permit2Expired();

        spentByDay[day] = daySpent + amount;
        spentLifetime += amount;

        IAllowanceTransfer(p.permit2).transferFrom(p.owner, recipient, uint160(amount), p.token);
        emit Pulled(p.owner, p.token, recipient, amount, spentLifetime);
    }

    function _buildDomainSeparator() private view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this)));
    }

    /**
     * @dev Accepts the owner's own low-s ECDSA signature first. If that fails and the owner has code
     *      (a contract account, or an EIP-7702 delegated EOA), defers to the owner's ERC-1271
     *      `isValidSignature`: the delegated implementation then decides which signers are accepted.
     *      Whether Level 3 should restrict this to the raw EOA key is an open product decision (M-3).
     */
    function _isValidOwnerSignature(address owner, bytes32 digest, bytes calldata signature)
        internal
        view
        returns (bool)
    {
        if (signature.length == 65) {
            bytes32 r;
            bytes32 s;
            uint8 v;
            assembly ("memory-safe") {
                r := calldataload(signature.offset)
                s := calldataload(add(signature.offset, 32))
                v := byte(0, calldataload(add(signature.offset, 64)))
            }
            if (uint256(s) > SECP256K1_HALF_N) return false;
            address recovered = ecrecover(digest, v, r, s);
            if (recovered != address(0) && recovered == owner) return true;
        }
        if (owner.code.length == 0) return false;
        try IERC1271(owner).isValidSignature(digest, signature) returns (bytes4 magic) {
            return magic == ERC1271_MAGIC;
        } catch {
            return false;
        }
    }
}
