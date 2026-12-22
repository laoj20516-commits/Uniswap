// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAllowanceTransfer} from "./interfaces/IAllowanceTransfer.sol";
import {IERC20Permit} from "./interfaces/IERC20Permit.sol";
import {Permit2Amount} from "./Permit2Amount.sol";

/**
 * @title BoundedSpender
 * @notice Operator-driven pulls to a fixed TREASURY, authorized by the owner through one of two
 *         sources per (owner, token):
 *         - EIP-2612 direct: the owner signs a single `permit(owner, this, value, …)`; an operator
 *           relays it with `activateErc2612Permit`, and pulls then use the ERC-20 allowance.
 *         - Permit2 AllowanceTransfer: tokens without EIP-2612, or owners with code (smart
 *           accounts, EIP-7702 delegated EOAs), approve Permit2 once and either sign a
 *           PermitSingle / PermitBatch for this contract, or — from their own account — call
 *           `Permit2.approve(token, this, …)` and `activatePermit2Allowance(token)`.
 *         Either authorization is standing: operators decide when and how much to pull within
 *         the limits below, without a per-pull owner signature.
 *
 * @dev Limits are those of BoundedPermit2Spender v1: `MAX_PER_PULL` / `MAX_PER_DAY` in raw units
 *      shared by every token (serve only same-decimals tokens), and a lifetime budget per
 *      (owner, token) frozen at the first activation and shared by both sources. A later
 *      activation from either source refreshes the authorization but never raises the budget or
 *      restores spent quota, and switches `pullSource` to that source.
 *
 *      An EIP-2612 permit sets an allowance with no expiry, so a direct authorization stops at
 *      `activation + ERC2612_AUTHORIZATION_TTL`. Activation succeeds only when the permit itself
 *      executes (owner nonce +1, allowance >= value): a permit someone else already submitted, a
 *      replayed signature, or a token whose fallback swallows `permit` (WETH9) all revert, so the
 *      expiry can only be refreshed by a fresh owner signature.
 *
 *      Revocation layers (orthogonal):
 *      1) Owner calls `setTokenDisabled` — emergency stop for this spender, both sources.
 *      2) Owner zeroes the source: `token.approve(this, 0)` for EIP-2612 direct, Permit2.lockdown
 *         for Permit2.
 *      Backend `revoked` alone clears neither.
 */
