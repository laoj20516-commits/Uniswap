// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Controlled4337Account} from "./Controlled4337Account.sol";

/**
 * @title Controlled4337AccountFactory
 * @notice Deploys one Controlled4337Account generation: the implementation (pinned EntryPoint,
 *         expected paymaster, Permit2) is created here, and every account is its EIP-1167 clone at
 *         a CREATE2 address derived from (controller, salt). `createAccount` is the v0.7
 *         `factory` / `factoryData` target of an account's first UserOperation and is idempotent,
 *         so anyone may deploy an account early: it is bound to its controller either way.
 */
contract Controlled4337AccountFactory {
    Controlled4337Account public immutable accountImplementation;

    event AccountCreated(address indexed account, address indexed controller, uint256 salt);

    constructor(IEntryPoint entryPoint, address expectedPaymaster, address permit2) {
        accountImplementation = new Controlled4337Account(entryPoint, expectedPaymaster, permit2);
    }

    function createAccount(address controller, uint256 salt) external returns (Controlled4337Account account) {
        address predicted = getAddress(controller, salt);
        if (predicted.code.length != 0) return Controlled4337Account(predicted);
        account = Controlled4337Account(
            Clones.cloneDeterministic(address(accountImplementation), _salt(controller, salt))
        );
        account.initialize(controller);
        emit AccountCreated(address(account), controller, salt);
    }

    function getAddress(address controller, uint256 salt) public view returns (address) {
        return Clones.predictDeterministicAddress(address(accountImplementation), _salt(controller, salt));
    }

    function _salt(address controller, uint256 salt) private pure returns (bytes32) {
        return keccak256(abi.encode(controller, salt));
    }
}
