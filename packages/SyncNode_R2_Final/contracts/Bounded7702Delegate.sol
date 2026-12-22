// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAllowanceTransfer} from "./interfaces/IAllowanceTransfer.sol";

interface IERC20Approval {
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @dev Permit2 AllowanceTransfer entry points an owner calls from its own account.
interface IPermit2AccountControls {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
    function lockdown(IAllowanceTransfer.TokenSpenderPair[] calldata approvals) external;
}

interface IBoundedSpenderAccount {
    function activatePermit2Allowance(address token) external;
    function setTokenDisabled(address token, bool disabled) external;
}

/**
 * @title Bounded7702Delegate
 * @notice EIP-7702 delegate for a code-less owner. The owner's single EIP-7702 authorization to
 *         this contract is their whole consent: the policy (token, Permit2 amount and lifetime,
 *         spender, relayer, bootstrap deadline) is immutable, so the delegate address pins it.
 *         The spender pins the rest (treasury, per-pull and daily limits).
 *
 *         Running as the owner's EOA, the delegate exposes only:
 *         - `bootstrap()` — relayer only, once per policy, before the deadline:
 *           `token.approve(Permit2)` (when short) + `Permit2.approve(token, spender, amount,
 *           now + ttl)` + `spender.activatePermit2Allowance(token)`;
 *         - `relayerRevoke()` / `ownerRevoke(deadline, signature)` — kill switch + Permit2 lockdown;
 *         - ERC-1271 for the owner's own key, ETH / ERC-721 / ERC-1155 receipt.
 *         There is no generic execute, no transfer, no delegatecall and no way to raise the
 *         spender's frozen lifetime budget or re-enable a disabled token.
 *
 * @dev Immutables live in this contract's code; the bootstrap flag lives in the owner's storage
 *      under an ERC-7201 namespace, keyed by this delegate so a new policy can bootstrap again.
 *      Nothing is initialized in the owner's storage: no constructor runs in the owner's context.
 */
contract Bounded7702Delegate {
    struct Policy {
        address permit2;
        address spender;
        address token;
        address relayer;
        uint160 amount;
        uint48 permit2Ttl;
        uint48 bootstrapDeadline;
    }

    /// @custom:storage-location erc7201:syncnode.bounded7702delegate
    struct DelegateStorage {
        mapping(address delegate => bool) bootstrapped;
    }

    // keccak256(abi.encode(uint256(keccak256("syncnode.bounded7702delegate")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant STORAGE_SLOT = 0xc3fdb06fea56df332ffab514a0ecbfe1f68f77e21df6ff10d1a4a576b550fe00;

    bytes32 public constant REVOKE_TYPEHASH = keccak256("Revoke(address token,address spender,uint256 deadline)");
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant NAME_HASH = keccak256("Bounded7702Delegate");
    bytes32 private constant VERSION_HASH = keccak256("1");
    uint256 private constant SECP256K1_HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;
    uint48 private constant MAX_PERMIT2_TTL = 365 days;

    address public immutable PERMIT2;
    address public immutable SPENDER;
    address public immutable TOKEN;
    address public immutable RELAYER;
    uint160 public immutable AMOUNT;
    uint48 public immutable PERMIT2_TTL;
    uint48 public immutable BOOTSTRAP_DEADLINE;
    address private immutable SELF;

    error InvalidPolicy();
    error NotDelegated();
    error Unauthorized();
    error BootstrapExpired(uint48 deadline);
    error AlreadyBootstrapped();
    error ApproveFailed(address token);
    error SignatureExpired(uint256 deadline);
    error InvalidSignature();

    event Bootstrapped(address indexed delegate, address indexed token, uint160 amount, uint48 expiration);
    event Revoked(address indexed delegate, address indexed token, bool byOwner);

    constructor(Policy memory policy) {
        if (
            policy.permit2 == address(0) || policy.spender == address(0) || policy.token == address(0)
                || policy.relayer == address(0) || policy.amount == 0 || policy.amount == type(uint160).max
                || policy.permit2Ttl == 0 || policy.permit2Ttl > MAX_PERMIT2_TTL
                || policy.bootstrapDeadline <= block.timestamp
        ) revert InvalidPolicy();
        PERMIT2 = policy.permit2;
        SPENDER = policy.spender;
        TOKEN = policy.token;
        RELAYER = policy.relayer;
        AMOUNT = policy.amount;
        PERMIT2_TTL = policy.permit2Ttl;
        BOOTSTRAP_DEADLINE = policy.bootstrapDeadline;
        SELF = address(this);
    }

    /// @dev Calls on the implementation itself would act for this contract, not for an owner.
    modifier onlyDelegated() {
        if (address(this) == SELF) revert NotDelegated();
        _;
    }

    modifier onlyRelayer() {
        if (msg.sender != RELAYER) revert Unauthorized();
        _;
    }

    // ---------------------------------------------------------------- authorization

    function bootstrap() external onlyDelegated onlyRelayer {
        if (block.timestamp > BOOTSTRAP_DEADLINE) revert BootstrapExpired(BOOTSTRAP_DEADLINE);
        DelegateStorage storage $ = _storage();
        if ($.bootstrapped[SELF]) revert AlreadyBootstrapped();
        $.bootstrapped[SELF] = true;

        uint256 current = IERC20Approval(TOKEN).allowance(address(this), PERMIT2);
        if (current < AMOUNT) {
            // USDT-style tokens refuse a non-zero to non-zero change.
            if (current != 0) _approvePermit2(0);
            _approvePermit2(AMOUNT);
        }
        uint48 expiration = uint48(block.timestamp) + PERMIT2_TTL;
        IPermit2AccountControls(PERMIT2).approve(TOKEN, SPENDER, AMOUNT, expiration);
        IBoundedSpenderAccount(SPENDER).activatePermit2Allowance(TOKEN);
        emit Bootstrapped(SELF, TOKEN, AMOUNT, expiration);
    }

    function isBootstrapped() external view returns (bool) {
        return _storage().bootstrapped[SELF];
    }

    // ---------------------------------------------------------------- revocation

    function relayerRevoke() external onlyDelegated onlyRelayer {
        _revoke(false);
    }

    /// @notice Anyone may submit the owner's signed revocation, so an owner with no ETH can stop pulls.
    function ownerRevoke(uint256 deadline, bytes calldata signature) external onlyDelegated {
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        if (_recover(revokeDigest(deadline), signature) != address(this)) revert InvalidSignature();
        _revoke(true);
    }

    /// @notice EIP-712 digest of `Revoke(token, spender, deadline)`; verifyingContract is the owner.
    function revokeDigest(uint256 deadline) public view returns (bytes32) {
        bytes32 domainSeparator =
            keccak256(abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this)));
        bytes32 structHash = keccak256(abi.encode(REVOKE_TYPEHASH, TOKEN, SPENDER, deadline));
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    // ---------------------------------------------------------------- account surface

