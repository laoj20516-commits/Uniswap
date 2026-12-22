// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {E2EPermitToken} from "../test/mocks/E2EPermitToken.sol";

/**
 * @notice Sepolia-only test token for the SyncNode E2E (6 decimals, EIP-2612). Never use it as a
 *         production token.
 *
 * Env: E2E_OWNER_ADDRESS (receives the mint), E2E_MINT_AMOUNT (raw units).
 */
contract DeployE2EPermitToken is Script {
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;

    function run() external returns (E2EPermitToken token) {
        require(block.chainid == SEPOLIA_CHAIN_ID, "Sepolia only");
        address owner = vm.envAddress("E2E_OWNER_ADDRESS");
        uint256 amount = vm.envUint("E2E_MINT_AMOUNT");
        require(owner != address(0) && amount > 0, "invalid mint");

        vm.startBroadcast();
        token = new E2EPermitToken(msg.sender);
        token.mint(owner, amount);
        vm.stopBroadcast();

        require(token.balanceOf(owner) == amount, "mint mismatch");
        console2.log("E2E_TOKEN_ADDRESS=", address(token));
    }
}