contract BoundedSpender {
    using Permit2Amount for uint256;

    enum PullSource {
        None,
        Permit2,
        Erc20Allowance
    }

    error Unauthorized();
    error InvalidAddress();
    error InvalidLimits(uint160 maxPerPull, uint160 maxPerDay);
    error InvalidAuthorizationTtl(uint48 ttl);
    error WrongSpender(address supplied, address expected);
    error TokenDisabled(address owner, address token);
    error PerPullLimitExceeded(uint160 amount, uint160 limit);
    error DailyLimitExceeded(uint160 attempted, uint160 remaining);
    error LifetimeLimitExceeded(uint160 attempted, uint160 remaining);
    error LifetimeBudgetExhausted(address owner, address token);
    error UnlimitedPermitRejected();
    error Erc2612PermitNotApplied(address token);
    error AuthorizationExpired(address owner, address token, uint48 expiration);
    error TransferFailed(address token);
    error Reentrancy();

    event OperatorSet(address indexed operator, bool allowed);
    event OwnerDisabledToken(address indexed owner, address indexed token, bool disabled);
    event LifetimeBudgetSet(address indexed owner, address indexed token, uint160 budget);
    event AuthorizationActivated(
        address indexed owner,
        address indexed token,
        PullSource source,
        uint160 signedAmount,
        uint160 grantedAmount,
        uint48 expiration,
        uint160 approvedCap
    );
    event Pulled(
        address indexed owner, address indexed token, address indexed treasury, PullSource source, uint160 amount
    );

    /// @dev Upper bound for the direct-authorization lifetime chosen at deployment.
    uint48 public constant MAX_AUTHORIZATION_TTL = 365 days;

    IAllowanceTransfer public immutable PERMIT2;
    address public immutable TREASURY;
    address public immutable ADMIN;
    uint160 public immutable MAX_PER_PULL;
    uint160 public immutable MAX_PER_DAY;
    /// @notice Lifetime of an EIP-2612 direct authorization, counted from its activation.
    uint48 public immutable ERC2612_AUTHORIZATION_TTL;

    mapping(address => bool) public operator;
    /// @notice Owner-controlled emergency stop per (owner, token). Clears neither allowance.
    mapping(address => mapping(address => bool)) public tokenDisabled;
    mapping(address => mapping(address => mapping(uint64 => uint160))) public spentByDay;
    /// @notice Hard lifetime budget for (owner, token), set on first activate; never increased.
    mapping(address => mapping(address => uint160)) public lifetimeBudget;
    /// @notice Effective pull ceiling for (owner, token); includes already-spent + remaining grant.
    mapping(address => mapping(address => uint160)) public approvedCap;
    /// @notice Lifetime spent via this contract for (owner, token). Never decreases.
    mapping(address => mapping(address => uint160)) public spentLifetime;
    /// @notice Which authorization `pull` spends for (owner, token): the latest activation's source.
    mapping(address => mapping(address => PullSource)) public pullSource;
    /// @notice Last second an EIP-2612 direct authorization for (owner, token) can be pulled.
    mapping(address => mapping(address => uint48)) public erc2612AuthorizationExpiry;

    uint256 private _locked = 1;

    constructor(
        address permit2,
        address treasury,
        address admin,
        address initialOperator,
        uint160 maxPerPull,
        uint160 maxPerDay,
        uint48 erc2612AuthorizationTtl
    ) {
        if (permit2 == address(0) || treasury == address(0) || admin == address(0) || initialOperator == address(0)) {
            revert InvalidAddress();
        }
        if (permit2.code.length == 0) revert InvalidAddress();
        if (maxPerPull == 0 || maxPerDay < maxPerPull) revert InvalidLimits(maxPerPull, maxPerDay);
        if (erc2612AuthorizationTtl == 0 || erc2612AuthorizationTtl > MAX_AUTHORIZATION_TTL) {
            revert InvalidAuthorizationTtl(erc2612AuthorizationTtl);
        }

        PERMIT2 = IAllowanceTransfer(permit2);
        TREASURY = treasury;
        ADMIN = admin;
        MAX_PER_PULL = maxPerPull;
        MAX_PER_DAY = maxPerDay;
        ERC2612_AUTHORIZATION_TTL = erc2612AuthorizationTtl;

        operator[initialOperator] = true;
        emit OperatorSet(initialOperator, true);
    }

    modifier onlyAdmin() {
        if (msg.sender != ADMIN) revert Unauthorized();
        _;
    }

    modifier onlyOperator() {
        if (!operator[msg.sender]) revert Unauthorized();
        _;
    }

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    function setOperator(address account, bool allowed) external onlyAdmin {
        if (account == address(0)) revert InvalidAddress();
        operator[account] = allowed;
        emit OperatorSet(account, allowed);
    }

    /// @notice Emergency stop for the caller's own `token`, for both sources. Allowances stay
    ///         until the owner also zeroes them (`token.approve(this, 0)` / Permit2.lockdown).
    function setTokenDisabled(address token, bool disabled) external {
        if (token == address(0)) revert InvalidAddress();
        tokenDisabled[msg.sender][token] = disabled;
        emit OwnerDisabledToken(msg.sender, token, disabled);
    }

    function remainingLifetime(address owner, address token) public view returns (uint160) {
        uint160 cap = approvedCap[owner][token];
        uint160 spent = spentLifetime[owner][token];
        if (spent >= cap) return 0;
        return cap - spent;
    }

    /// @dev Apply signed amount under the frozen lifetime budget for (owner, token).
    function _applyActivationGrant(
        address owner,
        address token,
        PullSource source,
        uint160 signedAmount,
        uint48 expiration
    ) internal {
        uint160 spent = spentLifetime[owner][token];
        uint160 granted;
        {
            uint160 budget = lifetimeBudget[owner][token];
            if (budget == 0) {
                lifetimeBudget[owner][token] = signedAmount;
                budget = signedAmount;
                emit LifetimeBudgetSet(owner, token, budget);
            }
            if (spent >= budget) revert LifetimeBudgetExhausted(owner, token);
            uint160 room = budget - spent;
            granted = signedAmount < room ? signedAmount : room;
        }
        // Do not restore previously consumed quota: ceiling is spent + newly granted only.
        uint160 cap = spent + granted;
        approvedCap[owner][token] = cap;
        pullSource[owner][token] = source;
        emit AuthorizationActivated(owner, token, source, signedAmount, granted, expiration, cap);
    }

    function _checkPermitDetails(IAllowanceTransfer.PermitDetails calldata d) internal pure {
        if (d.token == address(0)) revert InvalidAddress();
        if (d.amount == 0) revert Permit2Amount.Permit2ZeroAmount();
        if (d.amount == type(uint160).max) revert UnlimitedPermitRejected();
    }

    /**
     * @notice Relays the owner's EIP-2612 `permit(owner, this, value, deadline)` and makes the
     *         resulting ERC-20 allowance the pull source for (owner, token) until
     *         `block.timestamp + ERC2612_AUTHORIZATION_TTL`.
     */
    function activateErc2612Permit(
        address owner,
        address token,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external onlyOperator nonReentrant {
        if (owner == address(0) || token == address(0)) revert InvalidAddress();
        uint160 amount = value.toPositiveUint160();
        if (amount == type(uint160).max) revert UnlimitedPermitRejected();

        IERC20Permit erc20 = IERC20Permit(token);
        uint256 nonceBefore = erc20.nonces(owner);
        erc20.permit(owner, address(this), value, deadline, v, r, s);
        if (erc20.nonces(owner) != nonceBefore + 1 || erc20.allowance(owner, address(this)) < value) {
            revert Erc2612PermitNotApplied(token);
        }

        uint48 expiration = uint48(block.timestamp) + ERC2612_AUTHORIZATION_TTL;
        erc2612AuthorizationExpiry[owner][token] = expiration;
        _applyActivationGrant(owner, token, PullSource.Erc20Allowance, amount, expiration);
    }

    function activatePermitSingle(
        address owner,
        IAllowanceTransfer.PermitSingle calldata permitSingle,
        bytes calldata signature
    ) external onlyOperator nonReentrant {
        if (owner == address(0)) revert InvalidAddress();
        if (permitSingle.spender != address(this)) revert WrongSpender(permitSingle.spender, address(this));
        _checkPermitDetails(permitSingle.details);

        PERMIT2.permit(owner, permitSingle, signature);
        _applyActivationGrant(
            owner,
            permitSingle.details.token,
            PullSource.Permit2,
            permitSingle.details.amount,
            permitSingle.details.expiration
        );
    }

    function activatePermitBatch(
        address owner,
        IAllowanceTransfer.PermitBatch calldata permitBatch,
        bytes calldata signature
    ) external onlyOperator nonReentrant {
        if (owner == address(0)) revert InvalidAddress();
        if (permitBatch.spender != address(this)) revert WrongSpender(permitBatch.spender, address(this));
        uint256 length = permitBatch.details.length;
        for (uint256 i; i < length; ++i) {
            _checkPermitDetails(permitBatch.details[i]);
        }
        PERMIT2.permit(owner, permitBatch, signature);
        for (uint256 i; i < length; ++i) {
            IAllowanceTransfer.PermitDetails calldata d = permitBatch.details[i];
            _applyActivationGrant(owner, d.token, PullSource.Permit2, d.amount, d.expiration);
        }
    }

    /**
     * @notice Owner-sent activation of the Permit2 allowance the owner granted this spender with
     *         `Permit2.approve(token, this, amount, expiration)` from their own account (smart
     *         account / EIP-7702 delegated EOA, usually in the same sponsored UserOperation).
     *         No signature: `msg.sender` is the owner, and the signed amount is the current
     *         Permit2 allowance.
     */
    function activatePermit2Allowance(address token) external nonReentrant {
        if (token == address(0)) revert InvalidAddress();
        (uint160 amount, uint48 expiration,) = PERMIT2.allowance(msg.sender, token, address(this));
        if (amount == 0) revert Permit2Amount.Permit2ZeroAmount();
        if (amount == type(uint160).max) revert UnlimitedPermitRejected();
        if (expiration <= block.timestamp) revert AuthorizationExpired(msg.sender, token, expiration);
        _applyActivationGrant(msg.sender, token, PullSource.Permit2, amount, expiration);
    }

    function pull(address owner, address token, uint160 amount) external onlyOperator nonReentrant {
        _pull(owner, token, amount);
    }

    function pullUint256(address owner, address token, uint256 amount) external onlyOperator nonReentrant {
        _pull(owner, token, amount.toPositiveUint160());
    }

    function _pull(address owner, address token, uint160 amount) internal {
        if (owner == address(0) || token == address(0)) revert InvalidAddress();
        if (tokenDisabled[owner][token]) revert TokenDisabled(owner, token);
        PullSource source = pullSource[owner][token];
        if (source == PullSource.Erc20Allowance) {
            uint48 expiration = erc2612AuthorizationExpiry[owner][token];
            if (block.timestamp > expiration) revert AuthorizationExpired(owner, token, expiration);
        }
        if (amount == 0 || amount > MAX_PER_PULL) revert PerPullLimitExceeded(amount, MAX_PER_PULL);

        uint160 lifeRemaining = remainingLifetime(owner, token);
        if (amount > lifeRemaining) revert LifetimeLimitExceeded(amount, lifeRemaining);

        uint64 day = uint64(block.timestamp / 1 days);
        uint160 already = spentByDay[owner][token][day];
        uint160 dayRemaining = MAX_PER_DAY - already;
        if (amount > dayRemaining) revert DailyLimitExceeded(amount, dayRemaining);

        spentByDay[owner][token][day] = already + amount;
        spentLifetime[owner][token] += amount;
        if (source == PullSource.Erc20Allowance) {
            _transferFromOwner(token, owner, amount);
        } else {
            PERMIT2.transferFrom(owner, TREASURY, amount, token);
        }
        emit Pulled(owner, token, TREASURY, source, amount);
    }

    /// @dev Accepts tokens that return `true` or nothing; bubbles the token's revert reason.
    function _transferFromOwner(address token, address owner, uint160 amount) internal {
        (bool ok, bytes memory data) =
            token.call(abi.encodeCall(IERC20Permit.transferFrom, (owner, TREASURY, uint256(amount))));
        if (!ok) {
            if (data.length == 0) revert TransferFailed(token);
            assembly ("memory-safe") {
                revert(add(data, 32), mload(data))
            }
        }
        if (data.length != 0 && !abi.decode(data, (bool))) revert TransferFailed(token);
    }
}
