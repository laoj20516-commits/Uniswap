// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice The ERC-20 + EIP-2612 surface BoundedSpender relies on.
interface IERC20Permit {
    function allowance(address owner, address spender) external view returns (uint256);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    function nonces(address owner) external view returns (uint256);

    function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external;
}
