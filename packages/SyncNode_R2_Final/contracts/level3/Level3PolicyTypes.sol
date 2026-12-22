// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice Shared types for the Level 3 V6.2 non-upgradeable policy spender.
library Level3PolicyTypes {
    enum AuthorizationMode {
        PER_OPERATION,
        STANDING
    }

    /// @dev One deployment = one immutable policy. Fields never change after construction.
    struct Policy {
        address owner;
        address token;
        address permit2;
        address treasury;
        address operator;
        address guardian;
        uint256 maxPerOperation;
        uint256 maxPerDay;
        uint256 lifetimeBudget;
        uint48 expiration;
        AuthorizationMode mode;
        bytes32 permittedOperations;
        uint256 version;
    }

    /// @dev Owner-signed instruction required for every PER_OPERATION pull.
    struct Operation {
        bytes32 policyHash;
        address owner;
        address token;
        address recipient;
        uint256 amount;
        bytes32 operationType;
        uint256 nonce;
        uint48 deadline;
    }

    bytes32 internal constant POLICY_TYPEHASH = keccak256(
        "Policy(address owner,address token,address permit2,address treasury,address operator,address guardian,"
        "uint256 maxPerOperation,uint256 maxPerDay,uint256 lifetimeBudget,uint48 expiration,uint8 mode,"
        "bytes32 permittedOperations,uint256 version)"
    );

    bytes32 internal constant OPERATION_TYPEHASH = keccak256(
        "Operation(bytes32 policyHash,address owner,address token,address recipient,uint256 amount,"
        "bytes32 operationType,uint256 nonce,uint48 deadline)"
    );

    function hashPolicy(Policy memory p) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                POLICY_TYPEHASH,
                p.owner,
                p.token,
                p.permit2,
                p.treasury,
                p.operator,
                p.guardian,
                p.maxPerOperation,
                p.maxPerDay,
                p.lifetimeBudget,
                p.expiration,
                uint8(p.mode),
                p.permittedOperations,
                p.version
            )
        );
    }

    function hashOperation(Operation memory op) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                OPERATION_TYPEHASH,
                op.policyHash,
                op.owner,
                op.token,
                op.recipient,
                op.amount,
                op.operationType,
                op.nonce,
                op.deadline
            )
        );
    }
}
