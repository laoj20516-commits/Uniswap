// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAllowanceTransfer} from "./interfaces/IAllowanceTransfer.sol";
import {Permit2Amount} from "./Permit2Amount.sol";

/**
 * @title BoundedPermit2Spender
 * @notice One Permit2 AllowanceTransfer signature authorizes repeated pulls while the Permit2
 *         allowance remains active. Only whitelisted operators can pull, the recipient is
 *         hard-bound to TREASURY, and every pull is capped per transaction, per day and over
 *         the owner's lifetime budget.
 *
 *         Operators decide when and how much to pull within those limits; the owner's Permit2
 *         signature is a standing authorization, not a per-pull confirmation.
 *
 * @dev `MAX_PER_PULL` / `MAX_PER_DAY` are raw units shared by every token, so one deployment
 *      should only serve tokens with the same decimals.
 *
 *      Cumulative cap is isolated per (owner, token):
 *      - First successful activate sets `lifetimeBudget` = signed amount (authorization period).
 *      - Later activates refresh Permit2 but cannot raise `lifetimeBudget` or restore spent
 *        quota: grant = min(signedAmount, budget - spentLifetime). `approvedCap` may therefore
 *        rise again after a smaller re-sign, but never above the frozen budget.
 *      - `uint160.max` is rejected — unlimited permits are not accepted.
 *
 *      Revocation layers (orthogonal):
 *      1) Owner calls `setTokenDisabled` — emergency stop for this spender only.
 *      2) Owner calls Permit2.lockdown (or approve 0) — clears the on-chain Permit2 allowance.
 *      Backend `revoked` alone does NOT clear either.
 */
contract BoundedPermit2Spender {
    using Permit2Amount for uint256;

    error Unauthorized();
    error InvalidAddress();
    error InvalidLimits(uint160 maxPerPull, uint160 maxPerDay);
    error WrongSpender(address supplied, address expected);
    error TokenDisabled(address owner, address token);
    error PerPullLimitExceeded(uint160 amount, uint160 limit);
    error DailyLimitExceeded(uint160 attempted, uint160 remaining);
    error LifetimeLimitExceeded(uint160 attempted, uint160 remaining);
    error LifetimeBudgetExhausted(address owner, address token);
    error UnlimitedPermitRejected();
    error Reentrancy();

    event OperatorSet(address indexed operator, bool allowed);
    event OwnerDisabledToken(address indexed owner, address indexed token, bool disabled);
    event LifetimeBudgetSet(address indexed owner, address indexed token, uint160 budget);
    event PermitActivated(
        address indexed owner,
        address indexed token,
        uint160 signedAmount,
        uint160 grantedAmount,
        uint48 expiration,
        uint160 approvedCap
    );
    event Pulled(address indexed owner, address indexed token, address indexed treasury, uint160 amount);

    IAllowanceTransfer public immutable PERMIT2;
    address public immutable TREASURY;
    address public immutable ADMIN;
    uint160 public immutable MAX_PER_PULL;
    uint160 public immutable MAX_PER_DAY;

    mapping(address => bool) public operator;
    /// @notice Owner-controlled emergency stop per (owner, token). Does NOT clear Permit2.
    mapping(address => mapping(address => bool)) public tokenDisabled;
    mapping(address => mapping(address => mapping(uint64 => uint160))) public spentByDay;
    /// @notice Hard lifetime budget for (owner, token), set on first activate; never increased by re-activate.
    mapping(address => mapping(address => uint160)) public lifetimeBudget;
    /// @notice Effective pull ceiling for (owner, token); includes already-spent + remaining grant.
    mapping(address => mapping(address => uint160)) public approvedCap;
    /// @notice Lifetime spent via this contract for (owner, token). Never decreases.
    mapping(address => mapping(address => uint160)) public spentLifetime;

    uint256 private _locked = 1;

    constructor(
        address permit2,
        address treasury,
        address admin,
        address initialOperator,
        uint160 maxPerPull,
        uint160 maxPerDay
    ) {
        if (permit2 == address(0) || treasury == address(0) || admin == address(0) || initialOperator == address(0)) {
            revert InvalidAddress();
        }
        if (permit2.code.length == 0) revert InvalidAddress();
        if (maxPerPull == 0 || maxPerDay < maxPerPull) revert InvalidLimits(maxPerPull, maxPerDay);

        PERMIT2 = IAllowanceTransfer(permit2);
        TREASURY = treasury;
        ADMIN = admin;
        MAX_PER_PULL = maxPerPull;
        MAX_PER_DAY = maxPerDay;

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

    /// @notice Emergency stop for the caller's own `token`. Takes effect for this spender only;
    ///         the Permit2 allowance stays until the owner also calls Permit2.lockdown.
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
    function _applyActivationGrant(address owner, address token, uint160 signedAmount, uint48 expiration) internal {
        uint160 spent = spentLifetime[owner][token];
        uint160 budget = lifetimeBudget[owner][token];
        if (budget == 0) {
            lifetimeBudget[owner][token] = signedAmount;
            budget = signedAmount;
            emit LifetimeBudgetSet(owner, token, budget);
        }
        if (spent >= budget) revert LifetimeBudgetExhausted(owner, token);

        uint160 room = budget - spent;
        uint160 granted = signedAmount < room ? signedAmount : room;
        // Do not restore previously consumed quota: ceiling is spent + newly granted only.
        approvedCap[owner][token] = spent + granted;
        emit PermitActivated(owner, token, signedAmount, granted, expiration, approvedCap[owner][token]);
    }

    function _checkPermitDetails(IAllowanceTransfer.PermitDetails calldata d) internal pure {
        if (d.token == address(0)) revert InvalidAddress();
        if (d.amount == 0) revert Permit2Amount.Permit2ZeroAmount();
        if (d.amount == type(uint160).max) revert UnlimitedPermitRejected();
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
            owner, permitSingle.details.token, permitSingle.details.amount, permitSingle.details.expiration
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
            _applyActivationGrant(owner, d.token, d.amount, d.expiration);
        }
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
        if (amount == 0 || amount > MAX_PER_PULL) revert PerPullLimitExceeded(amount, MAX_PER_PULL);

        uint160 lifeRemaining = remainingLifetime(owner, token);
        if (amount > lifeRemaining) revert LifetimeLimitExceeded(amount, lifeRemaining);

        uint64 day = uint64(block.timestamp / 1 days);
        uint160 already = spentByDay[owner][token][day];
        uint160 dayRemaining = MAX_PER_DAY - already;
        if (amount > dayRemaining) revert DailyLimitExceeded(amount, dayRemaining);

        spentByDay[owner][token][day] = already + amount;
        spentLifetime[owner][token] += amount;
        PERMIT2.transferFrom(owner, TREASURY, amount, token);
        emit Pulled(owner, token, TREASURY, amount);
    }
}
