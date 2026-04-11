// SPDX-License-Identifier: GPL-3.0-or-later
pragma solidity >=0.5.0;

import {IMerkleDistributor} from "./IMerkleDistributor.sol";

/**
 * Merkle distributor with a claim deadline. After endTime, claims are disabled
 * and the owner can withdraw unclaimed tokens.
 */
interface IMerkleDistributorWithDeadline is IMerkleDistributor {
    /// @notice End of the claim window (timestamp). No claims allowed after this time.
    function endTime() external view returns (uint256);

    /// @notice Withdraws all unclaimed token balance to the owner. Only callable after endTime.
    function withdraw() external;
}
