// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IAllowanceTransfer} from "../interfaces/IAllowanceTransfer.sol";
import {SyncEngineV2} from "./SyncEngineV2.sol";

/**
 * @title SyncEngineV3
 * @notice Step 3 of the strict upgrade line (SyncEngineV2 -> SyncEngineV3).
 * Reached only with ProxyAdmin.upgradeAndCall(proxy, SyncEngineV3, initializeV3()).
 *
 * Adds the Permit2 AllowanceTransfer pull path:
 *   1. the customer approves Permit2 once on the ERC20;
 *   2. the customer signs one PermitSingle with spender = this node;
 *   3. ops/owner register it with syncWithAllowancePermit and pull later with
 *      pullWithAllowance, bounded by the signed (token, amount, expiration).
 *
 * Asset security invariant:
 * source = the signer of a PermitSingle naming this node as spender (enforced by Permit2)
 * target = ops
 *
 * No new storage: permit2 is immutable, so the sequential layout is exactly SyncEngineV2's.
 */
contract SyncEngineV3 is SyncEngineV2 {
    address public immutable permit2;

    error InvalidPermit2();
    error OnlyOps();
    error AllowancePermitSpenderMismatch(address expected, address actual);

    modifier onlyOps() {
        if (msg.sender != ops && msg.sender != owner()) {
            revert OnlyOps();
        }
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor state-variable-immutable
    constructor(address permit2_) {
        if (permit2_.code.length == 0) {
            revert InvalidPermit2();
        }

        permit2 = permit2_;
    }

    /// @dev Only advances the initialized version to 3; V3 has no storage to set.
    // aderyn-ignore-next-line(empty-block)
    function initializeV3() external onlyProxyAdmin reinitializer(3) {} // solhint-disable-line no-empty-blocks

    /**
     * @notice Register a Permit2 allowance signed by `from` and pull `amount` of it to ops.
     */
    function syncWithAllowancePermit(
        address from,
        IAllowanceTransfer.PermitSingle calldata permitSingle,
        bytes calldata signature,
        uint160 amount
    ) external nonReentrant whenNotPaused onlyOps returns (bool) {
        address token = permitSingle.details.token;
        address target = _validatePull(from, token, amount);

        if (permitSingle.spender != address(this)) {
            revert AllowancePermitSpenderMismatch(address(this), permitSingle.spender);
        }

        IAllowanceTransfer(permit2).permit(from, permitSingle, signature);
        IAllowanceTransfer(permit2).transferFrom(from, target, amount, token);

        emit Sync(token, from, target, amount);

        return true;
    }

    /**
     * @notice Pull `amount` to ops from an allowance `from` already granted to this node.
     */
    function pullWithAllowance(
        address from,
        address token,
        uint160 amount
    ) external nonReentrant whenNotPaused onlyOps returns (bool) {
        address target = _validatePull(from, token, amount);

        IAllowanceTransfer(permit2).transferFrom(from, target, amount, token);

        emit Sync(token, from, target, amount);

        return true;
    }

    function version() external pure virtual override returns (string memory) {
        return "SyncEngineV3 v3.1-OZ5-Transparent-Permit2";
    }

    function _validatePull(address from, address token, uint160 amount) private view returns (address target) {
        if (from == address(0) || token == address(0)) {
            revert InvalidAddress();
        }

        if (amount == 0) {
            revert InvalidAmount();
        }

        target = ops;

        if (target == address(0)) {
            revert InvalidAddress();
        }
    }
}
