// SPDX-License-Identifier: GPL-3.0-or-later
pragma solidity ^0.8.24;

import {MigratorImmutables}         from "../modules/MigratorImmutables.sol";
import {INonfungiblePositionManager} from "@laotl5342/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol";
import {Actions}                    from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {IERC721Permit}              from "@laotl5342/v3-periphery/contracts/interfaces/IERC721Permit.sol";
import {CalldataDecoder}            from "@uniswap/v4-periphery/src/libraries/CalldataDecoder.sol";

/// @title V3 → V4 Migrator
/// @notice Migrates Uniswap-V3 liquidity positions into the V4 hook architecture
abstract contract V3ToV4Migrator is MigratorImmutables {
    using CalldataDecoder for bytes;

    error InvalidAction(bytes4 action);
    error OnlyMintAllowed();
    error NotAuthorizedForToken(uint256 tokenId);

    /* -------------------------------------------------------------------------- */
    /*                    ── internal helpers: V3 Position ──                     */
    /* -------------------------------------------------------------------------- */

    function _isValidAction(bytes4 selector) private pure returns (bool) {
        return selector == INonfungiblePositionManager.decreaseLiquidity.selector
            || selector == INonfungiblePositionManager.collect.selector
            || selector == INonfungiblePositionManager.burn.selector;
    }

    function _isAuthorizedForToken(address caller, uint256 tokenId) private view returns (bool) {
        address owner = V3_POSITION_MANAGER.ownerOf(tokenId);
        return caller == owner
            || V3_POSITION_MANAGER.getApproved(tokenId) == caller
            || V3_POSITION_MANAGER.isApprovedForAll(owner, caller);
    }

    /* -------------------------------------------------------------------------- */
    /*                                  checks                                    */
    /* -------------------------------------------------------------------------- */

    function _checkV3PermitCall(bytes calldata inputs) internal pure {
        bytes4 selector;
        assembly { selector := calldataload(inputs.offset) }
        if (selector != IERC721Permit.permit.selector) revert InvalidAction(selector);
    }

    function _checkV3PositionManagerCall(bytes calldata inputs, address caller) internal view {
        bytes4 selector;
        assembly { selector := calldataload(inputs.offset) }
        if (!_isValidAction(selector)) revert InvalidAction(selector);

        uint256 tokenId;
        assembly { tokenId := calldataload(add(inputs.offset, 0x04)) } // first arg after selector
        if (!_isAuthorizedForToken(caller, tokenId)) revert NotAuthorizedForToken(tokenId);
    }

    /// @dev 仅允许 `modifyLiquidities`-MINT；更细粒度验证留作 TODO
    function _checkV4PositionManagerCall(bytes calldata inputs) internal view {
        bytes4 selector;
        assembly { selector := calldataload(inputs.offset) }
        if (selector != V4_POSITION_MANAGER.modifyLiquidities.selector) {
            revert InvalidAction(selector);
        }

        // future work: decode `(bytes unlockData, uint256 deadline)` and
        // ensure `actions[]` 只包含 `Actions.MINT`.
    }
}
