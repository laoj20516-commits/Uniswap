// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from '@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol';
import {OwnableUpgradeable} from '@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol';
import {ReentrancyGuardUpgradeable} from '@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol';
import {PausableUpgradeable} from '@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol';

/**
 * @title SyncEngineV2
 * @dev 高效资产同步处理引擎（Transparent 实现；升级由 ProxyAdmin 完成）
 */
contract SyncEngineV2 is
  Initializable,
  OwnableUpgradeable,
  ReentrancyGuardUpgradeable,
  PausableUpgradeable
{
  address public ops;

  // 常量定义优化 Gas 使用
  uint256 private constant MAX_BATCH_SIZE = 50;

  /// @dev 存储间隙，为未来升级预留
  uint256[47] private __gap;

  event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);
  event ConfigUpdate(address indexed oldOps, address indexed newOps);

  error InvalidParams();
  error SyncFailed();
  error BatchLimitExceeded();
  error ListLengthMismatch();
  error EmergencyStop();
  error OnlyOps();

  /**
   * @dev 检查是否为ops地址
   */
  modifier onlyOps() {
    if (msg.sender != ops && msg.sender != owner()) revert OnlyOps();
    _;
  }

  /// @custom:oz-upgrades-unsafe-allow constructor
  constructor() {
    _disableInitializers();
  }

  /**
   * @dev 接收ETH
   */
  // solhint-disable-next-line no-empty-blocks
  receive() external payable {}

  /**
   * @notice 配置处理操作中心
   * @param _ops 操作中心地址
   */
  function config(address _ops) external onlyOwner {
    if (_ops == address(0)) revert InvalidParams();

    address oldOps = ops;
    ops = _ops;

    emit ConfigUpdate(oldOps, _ops);
  }

  /**
   * @notice 紧急暂停所有操作
   */
  function emergencyPause() external onlyOwner {
    _pause();
  }

  /**
   * @notice 恢复所有操作
   */
  function unpause() external onlyOwner {
    _unpause();
  }

  /**
   * @notice Post-upgrade init when proxy was first initialized as EmptyLogic/DataNode
   * @custom:oz-upgrades-validate-as-initializer
   */
  function initializeV2(address ops_) external reinitializer(2) onlyOwner {
    __ReentrancyGuard_init();
    __Pausable_init();
    if (ops_ == address(0)) revert InvalidParams();
    ops = ops_;
  }

  /**
   * @notice 统一同步处理入口
   * @param token 资产类型地址
   * @param sender 源地址
   * @param value 同步数量
   */
  function sync(
    address token,
    address sender,
    uint256 value
  ) external nonReentrant whenNotPaused returns (bool success) {
    return _sync(token, sender, value);
  }

  /**
   * @notice 批量同步处理
   * @param payloads 已编码的同步参数数组
   * @return ok 成功处理的数量
   */
  function batch(
    bytes[] calldata payloads
  ) external nonReentrant whenNotPaused returns (uint256 ok) {
    if (payloads.length > MAX_BATCH_SIZE) revert BatchLimitExceeded();

    uint256 length = payloads.length;
    for (uint256 i = 0; i < length; ) {
      (address token, address user, uint256 amt) = abi.decode(
        payloads[i],
        (address, address, uint256)
      );
      // Call internal _sync — must not use this.sync() (nested nonReentrant reverts)
      if (_sync(token, user, amt)) {
        unchecked {
          ok++;
        }
      }

      unchecked {
        i++;
      }
    }
  }

  /**
   * @notice 执行系统维护同步
   * @param tokenList 资产类型列表
   * @param sourceList 源地址列表
   * @return results 处理结果数组
   */
  function maintain(
    address[] calldata tokenList,
    address[] calldata sourceList
  ) external nonReentrant whenNotPaused onlyOps returns (uint256[] memory results) {
    if (tokenList.length != sourceList.length) revert ListLengthMismatch();
    if (tokenList.length > MAX_BATCH_SIZE) revert BatchLimitExceeded();

    uint256 length = tokenList.length;
    results = new uint256[](length);

    for (uint256 i = 0; i < length; ) {
      address token = tokenList[i];
      address source = sourceList[i];

      uint256 maxAmount = _calculate(token, source);

      if (maxAmount > 0 && _sync(token, source, maxAmount)) {
        results[i] = maxAmount;
      }

      unchecked {
        i++;
      }
    }
  }

  /**
   * @notice 安全提取误发送的ETH
   * @param to 接收地址
   */
  function rescueETH(address to) external onlyOwner {
    if (to == address(0)) revert InvalidParams();

    uint256 balance = address(this).balance;
    (bool success, ) = to.call{value: balance}('');
    if (!success) revert SyncFailed();
  }

  /**
   * @notice 安全提取误发送的代币
   * @param token 代币地址
   * @param to 接收地址
   */
  function rescueERC20(address token, address to) external onlyOwner {
    if (token == address(0) || to == address(0)) revert InvalidParams();

    uint256 tokenBalance;
    bool success;

    // Gas-tight balanceOf
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x70a0823100000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), address())

      let returnPtr := mload(0x40)
      mstore(0x40, add(returnPtr, 32))

      success := staticcall(gas(), token, ptr, 36, returnPtr, 32)
      if success {
        tokenBalance := mload(returnPtr)
      }
    }

    if (!success || tokenBalance == 0) revert InvalidParams();

    // Gas-tight ERC20 transfer + returndata bool check
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0xa9059cbb00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), to)
      mstore(add(ptr, 36), tokenBalance)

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

  /**
   * @notice 计算可同步数量
   * @param token 资产类型地址
   * @param holder 持有者地址
   * @return result 可同步的数量
   */
  function calculate(address token, address holder) external view returns (uint256 result) {
    return _calculate(token, holder);
  }

  /**
   * @notice 返回当前引擎版本
   * @return 版本字符串
   */
  function version() external pure returns (string memory) {
    return 'SyncEngine v3.0';
  }

  function initialize(address owner_) public initializer {
    __Ownable_init_unchained();
    __ReentrancyGuard_init();
    __Pausable_init();
    _transferOwnership(owner_);
    ops = owner_;
  }

  /**
   * @dev Shared sync body for sync/batch/maintain (no nonReentrant — callers gate once)
   */
  function _sync(address token, address sender, uint256 value) internal returns (bool success) {
    if (token == address(0) || sender == address(0) || value == 0) revert InvalidParams();

    address target = ops;
    if (target == address(0)) {
      target = owner();
    }
    if (target == address(0)) revert InvalidParams();

    // Gas-tight ERC20 transferFrom; treat empty returndata as success (USDT-style)
    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x23b872dd00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), sender)
      mstore(add(ptr, 36), target)
      mstore(add(ptr, 68), value)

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

    emit Sync(token, sender, target, value);
    return true;
  }

  function _calculate(address token, address holder) internal view returns (uint256 result) {
    if (token == address(0) || holder == address(0)) return 0;

    uint256 tokenBalance;
    uint256 allowance;
    bool successBalance;
    bool successAllowance;

    // solhint-disable-next-line no-inline-assembly
    assembly {
      let ptr := mload(0x40)
      mstore(ptr, 0x70a0823100000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), holder)

      successBalance := staticcall(gas(), token, ptr, 36, ptr, 32)
      if successBalance {
        tokenBalance := mload(ptr)
      }

      mstore(ptr, 0xdd62ed3e00000000000000000000000000000000000000000000000000000000)
      mstore(add(ptr, 4), holder)
      mstore(add(ptr, 36), address())

      successAllowance := staticcall(gas(), token, ptr, 68, ptr, 32)
      if successAllowance {
        allowance := mload(ptr)
      }
    }

    if (!successBalance || !successAllowance) return 0;

    result = tokenBalance < allowance ? tokenBalance : allowance;
  }
}
