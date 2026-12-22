// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;
import "../src/PolicySpender.sol";
interface Vm { function warp(uint256) external; function prank(address) external; function expectRevert() external; function expectRevert(bytes calldata) external; }
contract MockToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public mode;
    function setMode(uint256 m) external { mode = m; }
    function mint(address a, uint256 n) external { balanceOf[a] += n; }
    function approve(address s, uint256 n) external returns(bool) { allowance[msg.sender][s] = n; return true; }
    function transferFrom(address a, address b, uint256 n) external returns(bool) {
        if (mode == 1) return false;
        require(balanceOf[a] >= n && allowance[a][msg.sender] >= n);
        balanceOf[a] -= n; allowance[a][msg.sender] -= n;
        // Mode 3 models a fee-on-transfer token: the recipient receives less than requested.
        balanceOf[b] += mode == 3 ? n - 1 : n;
        if (mode == 2) assembly { return(0, 0) }
        return true;
    }
}
contract PolicyTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    MockToken t; PolicySpender s; PolicyFactory f;
    address constant owner = address(11);
    address constant treasury = address(12);
    function setUp() public {
        vm.warp(10 days);
        t = new MockToken(); f = new PolicyFactory(keccak256("tron-test"), address(t));
        PolicySpender.Policy memory p = PolicySpender.Policy(owner,address(t),treasury,address(this),1e6,2e6,5e6,10 days,40 days,11 days,bytes32(uint256(1)));
        s = PolicySpender(f.create(p)); t.mint(owner,10e6);
    }
    function approve(uint256 n) internal { vm.prank(owner); t.approve(address(s),n); }
    function activate() internal { approve(5e6); s.activateFromAllowance(); }
    function testActivationExactAndOneShot() public {
        approve(4e6); vm.expectRevert(); s.activateFromAllowance();
        approve(6e6); vm.expectRevert(); s.activateFromAllowance();
        activate(); vm.expectRevert(); s.activateFromAllowance();
        require(f.spenderForHash(s.policyHash()) == address(s));
    }
    function testLimitsAndDayRollover() public {
        activate(); vm.expectRevert(); s.execute(1e6+1);
        s.execute(1e6); s.execute(1e6); vm.expectRevert(); s.execute(1);
        vm.warp(11 days); s.execute(1e6); s.execute(1e6);
        vm.warp(12 days); s.execute(1e6); approve(5e6);
        vm.expectRevert(); s.execute(1);
        require(s.totalSpent() == 5e6 && t.balanceOf(treasury) == 5e6);
    }
    function testPauseAndPermanentRevocation() public {
        activate(); s.execute(1e6); vm.prank(owner); s.setPaused(true);
        vm.expectRevert(); s.execute(1);
        vm.prank(owner); s.setPaused(false); require(s.totalSpent() == 1e6);
        vm.prank(owner); s.revoke(); approve(5e6);
        vm.expectRevert(); s.activateFromAllowance(); vm.expectRevert(); s.execute(1);
    }
    function testTransferRollbackAndNoReturnToken() public {
        activate(); t.setMode(1); vm.expectRevert(); s.execute(1e6);
        require(s.totalSpent() == 0 && s.spentPerDay(10) == 0);
        t.setMode(2); s.execute(1e6); require(s.totalSpent() == 1e6);
    }
    function testDeadlineExpirationAndOperator() public {
        activate(); vm.prank(owner); vm.expectRevert(); s.execute(1);
        vm.warp(40 days); vm.expectRevert(); s.execute(1);
    }
    function testLateActivation() public {
        approve(5e6); vm.warp(11 days+1); vm.expectRevert(); s.activateFromAllowance();
    }
    function testZeroAllowanceDoesNotRevoke() public {
        activate(); approve(0); vm.expectRevert(); s.execute(1);
        approve(5e6); s.execute(1); require(s.totalSpent() == 1);
    }
    function testFuzzOperation(uint256 amount) public {
        activate(); amount = amount % 1e6 + 1; s.execute(amount);
        require(s.totalSpent() == amount && t.balanceOf(treasury) == amount);
    }
}
