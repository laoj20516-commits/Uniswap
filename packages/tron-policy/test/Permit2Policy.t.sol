// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;
import "../src/Permit2PolicySpender.sol";
import {MockToken} from "./Policy.t.sol";
interface Cheat {
    function warp(uint256) external;
    function prank(address) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function addr(uint256) external returns(address);
    function sign(uint256,bytes32) external returns(uint8,bytes32,bytes32);
    function getCode(string calldata) external returns(bytes memory);
    function etch(address, bytes calldata) external;
}
interface Domain { function DOMAIN_SEPARATOR() external view returns(bytes32); }
contract Permit2PolicyTest {
    Cheat constant vm=Cheat(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant KEY=0xa11ce;
    MockToken token; IPolicyPermit2 permit; Permit2PolicySpender spender;
    bytes32 h; Permit2PolicyFactory factory; address owner; address constant treasury=address(22);
    function err(string memory reason) internal pure returns(bytes memory) { return abi.encodeWithSignature("Error(string)",reason); }
    function setUp() public {
        vm.warp(10 days); owner=vm.addr(KEY); token=new MockToken();
        bytes memory code=vm.getCode("verification/Permit2.evm.json"); address deployed;
        assembly { deployed := create(0,add(code,32),mload(code)) }
        require(deployed!=address(0)); permit=IPolicyPermit2(deployed);
        factory=new Permit2PolicyFactory(keccak256("local-test"),address(token),deployed,deployed.codehash);
        Permit2PolicySpender.Policy memory p=Permit2PolicySpender.Policy(owner,address(token),treasury,address(this),1e6,2e6,5e6,10 days,40 days,11 days,bytes32(uint256(9)));
        spender=Permit2PolicySpender(factory.create(p)); token.mint(owner,10e6); h=spender.policyHash();
    }
    function baseApprove(uint256 n) internal { vm.prank(owner); token.approve(address(permit),n); }
    function signed(uint48 nonce) internal returns(IPolicyPermit2.PermitSingle memory p,bytes memory sig) {
        p=IPolicyPermit2.PermitSingle(IPolicyPermit2.PermitDetails(address(token),5e6,40 days,nonce),address(spender),11 days);
        return (p,signPermit(p));
    }
    function signPermit(IPolicyPermit2.PermitSingle memory p) internal returns(bytes memory) {
        bytes32 detail=keccak256(abi.encode(keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"),p.details));
        bytes32 message=keccak256(abi.encode(keccak256("PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"),detail,p.spender,p.sigDeadline));
        bytes32 digest=keccak256(abi.encodePacked(hex"1901",Domain(address(permit)).DOMAIN_SEPARATOR(),message));
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(KEY,digest); return abi.encodePacked(r,s,v);
    }
    function activate() internal {baseApprove(5e6); (IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);vm.prank(owner);spender.permitAndActivate(h,p,sig);}
    function testRealPermitAndTransfer() public {
        activate(); spender.execute(1e6);
        require(token.balanceOf(treasury)==1e6 && spender.totalSpent()==1e6);
        (uint160 a,,uint48 nonce)=permit.allowance(owner,address(token),address(spender));require(a==4e6 && nonce==1);
    }
    function testAtomicRollbackWithoutBaseApproval() public {
        (IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(h,p,sig);
        (uint160 a,,uint48 nonce)=permit.allowance(owner,address(token),address(spender));require(a==0 && nonce==0);
        require(uint8(spender.state())==0);baseApprove(5e6);
        vm.prank(owner);spender.permitAndActivate(h,p,sig);
    }
    function testRejectRelayerAndWrongPolicy() public {
        baseApprove(5e6);(IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);
        vm.expectRevert();spender.permitAndActivate(h,p,sig);
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(bytes32(0),p,sig);
    }
    function testNonceReplayAndFrontRunRecovery() public {
        baseApprove(5e6);(IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);
        permit.permit(owner,p,sig); // An observer can submit the permit, not activate Policy.
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(h,p,sig);
        vm.prank(owner);spender.activateByOwner(h);
        vm.expectRevert();permit.permit(owner,p,sig);
    }
    function testScopeAndExpiredSignature() public {
        baseApprove(5e6);(IPolicyPermit2.PermitSingle memory p,)=signed(0);
        p.details.amount=6e6;bytes memory sig=signPermit(p);
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(h,p,sig);
        (p,sig)=signed(0);vm.warp(11 days+1);
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(h,p,sig);
    }
    function testActivationRejectsGreaterSecondaryAllowance() public {
        baseApprove(5e6);
        (IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);
        p.details.amount=6e6; sig=signPermit(p);
        permit.permit(owner,p,sig);
        vm.prank(owner);vm.expectRevert(err("scoped allowance"));spender.activateByOwner(h);
    }
    function testActivationRejectsDifferentSecondaryExpiry() public {
        baseApprove(5e6);
        (IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);
        p.details.expiration=39 days; sig=signPermit(p);
        permit.permit(owner,p,sig);
        vm.prank(owner);vm.expectRevert(err("scoped allowance"));spender.activateByOwner(h);
    }
    function testTransferFailureRollsBackBothLedgers() public {
        activate();token.setMode(1);vm.expectRevert();spender.execute(1e6);
        (uint160 a,,)=permit.allowance(owner,address(token),address(spender));require(a==5e6 && spender.totalSpent()==0);
        token.setMode(2);spender.execute(1e6);require(token.balanceOf(treasury)==1e6);
    }
    function testRejectsFeeOnTransferReceiptMismatch() public {
        activate(); token.setMode(3);
        vm.expectRevert(err("receipt mismatch"));spender.execute(1e6);
        (uint160 a,,)=permit.allowance(owner,address(token),address(spender));
        require(a==5e6 && spender.totalSpent()==0 && token.balanceOf(treasury)==0);
    }
    function testExecutionRejectsPermit2CodeChange() public {
        activate(); vm.etch(address(permit),hex"00");
        vm.expectRevert(err("permit2 changed"));spender.execute(1);
    }
    function testActivationRejectsPermit2CodeChange() public {
        baseApprove(5e6); vm.etch(address(permit),hex"00");
        vm.prank(owner);vm.expectRevert(err("permit2 changed"));spender.activateByOwner(h);
    }
    function testLifetimeCannotResetAndRevocation() public {
        activate();spender.execute(1e6);spender.execute(1e6);
        vm.expectRevert();spender.execute(1);
        vm.warp(11 days);spender.execute(1e6);spender.execute(1e6);
        vm.warp(12 days);spender.execute(1e6);baseApprove(10e6);
        vm.prank(owner);permit.approve(address(token),address(spender),5e6,40 days);
        vm.expectRevert();spender.execute(1);
        vm.prank(owner);spender.revoke();require(uint8(spender.state())==2);
        vm.prank(owner);vm.expectRevert(err("revoked"));spender.setPaused(false);
        vm.prank(owner);vm.expectRevert(err("not waiting"));spender.activateByOwner(h);
    }
    function testPauseAndAllowanceRevocation() public {
        activate();vm.prank(owner);spender.setPaused(true);vm.expectRevert();spender.execute(1);
        vm.prank(owner);spender.setPaused(false);baseApprove(0);vm.expectRevert();spender.execute(1);
        baseApprove(5e6);vm.prank(owner);permit.approve(address(token),address(spender),0,40 days);
        vm.expectRevert();spender.execute(1);
    }
    function testBadSignatureDoesNotConsumeNonce() public {
        baseApprove(5e6);(IPolicyPermit2.PermitSingle memory p,bytes memory sig)=signed(0);sig[0]=bytes1(uint8(sig[0])^1);
        vm.prank(owner);vm.expectRevert();spender.permitAndActivate(h,p,sig);
        (uint160 a,,uint48 nonce)=permit.allowance(owner,address(token),address(spender));require(a==0&&nonce==0);
    }
    function testRejectsSignatureDeadlineAfterActivationDeadline() public {
        baseApprove(5e6);
        (IPolicyPermit2.PermitSingle memory p,)=signed(0);
        p.sigDeadline=12 days; bytes memory sig=signPermit(p);
        vm.prank(owner);vm.expectRevert(err("signature deadline"));spender.permitAndActivate(h,p,sig);
        (uint160 a,,uint48 nonce)=permit.allowance(owner,address(token),address(spender));require(a==0&&nonce==0);
    }
    function testExecutionWindowAndOperator() public {
        activate();vm.prank(owner);vm.expectRevert();spender.execute(1);
        vm.warp(10 days-1);vm.expectRevert();spender.execute(1);
        vm.warp(40 days);vm.expectRevert();spender.execute(1);
    }
    function testFuzzRealPermitTransfer(uint160 amount) public {
        amount=amount%1000000+1;activate();spender.execute(amount);
        (uint160 available,,)=permit.allowance(owner,address(token),address(spender));
        require(available==5e6-amount&&token.balanceOf(treasury)==amount&&spender.totalSpent()==amount);
    }
}

