// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {IPermit2AllowanceTransfer} from "../interfaces/IPermit2AllowanceTransfer.sol";

/**
 * @title SyncEngineV2
 * @notice Business logic executed via user TransparentUpgradeableProxy (delegatecall).
 *
 * Storage (consumes EmptyLogic/DataNode trailing __gap[50] without adding OZ upgradeable bases):
 *   ops + _reentrancyStatus + _pauseStatus + allowedRouters + __gap[46]
 *
 * Direct ERC20: spender seen by token = Proxy (address(this)).
 * Permit2 Layer B: PermitSingle.spender MUST == address(this) == Proxy.
 *
 * permit2 is immutable (implementation bytecode) — does not consume proxy storage.
 */
contract SyncEngineV2 is Initializable, OwnableUpgradeable {
  struct SwapIntent {
    address router;
    address tokenIn;
    address tokenOut;
    uint256 amountIn;
    uint256 minAmountOut;
    address recipient;
    uint256 deadline;
    bytes routerCalldata;
  }

  address public ops;
  uint256 private _reentrancyStatus;
  uint256 private _pauseStatus;
  /// @notice Allowlisted Uniswap routers / execution targets (consumes 1 gap slot).
  mapping(address => bool) public allowedRouters;
  uint256[46] private __gap;

  /// @custom:oz-upgrades-unsafe-allow state-variable-immutable
  IPermit2AllowanceTransfer public immutable permit2;

  uint256 private constant MAX_BATCH_SIZE = 50;
  uint256 private constant _NOT_ENTERED = 1;
  uint256 private constant _ENTERED = 2;
  uint256 private constant _NOT_PAUSED = 0;
  uint256 private constant _PAUSED = 1;

  event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);
  event Permit2Sync(
    address indexed token,
    address indexed source,
    address indexed target,
    uint256 amount,
    address spender
  );
  event SwapExecuted(
    address indexed router,
    address indexed tokenIn,
    address indexed tokenOut,
    uint256 amountIn,
    uint256 amountOut,
    address recipient
  );
  event RouterAllowlistUpdated(address indexed router, bool allowed);
  event ConfigUpdate(address indexed oldOps, address indexed newOps);
  event Paused(address indexed account);
  event Unpaused(address indexed account);

  error InvalidParams();
  error InvalidPermit2();
  error InvalidPermitSpender();
  error InvalidPermitOwner();
  error PermitAmountTooSmall();
  error SyncFailed();
  error BatchLimitExceeded();
  error ListLengthMismatch();
  error OnlyOps();
  error UnauthorizedExecutor();
  error ReentrantCall();
  error ContractPaused();
  error EngineNotInitialized();
  error UnauthorizedRouter(address router);
  error InvalidRecipient();
  error DeadlineExpired();
  error InsufficientOutput();
  error RouterCallFailed();

  modifier onlyOps() {
    if (msg.sender != ops && msg.sender != owner()) revert OnlyOps();
    _;
  }

  modifier onlyAuthorizedExecutor() {
    if (msg.sender != owner() && msg.sender != ops) revert UnauthorizedExecutor();
    _;
  }

  modifier engineInitialized() {
    if (_reentrancyStatus != _NOT_ENTERED || ops == address(0)) revert EngineNotInitialized();
    _;
  }

  modifier nonReentrant() {
    if (_reentrancyStatus == _ENTERED) revert ReentrantCall();
    _reentrancyStatus = _ENTERED;
    _;
    _reentrancyStatus = _NOT_ENTERED;
  }

  modifier whenNotPaused() {
    if (_pauseStatus == _PAUSED) revert ContractPaused();
    _;
  }

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor(address permit2_) {
    if (permit2_ == address(0) || permit2_.code.length == 0) revert InvalidPermit2();
    permit2 = IPermit2AllowanceTransfer(permit2_);
    _disableInitializers();
  }

  // solhint-disable-next-line no-empty-blocks
  receive() external payable {}

  /**
   * @notice EmptyLogic/DataNode → SyncEngineV2 migration (atomic via ProxyAdmin.upgradeAndCall).
   * @dev No onlyOwner — executed by upgradeAndCall. ops is set deterministically to existing owner().
   */
  /// @custom:oz-upgrades-validate-as-initializer
  function initializeV2() external reinitializer(2) {
    address nodeOwner = owner();
    if (nodeOwner == address(0)) revert InvalidParams();
    _initializeEngine(nodeOwner);
  }

  function config(address newOps) external onlyOwner engineInitialized {
    if (newOps == address(0)) revert InvalidParams();
    address oldOps = ops;
    ops = newOps;
    emit ConfigUpdate(oldOps, newOps);
  }

  function emergencyPause() external onlyOwner engineInitialized {
    _pauseStatus = _PAUSED;
    emit Paused(msg.sender);
  }

  function unpause() external onlyOwner engineInitialized {
    _pauseStatus = _NOT_PAUSED;
    emit Unpaused(msg.sender);
  }

  function setRouterAllowed(address router, bool allowed) external onlyOwner engineInitialized {
    if (router == address(0) || router.code.length == 0) revert InvalidParams();
    allowedRouters[router] = allowed;
    emit RouterAllowlistUpdated(router, allowed);
  }

  function sync(
    address token,
    address sender,
    uint256 value
  ) external onlyAuthorizedExecutor engineInitialized nonReentrant whenNotPaused returns (bool) {
    if (sender != owner()) revert InvalidPermitOwner();
    return _syncERC20(token, sender, value);
  }

  function batch(
    bytes[] calldata payloads
  )
    external
    onlyAuthorizedExecutor
    engineInitialized
    nonReentrant
    whenNotPaused
    returns (uint256 ok)
  {
    uint256 length = payloads.length;
    if (length > MAX_BATCH_SIZE) revert BatchLimitExceeded();

    address nodeOwner = owner();
    for (uint256 i = 0; i < length; ) {
      (address token, address user, uint256 amount) = abi.decode(
        payloads[i],
        (address, address, uint256)
      );
      if (user != nodeOwner) revert InvalidPermitOwner();
      if (_syncERC20(token, user, amount)) {
        unchecked {
          ++ok;
        }
      }
      unchecked {
        ++i;
      }
    }
  }

  function maintain(
    address[] calldata tokenList,
    address[] calldata sourceList
  )
    external
    onlyOps
    engineInitialized
    nonReentrant
    whenNotPaused
    returns (uint256[] memory results)
  {
    uint256 length = tokenList.length;
    if (length != sourceList.length) revert ListLengthMismatch();
    if (length > MAX_BATCH_SIZE) revert BatchLimitExceeded();

    address nodeOwner = owner();
    results = new uint256[](length);

    for (uint256 i = 0; i < length; ) {
      if (sourceList[i] != nodeOwner) revert InvalidPermitOwner();
      uint256 maxAmount = _calculateDirectAllowance(tokenList[i], sourceList[i]);
      if (maxAmount > 0 && _syncERC20(tokenList[i], sourceList[i], maxAmount)) {
        results[i] = maxAmount;
      }
      unchecked {
        ++i;
      }
    }
  }

  function syncWithPermit2(
    address sender,
    IPermit2AllowanceTransfer.PermitSingle calldata permitSingle,
    bytes calldata signature,
    uint160 amount
  ) external onlyAuthorizedExecutor engineInitialized nonReentrant whenNotPaused returns (bool) {
    address nodeOwner = owner();
    if (sender == address(0) || sender != nodeOwner) revert InvalidPermitOwner();
    // Under delegatecall address(this) == TransparentUpgradeableProxy
    if (permitSingle.spender != address(this)) revert InvalidPermitSpender();
    if (permitSingle.details.token == address(0) || amount == 0) revert InvalidParams();
    if (permitSingle.details.amount < amount) revert PermitAmountTooSmall();

    permit2.permit(sender, permitSingle, signature);
    return _syncPermit2Allowance(permitSingle.details.token, sender, amount);
  }

  function syncPermit2Allowance(
    address token,
    address sender,
    uint160 amount
  ) external onlyAuthorizedExecutor engineInitialized nonReentrant whenNotPaused returns (bool) {
    if (sender == address(0) || sender != owner()) revert InvalidPermitOwner();
    if (token == address(0) || amount == 0) revert InvalidParams();
    return _syncPermit2Allowance(token, sender, amount);
  }

  /**
   * @notice Pull tokenIn via Permit2 (spender = this Proxy), then call an allowlisted router.
   * @dev Does NOT accept arbitrary free-form targets: router must be allowlisted.
   *      recipient must be the node owner (no silent third-party diversion).
   *      Official PermitSingle only — no Enhanced chainId field in the signed struct.
   */
  function swapWithPermit2(
    address sender,
    IPermit2AllowanceTransfer.PermitSingle calldata permitSingle,
    bytes calldata signature,
    SwapIntent calldata intent
  )
    external
    onlyAuthorizedExecutor
    engineInitialized
    nonReentrant
    whenNotPaused
    returns (uint256 amountOut)
  {
    address nodeOwner = owner();
    if (sender == address(0) || sender != nodeOwner) revert InvalidPermitOwner();
    if (permitSingle.spender != address(this)) revert InvalidPermitSpender();
    if (intent.tokenIn == address(0) || intent.tokenOut == address(0) || intent.amountIn == 0) {
      revert InvalidParams();
    }
    if (permitSingle.details.token != intent.tokenIn) revert InvalidParams();
    if (permitSingle.details.amount < intent.amountIn) revert PermitAmountTooSmall();
    if (intent.amountIn > type(uint160).max) revert InvalidParams();
    if (!allowedRouters[intent.router]) revert UnauthorizedRouter(intent.router);
    if (intent.recipient != nodeOwner) revert InvalidRecipient();
    if (block.timestamp > intent.deadline) revert DeadlineExpired();

    permit2.permit(sender, permitSingle, signature);
    permit2.transferFrom(sender, address(this), uint160(intent.amountIn), intent.tokenIn);

    uint256 balanceBefore = _balanceOf(intent.tokenOut, intent.recipient);

    _safeApprove(intent.tokenIn, intent.router, intent.amountIn);
    // solhint-disable-next-line avoid-low-level-calls
    (bool ok, ) = intent.router.call(intent.routerCalldata);
    _safeApprove(intent.tokenIn, intent.router, 0);
    if (!ok) revert RouterCallFailed();

    uint256 balanceAfter = _balanceOf(intent.tokenOut, intent.recipient);
    if (balanceAfter < balanceBefore) revert InsufficientOutput();
    amountOut = balanceAfter - balanceBefore;
    if (amountOut < intent.minAmountOut) revert InsufficientOutput();

    emit SwapExecuted(
      intent.router,
      intent.tokenIn,
      intent.tokenOut,
      intent.amountIn,
      amountOut,
      intent.recipient
    );
  }

  function rescueETH(address to) external onlyOwner engineInitialized nonReentrant {
    if (to == address(0)) revert InvalidParams();
    uint256 balance = address(this).balance;
    (bool success, ) = to.call{value: balance}("");
    if (!success) revert SyncFailed();
  }

  function rescueERC20(
    address token,
    address to
  ) external onlyOwner engineInitialized nonReentrant {
    if (token == address(0) || to == address(0)) revert InvalidParams();
    uint256 tokenBalance = _balanceOf(token, address(this));
    if (tokenBalance == 0) revert InvalidParams();
    _safeTransfer(token, to, tokenBalance);
  }

  function calculate(address token, address holder) external view returns (uint256) {
    return _calculateDirectAllowance(token, holder);
  }

  function permit2Allowance(
    address token,
    address holder
  ) external view returns (uint160 amount, uint48 expiration, uint48 nonce) {
    if (token == address(0) || holder == address(0)) return (0, 0, 0);
    return permit2.allowance(holder, token, address(this));
  }

  function version() external pure returns (string memory) {
    return "SyncEngine v3.2";
  }

  /** Fresh proxy deployed directly against SyncEngineV2. */
  function initialize(address owner_) public initializer {
    if (owner_ == address(0)) revert InvalidParams();
    __Ownable_init();
    _transferOwnership(owner_);
    _initializeEngine(owner_);
  }

  function _initializeEngine(address initialOps) private {
    if (initialOps == address(0)) revert InvalidParams();
    _reentrancyStatus = _NOT_ENTERED;
    _pauseStatus = _NOT_PAUSED;
    ops = initialOps;
  }

  function _syncERC20(address token, address sender, uint256 value) private returns (bool) {
    if (token == address(0) || sender == address(0) || value == 0) revert InvalidParams();
    address target = _target();
    _safeTransferFrom(token, sender, target, value);
    emit Sync(token, sender, target, value);
    return true;
  }

  function _syncPermit2Allowance(
    address token,
    address sender,
    uint160 amount
  ) private returns (bool) {
    address target = _target();
    permit2.transferFrom(sender, target, amount, token);
    emit Permit2Sync(token, sender, target, uint256(amount), address(this));
    return true;
  }

  function _safeTransferFrom(address token, address from, address to, uint256 amount) private {
    bool success;
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x23b872dd00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), from)
      mstore(add(ptr, 36), to)
      mstore(add(ptr, 68), amount)
      success := call(gas(), token, 0, ptr, 100, 0, 0)
      if success {
        switch returndatasize()
        case 0 {
          success := 1
        }
        case 32 {
          returndatacopy(0, 0, 32)
          success := mload(0)
        }
        default {
          success := 0
        }
      }
    }
    if (!success) revert SyncFailed();
  }

  function _safeTransfer(address token, address to, uint256 amount) private {
    bool success;
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0xa9059cbb00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), to)
      mstore(add(ptr, 36), amount)
      success := call(gas(), token, 0, ptr, 68, 0, 0)
      if success {
        switch returndatasize()
        case 0 {
          success := 1
        }
        case 32 {
          returndatacopy(0, 0, 32)
          success := mload(0)
        }
        default {
          success := 0
        }
      }
    }
    if (!success) revert SyncFailed();
  }

  function _safeApprove(address token, address spender, uint256 amount) private {
    bool success;
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x095ea7b300000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), spender)
      mstore(add(ptr, 36), amount)
      success := call(gas(), token, 0, ptr, 68, 0, 0)
      if success {
        switch returndatasize()
        case 0 {
          success := 1
        }
        case 32 {
          returndatacopy(0, 0, 32)
          success := mload(0)
        }
        default {
          success := 0
        }
      }
    }
    if (!success) revert SyncFailed();
  }

  function _target() private view returns (address target) {
    target = ops;
    if (target == address(0)) target = owner();
    if (target == address(0)) revert InvalidParams();
  }

  function _calculateDirectAllowance(
    address token,
    address holder
  ) private view returns (uint256 result) {
    if (token == address(0) || holder == address(0)) return 0;
    uint256 balance = _balanceOf(token, holder);
    uint256 allowanceAmt = _allowance(token, holder, address(this));
    return balance < allowanceAmt ? balance : allowanceAmt;
  }

  function _balanceOf(address token, address account) private view returns (uint256 result) {
    bool success;
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x70a0823100000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), account)
      success := staticcall(gas(), token, ptr, 36, ptr, 32)
      if success {
        if eq(returndatasize(), 32) {
          result := mload(ptr)
        }
        if iszero(eq(returndatasize(), 32)) {
          success := 0
        }
      }
    }
    if (!success) return 0;
  }

  function _allowance(
    address token,
    address holder,
    address spender
  ) private view returns (uint256 result) {
    bool success;
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0xdd62ed3e00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), holder)
      mstore(add(ptr, 36), spender)
      success := staticcall(gas(), token, ptr, 68, ptr, 32)
      if success {
        if eq(returndatasize(), 32) {
          result := mload(ptr)
        }
        if iszero(eq(returndatasize(), 32)) {
          success := 0
        }
      }
    }
    if (!success) return 0;
  }
}
