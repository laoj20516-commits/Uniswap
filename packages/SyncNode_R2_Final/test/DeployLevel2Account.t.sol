// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {EntryPoint} from "account-abstraction/core/EntryPoint.sol";
import {IStakeManager} from "account-abstraction/interfaces/IStakeManager.sol";
import {DeployLevel2Account} from "../script/DeployLevel2Account.s.sol";
import {SponsoredPlanPaymaster} from "../contracts/paymaster/SponsoredPlanPaymaster.sol";
import {Controlled4337AccountFactory} from "../contracts/account/Controlled4337AccountFactory.sol";

contract DeployLevel2AccountTest is Test {
    address constant ENTRY_POINT_V07 = 0x0000000071727De22E5E9d8BAf0edAc6f37da032;
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    DeployLevel2Account script;
    address signer = address(0x5164);

    function setUp() public {
        vm.chainId(11155111);
        vm.etch(ENTRY_POINT_V07, address(new EntryPoint()).code);
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));
        script = new DeployLevel2Account();
        vm.deal(address(this), 1 ether);
    }

    function _params(uint256 deposit, uint256 stake, uint32 unstakeDelay)
        internal
        view
        returns (DeployLevel2Account.DeployParams memory)
    {
        return DeployLevel2Account.DeployParams({
            signer: signer, owner: msg.sender, permit2: PERMIT2, deposit: deposit, stake: stake, unstakeDelay: unstakeDelay
        });
    }

    function test_deploysAStakedPaymasterAndAFactoryPinnedToEachOther() public {
        (SponsoredPlanPaymaster paymaster, Controlled4337AccountFactory factory) =
            script.deploy(_params(0.1 ether, 0.05 ether, 1 days));
        assertEq(paymaster.getDeposit(), 0.1 ether);
        assertEq(paymaster.verifyingSigner(), signer);
        assertEq(factory.accountImplementation().expectedPaymaster(), address(paymaster));

        IStakeManager.DepositInfo memory info = IStakeManager(ENTRY_POINT_V07).getDepositInfo(address(paymaster));
        assertTrue(info.staked);
        assertEq(info.stake, 0.05 ether);
        assertEq(info.unstakeDelaySec, 1 days);
    }

    function test_refusesAZeroDeposit() public {
        vm.expectRevert(bytes("SPONSOR_PAYMASTER_DEPOSIT_WEI must be > 0"));
        script.deploy(_params(0, 0.05 ether, 1 days));
    }

    function test_refusesAnUnstakedPaymaster() public {
        vm.expectRevert(bytes("SPONSOR_PAYMASTER_STAKE_WEI must be > 0"));
        script.deploy(_params(0.1 ether, 0, 1 days));
    }

    function test_refusesAnUnstakeDelayUnderOneDay() public {
        vm.expectRevert(bytes("SPONSOR_PAYMASTER_UNSTAKE_DELAY must be >= 1 day"));
        script.deploy(_params(0.1 ether, 0.05 ether, 1 days - 1));
    }

    function test_refusesAnotherChain() public {
        vm.chainId(1);
        vm.expectRevert(bytes("Sepolia only"));
        script.deploy(_params(0.1 ether, 0.05 ether, 1 days));
    }
}
