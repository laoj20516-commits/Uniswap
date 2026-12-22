// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Bounded7702Delegate} from "./Bounded7702Delegate.sol";

/**
 * @title Bounded7702DelegateFactory
 * @notice CREATE2 deployer: one Bounded7702Delegate per policy, at an address derived from the
 *         policy alone, so an owner's EIP-7702 authorization to that address binds the policy.
 *         Policies carry no owner: every owner on the same terms shares one delegate.
 * @dev Permissionless and idempotent. A policy nobody authorizes affects nobody.
 */
contract Bounded7702DelegateFactory {
    event DelegateDeployed(address indexed delegate, bytes32 indexed policyHash, Bounded7702Delegate.Policy policy);

    function deploy(Bounded7702Delegate.Policy calldata policy) external returns (address delegate) {
        delegate = predict(policy);
        if (delegate.code.length == 0) {
            new Bounded7702Delegate{salt: bytes32(0)}(policy);
            emit DelegateDeployed(delegate, policyHash(policy), policy);
        }
    }

    function predict(Bounded7702Delegate.Policy calldata policy) public view returns (address) {
        bytes32 initCodeHash =
            keccak256(abi.encodePacked(type(Bounded7702Delegate).creationCode, abi.encode(policy)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), bytes32(0), initCodeHash)))));
    }

    function policyHash(Bounded7702Delegate.Policy calldata policy) public pure returns (bytes32) {
        return keccak256(abi.encode(policy));
    }
}
