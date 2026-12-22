// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Level3PolicySpender} from "./Level3PolicySpender.sol";
import {Level3PolicyTypes} from "./Level3PolicyTypes.sol";

/**
 * @title Level3PolicyFactory
 * @notice Deploys immutable Level3PolicySpender instances via CREATE2.
 *         New deployments never mutate prior spenders' policy meaning.
 */
contract Level3PolicyFactory {
    event PolicySpenderDeployed(
        address indexed spender, address indexed owner, address indexed token, bytes32 policyHash, bytes32 salt
    );

    function deploy(Level3PolicyTypes.Policy calldata policy, bytes32 salt) external returns (address spender) {
        spender = address(new Level3PolicySpender{salt: salt}(policy));
        emit PolicySpenderDeployed(spender, policy.owner, policy.token, Level3PolicySpender(spender).POLICY_HASH(), salt);
    }

    function predictAddress(Level3PolicyTypes.Policy calldata policy, bytes32 salt)
        external
        view
        returns (address)
    {
        bytes32 initCodeHash =
            keccak256(abi.encodePacked(type(Level3PolicySpender).creationCode, abi.encode(policy)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initCodeHash)))));
    }
}
