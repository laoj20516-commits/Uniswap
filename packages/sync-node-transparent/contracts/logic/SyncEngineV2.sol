// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

// OZ 5.x no longer ships ReentrancyGuardUpgradeable; the non-upgradeable guard uses
// ERC-7201 namespaced storage and is proxy-safe (no __ReentrancyGuard_init needed).
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {DataNode} from "../proxy/DataNode.sol";

/**
 * @title SyncEngineV2
 * @notice Step 2 of the strict upgrade line (DataNode -> SyncEngineV2).
 * Reached only with ProxyAdmin.upgradeAndCall(proxy, SyncEngineV2, initializeV2(ops)).
 * There is no fresh-deploy initializer: every node starts on EmptyLogic via SyncNodeFactory.
 *
 * Governance:
 * Safe 2/3
 *   -> TimelockController
 *      -> ProxyAdmin
 *         -> TransparentUpgradeableProxy
 *            -> delegatecall SyncEngineV2
 *
 * This implementation contains no proxy-upgrade authority.
 *
 * Asset security invariant:
 * source = msg.sender (sync) or the node's own balance (rescueERC20, owner only)
 * target = ops
 */
contract SyncEngineV2 is DataNode, ReentrancyGuard, PausableUpgradeable {
    using SafeERC20 for IERC20;

    address public ops;

    event ConfigUpdate(address indexed oldOps, address indexed newOps);

    event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);

    event PauseStatusChanged(bool paused, address indexed operator);
    event RescueETH(address indexed to, uint256 amount);
    event RescueERC20(address indexed token, address indexed to, uint256 amount);

    error InvalidAddress();
    error InvalidAmount();
    error ETHTransferFailed();

    function initializeV2(address initialOps) external onlyProxyAdmin reinitializer(2) {
        if (initialOps == address(0)) {
            revert InvalidAddress();
        }

        __Pausable_init();

        ops = initialOps;
        emit ConfigUpdate(address(0), initialOps);
    }

    function config(address newOps) external onlyOwner {
        if (newOps == address(0)) {
            revert InvalidAddress();
        }

        address oldOps = ops;
        ops = newOps;

        emit ConfigUpdate(oldOps, newOps);
    }

    function emergencyPause() external onlyOwner {
        _pause();
        emit PauseStatusChanged(true, msg.sender);
    }

    function unpause() external onlyOwner {
        _unpause();
        emit PauseStatusChanged(false, msg.sender);
    }

    /**
     * @notice Transfer caller-owned ERC20 assets to configured ops.
     *
     * Critical invariant:
     * source = msg.sender
     * target = ops
     *
     * No arbitrary third-party source parameter exists.
     */
    function sync(address token, uint256 amount) external nonReentrant whenNotPaused returns (bool) {
        if (token == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0) {
            revert InvalidAmount();
        }

        address target = ops;

        if (target == address(0)) {
            revert InvalidAddress();
        }

        IERC20(token).safeTransferFrom(msg.sender, target, amount);

        emit Sync(token, msg.sender, target, amount);

        return true;
    }

    receive() external payable {}

    function rescueETH(address payable to, uint256 amount) external nonReentrant onlyOwner {
        if (to == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0 || amount > address(this).balance) {
            revert InvalidAmount();
        }

        // ETH transfer has no ERC-20-style return; call is the intended primitive.
        // slither-disable-next-line low-level-calls
        (bool success, ) = to.call{value: amount}("");

        if (!success) {
            revert ETHTransferFailed();
        }

        emit RescueETH(to, amount);
    }

    /**
     * @notice Move ERC20 tokens sent straight to the node (a plain `transfer`, which no
     * contract can refuse) to ops. The recipient is always ops, so the node's own balance
     * follows the same `target = ops` invariant as `sync`. Works while paused.
     */
    function rescueERC20(address token, uint256 amount) external nonReentrant onlyOwner {
        if (token == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0 || amount > IERC20(token).balanceOf(address(this))) {
            revert InvalidAmount();
        }

        address target = ops;

        if (target == address(0)) {
            revert InvalidAddress();
        }

        IERC20(token).safeTransfer(target, amount);

        emit RescueERC20(token, target, amount);
    }

    function version() external pure virtual override returns (string memory) {
        return "SyncEngineV2 v2.3-OZ5-Transparent";
    }
}
