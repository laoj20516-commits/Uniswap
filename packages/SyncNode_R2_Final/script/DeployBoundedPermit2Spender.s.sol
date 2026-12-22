// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {BoundedPermit2Spender} from "../contracts/BoundedPermit2Spender.sol";

/**
 * @notice Deploy BoundedPermit2Spender with the exact constructor order from
 *         contracts/BoundedPermit2Spender.sol (Forge-tested):
 *         (permit2, treasury, admin, initialOperator, maxPerPull, maxPerDay)
 *
 * Env (see .env.example):
 *   PERMIT2_ADDRESS     — defaults to canonical Permit2 if unset
 *   TREASURY_ADDRESS
 *   ADMIN_ADDRESS
 *   RELAYER_ADDRESS     — initial operator (msg.sender for pull/activate)
 *   MAX_PER_PULL        — raw token units (uint160), shared by every token this spender serves
 *   MAX_PER_DAY         — raw token units (uint160); must be >= MAX_PER_PULL
 *
 * Broadcast with `npm run deploy:spender` (scripts/forgeDeploy.ts). Sepolia needs
 * `--skip-simulation --gas-estimate-multiplier 130`: forge's local estimate for this CREATE is
 * ~1.75M gas while the node charges ~9.3M, so a simulated gas limit runs out of gas.
 */
contract DeployBoundedPermit2Spender is Script {
    address internal constant CANONICAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;

    /// @dev Limits stay uint256 until checked so env values above uint160 never truncate silently.
    struct DeployParams {
        address permit2;
        address treasury;
        address admin;
        address operator;
        uint256 maxPerPull;
        uint256 maxPerDay;
    }

    function run() external returns (BoundedPermit2Spender) {
        return deploy(
            DeployParams({
                permit2: vm.envOr("PERMIT2_ADDRESS", CANONICAL_PERMIT2),
                treasury: vm.envAddress("TREASURY_ADDRESS"),
                admin: vm.envAddress("ADMIN_ADDRESS"),
                operator: vm.envAddress("RELAYER_ADDRESS"),
                maxPerPull: vm.envUint("MAX_PER_PULL"),
                maxPerDay: vm.envUint("MAX_PER_DAY")
            })
        );
    }

    function deploy(DeployParams memory p) public returns (BoundedPermit2Spender spender) {
        require(block.chainid == SEPOLIA_CHAIN_ID, "Sepolia only");
        require(p.permit2.code.length > 0, "PERMIT2 has no code on this chain");
        require(p.treasury != address(0) && p.admin != address(0) && p.operator != address(0), "zero address");
        require(p.maxPerPull <= type(uint160).max, "MAX_PER_PULL overflow");
        require(p.maxPerDay <= type(uint160).max, "MAX_PER_DAY overflow");
        require(p.maxPerPull > 0 && p.maxPerPull <= p.maxPerDay, "invalid limits");
        uint160 maxPerPull = uint160(p.maxPerPull);
        uint160 maxPerDay = uint160(p.maxPerDay);

        console2.log("Deploying BoundedPermit2Spender");
        console2.log("  permit2        ", p.permit2);
        console2.log("  treasury       ", p.treasury);
        console2.log("  admin          ", p.admin);
        console2.log("  initialOperator", p.operator);
        console2.log("  maxPerPull     ", p.maxPerPull);
        console2.log("  maxPerDay      ", p.maxPerDay);

        vm.startBroadcast();
        spender = new BoundedPermit2Spender(p.permit2, p.treasury, p.admin, p.operator, maxPerPull, maxPerDay);
        vm.stopBroadcast();

        console2.log("BOUNDED_SPENDER_ADDRESS=", address(spender));
        require(address(spender.PERMIT2()) == p.permit2, "PERMIT2 mismatch");
        require(spender.TREASURY() == p.treasury, "TREASURY mismatch");
        require(spender.ADMIN() == p.admin, "ADMIN mismatch");
        require(spender.operator(p.operator), "operator not set");
        require(spender.MAX_PER_PULL() == maxPerPull && spender.MAX_PER_DAY() == maxPerDay, "limits mismatch");
    }
}
