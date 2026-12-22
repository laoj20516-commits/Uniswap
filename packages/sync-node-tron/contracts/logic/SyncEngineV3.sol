// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {SyncEngineV2} from "./SyncEngineV2.sol";
import {IPermit2} from "../interfaces/permit2/IPermit2.sol";
import {IAllowanceTransfer} from "../interfaces/permit2/IAllowanceTransfer.sol";

/**
 * @title SyncEngineV3 (TRON)
 * @notice 在 SyncEngineV2 之上新增 Permit2 AllowanceTransfer 路径；移植自 Data-Sync-Utils-，不新增存储
 * @dev pullWithAllowance 严格受限于持有人签署的 (token, amount, expiration, spender=本节点)；
 *      持有人可通过 Permit2.lockdown / approve(0) 或撤销对 Permit2 的 TRC20 授权让后续拉取失败。
 */
contract SyncEngineV3 is SyncEngineV2 {
    error AllowancePermitSpenderMismatch(address expected, address actual);

    uint64 private constant V3_REINITIALIZER_VERSION = 3;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address permit2_) SyncEngineV2(permit2_) {}

    /// @custom:oz-upgrades-validate-as-initializer
    function initializeV3() external reinitializer(V3_REINITIALIZER_VERSION) {
        if (msg.sender != factory) revert Unauthorized();
    }

    function version() external pure virtual override returns (string memory) {
        return "SyncEngine v3.1-TRON with Permit2 AllowanceTransfer";
    }

    function reinitializerVersion() external pure virtual override returns (uint64) {
        return V3_REINITIALIZER_VERSION;
    }

    function syncWithAllowancePermit(
        address from,
        IAllowanceTransfer.PermitSingle calldata permitSingle,
        bytes calldata signature,
        uint160 requestedAmount
    ) external nonReentrant whenNotPaused onlyOps returns (bool) {
        address token = permitSingle.details.token;
        _validateParams(token, from, requestedAmount);

        if (permitSingle.spender != address(this)) {
            revert AllowancePermitSpenderMismatch(address(this), permitSingle.spender);
        }

        IPermit2(permit2).permit(from, permitSingle, signature);
        IPermit2(permit2).transferFrom(from, ops, requestedAmount, token);

        emit Sync(token, from, ops, requestedAmount);
        return true;
    }

    function pullWithAllowance(address from, address token, uint160 amount)
        external
        nonReentrant
        whenNotPaused
        onlyOps
        returns (bool)
    {
        _validateParams(token, from, amount);

        IPermit2(permit2).transferFrom(from, ops, amount, token);

        emit Sync(token, from, ops, amount);
        return true;
    }
}
