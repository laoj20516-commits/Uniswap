// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;
import "../src/Permit2PolicyV3.sol";
import {MockToken} from "./Policy.t.sol";
interface CheatV3 {
    function warp(uint256) external;
    function prank(address) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function addr(uint256) external returns(address);
    function sign(uint256,bytes32) external returns(uint8,bytes32,bytes32);
    function getCode(string calldata) external returns(bytes memory);
}
interface DomainV3 { function DOMAIN_SEPARATOR() external view returns(bytes32); }
contract Permit2PolicyV3Test {
    CheatV3 constant vm=CheatV3(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant KEY=0xa11ce;
    bytes32 constant NETWORK=keccak256("local-test");
    MockToken token; IPolicyPermit2V3 permit; Permit2PolicyFactoryV3 factory;
    address owner; address constant treasury=address(22); address constant stranger=address(33);
    Permit2PolicySpenderV3.Policy policy; bytes32 h; address predicted;
    function err(string memory reason) internal pure returns(bytes memory) { return abi.encodeWithSignature("Error(string)",reason); }
    function setUp() public {
        vm.warp(10 days); owner=vm.addr(KEY); token=new MockToken();
        bytes memory code=vm.getCode("verification/Permit2.evm.json"); address deployed;
        assembly { deployed := create(0,add(code,32),mload(code)) }
        require(deployed!=address(0)); permit=IPolicyPermit2V3(deployed);
        factory=new Permit2PolicyFactoryV3(NETWORK,address(token),deployed,deployed.codehash);
        policy=Permit2PolicySpenderV3.Policy(owner,address(token),treasury,address(this),1e6,2e6,5e6,10 days,40 days,11 days,bytes32(uint256(9)));
        token.mint(owner,10e6); h=factory.policyHashOf(policy);
        // EVM CREATE2 prefix is 0xff; TVM uses 0x41 with the same layout (checked on Nile separately).
        bytes memory init=abi.encodePacked(type(Permit2PolicySpenderV3).creationCode,abi.encode(policy,deployed,NETWORK,deployed.codehash));
        predicted=address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff),address(factory),h,keccak256(init))))));
    }
    function baseApprove(uint256 n) internal { vm.prank(owner); token.approve(address(permit),n); }
    function permitFor(address spender,uint160 amount,uint256 sigDeadline) internal view returns(IPolicyPermit2V3.PermitSingle memory) {
        return IPolicyPermit2V3.PermitSingle(IPolicyPermit2V3.PermitDetails(address(token),amount,40 days,0),spender,sigDeadline);
    }
    function signPermit(IPolicyPermit2V3.PermitSingle memory p) internal returns(bytes memory) {
        bytes32 detail=keccak256(abi.encode(keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"),p.details));
        bytes32 message=keccak256(abi.encode(keccak256("PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"),detail,p.spender,p.sigDeadline));
        bytes32 digest=keccak256(abi.encodePacked(hex"1901",DomainV3(address(permit)).DOMAIN_SEPARATOR(),message));
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(KEY,digest); return abi.encodePacked(r,s,v);
    }
    function signed() internal returns(IPolicyPermit2V3.PermitSingle memory p,bytes memory sig) {
        p=permitFor(predicted,5e6,11 days); sig=signPermit(p);
    }
    function nonceOf(address spender) internal view returns(uint160 amount,uint48 nonce) { (amount,,nonce)=permit.allowance(owner,address(token),spender); }
    function assertNothingCreated() internal view {
        (uint160 a,uint48 nonce)=nonceOf(predicted);
        require(factory.spenderForHash(h)==address(0) && predicted.code.length==0 && a==0 && nonce==0, "rolled back");
    }

    function testOneOwnerTransactionCreatesPermitsAndActivates() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(owner); address spender=factory.createAndActivate(policy,p,sig);
        Permit2PolicySpenderV3 s=Permit2PolicySpenderV3(spender);
        require(spender==predicted && factory.spenderForHash(h)==spender && s.policyHash()==h && uint8(s.state())==1);
        (uint160 a,uint48 nonce)=nonceOf(spender); require(a==5e6 && nonce==1);
        s.execute(1e6); require(token.balanceOf(treasury)==1e6 && s.totalSpent()==1e6);
    }
    function testUnlimitedBaseAllowanceIsAccepted() public {
        baseApprove(type(uint256).max); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(owner); factory.createAndActivate(policy,p,sig);
        Permit2PolicySpenderV3(predicted).execute(1e6);
    }
    function testMissingBaseApprovalRollsBackCreationAndNonce() public {
        (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(owner); vm.expectRevert(err("base allowance")); factory.createAndActivate(policy,p,sig);
        assertNothingCreated();
        baseApprove(5e6); vm.prank(owner); factory.createAndActivate(policy,p,sig);
    }
    function testBadSignatureRollsBackCreation() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed(); sig[0]=bytes1(uint8(sig[0])^1);
        vm.prank(owner); vm.expectRevert(); factory.createAndActivate(policy,p,sig);
        assertNothingCreated();
    }
    function testOnlyOwnerMayCreateAndActivate() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(stranger); vm.expectRevert(err("owner only")); factory.createAndActivate(policy,p,sig);
        assertNothingCreated();
    }
    function testSpenderRejectsDirectFactoryActivation() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        address spender=factory.create(policy); require(spender==predicted);
        vm.prank(owner); vm.expectRevert(err("factory only")); Permit2PolicySpenderV3(spender).activateFromFactory(p,sig);
    }
    function testEarlyCreateByAnyoneDoesNotBlockOwner() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(stranger); require(factory.create(policy)==predicted);
        vm.prank(owner); require(factory.createAndActivate(policy,p,sig)==predicted);
        require(uint8(Permit2PolicySpenderV3(predicted).state())==1);
    }
    function testEarlyPermitSubmissionDoesNotBlockOwner() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        permit.permit(owner,p,sig); // An observer can apply the permit, not activate the Policy.
        require(predicted.code.length==0);
        vm.prank(owner); factory.createAndActivate(policy,p,sig);
        (uint160 a,uint48 nonce)=nonceOf(predicted); require(a==5e6 && nonce==1 && uint8(Permit2PolicySpenderV3(predicted).state())==1);
    }
    function testReplayAfterActivationIsRejected() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(owner); factory.createAndActivate(policy,p,sig);
        vm.prank(owner); vm.expectRevert(err("not waiting")); factory.createAndActivate(policy,p,sig);
        vm.expectRevert(); permit.permit(owner,p,sig);
    }
    function testPermitScopeTargetAndDeadlineChecks() public {
        baseApprove(5e6);
        IPolicyPermit2V3.PermitSingle memory p=permitFor(predicted,6e6,11 days); bytes memory sig=signPermit(p);
        vm.prank(owner); vm.expectRevert(err("permit scope")); factory.createAndActivate(policy,p,sig);
        p=permitFor(stranger,5e6,11 days); sig=signPermit(p);
        vm.prank(owner); vm.expectRevert(err("permit target")); factory.createAndActivate(policy,p,sig);
        p=permitFor(predicted,5e6,12 days); sig=signPermit(p);
        vm.prank(owner); vm.expectRevert(err("signature deadline")); factory.createAndActivate(policy,p,sig);
        p=permitFor(predicted,5e6,11 days); sig=signPermit(p);
        // Past activationDeadline the Spender constructor itself refuses, so nothing can be created late.
        vm.warp(11 days+1); vm.prank(owner); vm.expectRevert(err("deadline")); factory.createAndActivate(policy,p,sig);
        assertNothingCreated();
    }
    function testLateActivationOfEarlyCreatedSpender() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        factory.create(policy); vm.warp(11 days+1);
        vm.prank(owner); vm.expectRevert(err("late")); factory.createAndActivate(policy,p,sig);
    }
    function testWrongTokenIsRejected() public {
        Permit2PolicySpenderV3.Policy memory other=policy; other.token=address(new MockToken());
        IPolicyPermit2V3.PermitSingle memory p=permitFor(predicted,5e6,11 days); bytes memory sig=signPermit(p);
        vm.prank(owner); vm.expectRevert(err("token")); factory.createAndActivate(other,p,sig);
    }
    function testPreCreatedSpenderKeepsV2OwnerPath() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        Permit2PolicySpenderV3 s=Permit2PolicySpenderV3(factory.create(policy));
        vm.expectRevert(err("owner only")); s.permitAndActivate(h,p,sig);
        vm.prank(owner); s.permitAndActivate(h,p,sig); require(uint8(s.state())==1);
    }
    function testLimitsStillApplyAfterOneTransactionActivation() public {
        baseApprove(5e6); (IPolicyPermit2V3.PermitSingle memory p,bytes memory sig)=signed();
        vm.prank(owner); factory.createAndActivate(policy,p,sig);
        Permit2PolicySpenderV3 s=Permit2PolicySpenderV3(predicted);
        vm.expectRevert(err("operation limit")); s.execute(1e6+1);
        s.execute(1e6); s.execute(1e6);
        vm.expectRevert(err("day limit")); s.execute(1);
        vm.prank(owner); vm.expectRevert(err("operator only")); s.execute(1);
        vm.prank(owner); s.setPaused(true); vm.expectRevert(err("inactive")); s.execute(1);
        vm.prank(owner); s.revoke(); vm.prank(owner); vm.expectRevert(err("revoked")); s.setPaused(false);
    }
}