    /// @notice ERC-1271 for the owner's own key, so signature checks keep working once the EOA has code.
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        return _recover(hash, signature) == address(this) ? this.isValidSignature.selector : bytes4(0xffffffff);
    }

    receive() external payable {}

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x01ffc9a7 // ERC-165
            || interfaceId == 0x150b7a02 // ERC-721 receiver
            || interfaceId == 0x4e2312e0; // ERC-1155 receiver
    }

    // ---------------------------------------------------------------- internals

    function _revoke(bool byOwner) private {
        IBoundedSpenderAccount(SPENDER).setTokenDisabled(TOKEN, true);
        IAllowanceTransfer.TokenSpenderPair[] memory pairs = new IAllowanceTransfer.TokenSpenderPair[](1);
        pairs[0] = IAllowanceTransfer.TokenSpenderPair({token: TOKEN, spender: SPENDER});
        IPermit2AccountControls(PERMIT2).lockdown(pairs);
        emit Revoked(SELF, TOKEN, byOwner);
    }

    function _approvePermit2(uint256 amount) private {
        (bool ok, bytes memory ret) = TOKEN.call(abi.encodeCall(IERC20Approval.approve, (PERMIT2, amount)));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert ApproveFailed(TOKEN);
    }

    /// @dev 65-byte ECDSA with low-s; returns address(0) for anything else.
    function _recover(bytes32 hash, bytes calldata signature) private pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (uint256(s) > SECP256K1_HALF_N || (v != 27 && v != 28)) return address(0);
        return ecrecover(hash, v, r, s);
    }

    function _storage() private pure returns (DelegateStorage storage $) {
        assembly {
            $.slot := STORAGE_SLOT
        }
    }
}
