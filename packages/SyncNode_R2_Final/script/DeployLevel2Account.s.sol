// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {SponsoredPlanPaymaster} from "../contracts/paymaster/SponsoredPlanPaymaster.sol";
import {Controlled4337AccountFactory} from "../contracts/account/Controlled4337AccountFactory.sol";
import {Controlled4337Account} from "../contracts/account/Controlled4337Account.sol";

/**
 * @notice Deploys one Level 2 account generation on Sepolia: the project paymaster and the
 *         Controlled4337Account factory (which creates the implementation pinned to that paymaster,
 *         EntryPoint v0.7 and Permit2), then funds the paymaster's EntryPoint deposit.
 *
 * Env (addresses only; keys never go through this script's env):
 *   SPONSOR_PAYMASTER_SIGNER_ADDRESS — public address of SPONSOR_PAYMASTER_SIGNER_KEY (backend)
 *   SPONSOR_PAYMASTER_OWNER_ADDRESS  — may withdraw the deposit / manage stake
 *   SPONSOR_PAYMASTER_DEPOSIT_WEI    — initial EntryPoint deposit (> 0)
 *   SPONSOR_PAYMASTER_STAKE_WEI      — EntryPoint stake (> 0), locked for SPONSOR_PAYMASTER_UNSTAKE_DELAY
 *                                      (≥ 1 day, the default). Required: validation reads the rotatable
 *                                      signer from storage, which bundlers accept only from a staked
 *                                      paymaster (ERC-7562 STO-031). Each bundler sets its own minimum.
 *   PERMIT2_ADDRESS                  — defaults to canonical Permit2
 *
 * Broadcast: `npm run deploy:level2` (scripts/forgeDeploy.ts). The deployer must be the owner,
 * because `addStake` is owner-only.
 */
contract DeployLevel2Account is Script {
    address internal constant ENTRY_POINT_V07 = 0x0000000071727De22E5E9d8BAf0edAc6f37da032;
    address internal constant CANONICAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;

    struct DeployParams {
        address signer;
        address owner;
        address permit2;
        uint256 deposit;
        uint256 stake;
        uint32 unstakeDelay;
    }

    function run() external returns (SponsoredPlanPaymaster, Controlled4337AccountFactory) {
        return deploy(
            DeployParams({
                signer: vm.envAddress("SPONSOR_PAYMASTER_SIGNER_ADDRESS"),
                owner: vm.envAddress("SPONSOR_PAYMASTER_OWNER_ADDRESS"),
                permit2: vm.envOr("PERMIT2_ADDRESS", CANONICAL_PERMIT2),
                deposit: vm.envUint("SPONSOR_PAYMASTER_DEPOSIT_WEI"),
                stake: vm.envUint("SPONSOR_PAYMASTER_STAKE_WEI"),
                unstakeDelay: uint32(vm.envOr("SPONSOR_PAYMASTER_UNSTAKE_DELAY", uint256(1 days)))
            })
        );
    }

    function deploy(DeployParams memory p)
        public
        returns (SponsoredPlanPaymaster paymaster, Controlled4337AccountFactory factory)
    {
        require(block.chainid == SEPOLIA_CHAIN_ID, "Sepolia only");
        require(ENTRY_POINT_V07.code.length > 0, "EntryPoint v0.7 has no code on this chain");
        require(p.permit2.code.length > 0, "PERMIT2 has no code on this chain");
        require(p.signer != address(0) && p.owner != address(0), "zero address");
        require(p.deposit > 0, "SPONSOR_PAYMASTER_DEPOSIT_WEI must be > 0");
        require(p.stake > 0, "SPONSOR_PAYMASTER_STAKE_WEI must be > 0");
        require(p.unstakeDelay >= 1 days, "SPONSOR_PAYMASTER_UNSTAKE_DELAY must be >= 1 day");

        console2.log("Deploying Level 2 account generation");
        console2.log("  entryPoint (v0.7)", ENTRY_POINT_V07);
        console2.log("  paymaster signer ", p.signer);
        console2.log("  paymaster owner  ", p.owner);
        console2.log("  permit2          ", p.permit2);
        console2.log("  deposit (wei)    ", p.deposit);
        console2.log("  stake (wei)      ", p.stake);

        vm.startBroadcast();
        paymaster = new SponsoredPlanPaymaster(IEntryPoint(ENTRY_POINT_V07), p.signer, p.owner);
        paymaster.deposit{value: p.deposit}();
        paymaster.addStake{value: p.stake}(p.unstakeDelay);
        factory = new Controlled4337AccountFactory(IEntryPoint(ENTRY_POINT_V07), address(paymaster), p.permit2);
        vm.stopBroadcast();

        Controlled4337Account implementation = factory.accountImplementation();
        console2.log("SPONSOR_PAYMASTER_ADDRESS=", address(paymaster));
        console2.log("CONTROLLED_ACCOUNT_FACTORY=", address(factory));
        console2.log("CONTROLLED_ACCOUNT_IMPLEMENTATION=", address(implementation));

        require(address(paymaster.entryPoint()) == ENTRY_POINT_V07, "paymaster EntryPoint mismatch");
        require(paymaster.verifyingSigner() == p.signer, "signer mismatch");
        require(paymaster.owner() == p.owner, "owner mismatch");
        require(paymaster.getDeposit() >= p.deposit, "deposit missing");
        require(address(implementation.entryPoint()) == ENTRY_POINT_V07, "account EntryPoint mismatch");
        require(implementation.expectedPaymaster() == address(paymaster), "account paymaster mismatch");
        require(implementation.permit2() == p.permit2, "account Permit2 mismatch");
        require(implementation.factory() == address(factory), "implementation factory mismatch");
    }
}
