// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {BoundedSpender} from "../contracts/BoundedSpender.sol";

/**
 * @notice Deploy BoundedSpender with the exact constructor order from
 *         contracts/BoundedSpender.sol (Forge-tested):
 *         (permit2, treasury, admin, initialOperator, maxPerPull, maxPerDay, erc2612AuthorizationTtl)
 *
 * Env (see .env.example):
 *   PERMIT2_ADDRESS                    — defaults to canonical Permit2 if unset
 *   TREASURY_ADDRESS
 *   ADMIN_ADDRESS
 *   RELAYER_ADDRESS                    — initial operator (msg.sender for pull/activate)
 *   MAX_PER_PULL                       — raw token units (uint160), shared by every token
 *   MAX_PER_DAY                        — raw token units (uint160); must be >= MAX_PER_PULL
 *   ERC2612_AUTHORIZATION_TTL_SECONDS  — lifetime of an EIP-2612 direct authorization;
 *                                        defaults to 30 days, at most 365 days
 *
 * Broadcast with `npm run deploy:bounded-spender` (scripts/forgeDeploy.ts), which adds
 * `--skip-simulation --gas-estimate-multiplier 130` for Sepolia (see DeployBoundedPermit2Spender).
 */
contract DeployBoundedSpender is Script {
    address internal constant CANONICAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;
    uint256 internal constant DEFAULT_TTL = 30 days;

    /// @dev Numbers stay uint256 until checked so env values never truncate silently.
    struct DeployParams {
        address permit2;
        address treasury;
        address admin;
        address operator;
        uint256 maxPerPull;
        uint256 maxPerDay;
        uint256 erc2612AuthorizationTtl;
    }

    function run() external returns (BoundedSpender) {
        return deploy(
            DeployParams({
                permit2: vm.envOr("PERMIT2_ADDRESS", CANONICAL_PERMIT2),
                treasury: vm.envAddress("TREASURY_ADDRESS"),
                admin: vm.envAddress("ADMIN_ADDRESS"),
                operator: vm.envAddress("RELAYER_ADDRESS"),
                maxPerPull: vm.envUint("MAX_PER_PULL"),
                maxPerDay: vm.envUint("MAX_PER_DAY"),
                erc2612AuthorizationTtl: vm.envOr("ERC2612_AUTHORIZATION_TTL_SECONDS", DEFAULT_TTL)
            })
        );
    }

    function deploy(DeployParams memory p) public returns (BoundedSpender spender) {
        require(block.chainid == SEPOLIA_CHAIN_ID, "Sepolia only");
        require(p.permit2.code.length > 0, "PERMIT2 has no code on this chain");
        require(p.treasury != address(0) && p.admin != address(0) && p.operator != address(0), "zero address");
        require(p.maxPerPull <= type(uint160).max, "MAX_PER_PULL overflow");
        require(p.maxPerDay <= type(uint160).max, "MAX_PER_DAY overflow");
        require(p.maxPerPull > 0 && p.maxPerPull <= p.maxPerDay, "invalid limits");
        require(p.erc2612AuthorizationTtl > 0 && p.erc2612AuthorizationTtl <= 365 days, "invalid TTL");
        uint160 maxPerPull = uint160(p.maxPerPull);
        uint160 maxPerDay = uint160(p.maxPerDay);
        uint48 ttl = uint48(p.erc2612AuthorizationTtl);

        console2.log("Deploying BoundedSpender");
        console2.log("  permit2        ", p.permit2);
        console2.log("  treasury       ", p.treasury);
        console2.log("  admin          ", p.admin);
        console2.log("  initialOperator", p.operator);
        console2.log("  maxPerPull     ", p.maxPerPull);
        console2.log("  maxPerDay      ", p.maxPerDay);
        console2.log("  erc2612AuthTtl ", p.erc2612AuthorizationTtl);

        vm.startBroadcast();
        spender = new BoundedSpender(p.permit2, p.treasury, p.admin, p.operator, maxPerPull, maxPerDay, ttl);
        vm.stopBroadcast();

        console2.log("BOUNDED_SPENDER_ADDRESS=", address(spender));
        require(address(spender.PERMIT2()) == p.permit2, "PERMIT2 mismatch");
        require(spender.TREASURY() == p.treasury, "TREASURY mismatch");
        require(spender.ADMIN() == p.admin, "ADMIN mismatch");
        require(spender.operator(p.operator), "operator not set");
        require(spender.MAX_PER_PULL() == maxPerPull && spender.MAX_PER_DAY() == maxPerDay, "limits mismatch");
        require(spender.ERC2612_AUTHORIZATION_TTL() == ttl, "TTL mismatch");
    }
}
