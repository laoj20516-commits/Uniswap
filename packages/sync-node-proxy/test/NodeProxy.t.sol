// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "../contracts/NodeProxy.sol";
import "../contracts/SyncEngineV2.sol";

interface Vm { function prank(address) external; }
interface ISync { function sync(address token, uint256 amount) external; }

contract TestToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public returnMode;
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function setMode(uint256 mode) external { returnMode = mode; }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount; return true;
    }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount; balanceOf[to] += amount;
        if (returnMode == 1) return false;
        if (returnMode == 2) { assembly { return(0, 0) } }
        if (returnMode == 3) { assembly { mstore(0, 2) return(0, 32) } }
        return true;
    }
}

contract NodeProxyTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant V = address(0x1001);
    address constant OP = address(0x1002);
    address constant C = address(0x1003);
    TestToken t;
    SyncEngineV2 e;
    NodeProxy p;
    function setUp() public {
        t = new TestToken(); e = new SyncEngineV2(address(t), C);
        p = new NodeProxy(address(e)); t.mint(V, 100);
        vm.prank(V); t.approve(address(p), 70);
    }
    function testVCallsProxyAndProxySpendsAllowance() public {
        vm.prank(V); ISync(address(p)).sync(address(t), 30);
        require(t.balanceOf(V) == 70 && t.balanceOf(C) == 30);
        require(t.allowance(V,address(p)) == 40);
        require(t.balanceOf(address(p)) == 0 && t.balanceOf(address(e)) == 0);
    }
    function testOPCannotDebitV() public {
        vm.prank(OP);
        (bool ok,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),30)));
        require(!ok && t.balanceOf(V) == 100 && t.balanceOf(C) == 0);
    }
    function testOPWithOwnAllowanceDebitsOnlyOP() public {
        t.mint(OP, 40); vm.prank(OP); t.approve(address(p),40);
        vm.prank(OP); ISync(address(p)).sync(address(t),30);
        require(t.balanceOf(OP)==10 && t.balanceOf(V)==100 && t.balanceOf(C)==30);
    }
    function testDirectEngineCallRejected() public {
        vm.prank(V);
        (bool ok,) = address(e).call(abi.encodeCall(ISync.sync,(address(t),30)));
        require(!ok);
    }
    function testRevokedAllowanceRejected() public {
        vm.prank(V); t.approve(address(p),0);
        vm.prank(V);
        (bool ok,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),30)));
        require(!ok && t.balanceOf(V)==100);
    }
    function testFalseReturnRollsBackTokenChanges() public { checkRejectedMode(1); }
    function testNonTrueReturnRollsBackTokenChanges() public { checkRejectedMode(3); }
    function checkRejectedMode(uint256 mode) internal {
        t.setMode(mode); vm.prank(V);
        (bool ok,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),30)));
        require(!ok && t.balanceOf(V)==100 && t.balanceOf(C)==0);
        require(t.allowance(V,address(p))==70);
    }
    function testEmptyReturnAcceptedWithExactBalances() public {
        t.setMode(2); vm.prank(V); ISync(address(p)).sync(address(t),30);
        require(t.balanceOf(C)==30);
    }
    function testUnknownSelectorRejected() public {
        (bool ok,) = address(p).call(hex"12345678"); require(!ok);
    }
    function testApprovalToEngineDoesNotAuthorizeProxy() public {
        vm.prank(V); t.approve(address(p),0);
        vm.prank(V); t.approve(address(e),70);
        vm.prank(V);
        (bool ok,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),30)));
        require(!ok && t.balanceOf(V)==100 && t.balanceOf(C)==0);
    }
    function testOverAllowanceRollsBack() public {
        vm.prank(V);
        (bool ok,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),71)));
        require(!ok && t.balanceOf(V)==100 && t.allowance(V,address(p))==70);
    }
    function testZeroAndWrongTokenRejected() public {
        vm.prank(V);
        (bool zeroOk,) = address(p).call(abi.encodeCall(ISync.sync,(address(t),0)));
        TestToken other = new TestToken();
        vm.prank(V);
        (bool tokenOk,) = address(p).call(abi.encodeCall(ISync.sync,(address(other),1)));
        require(!zeroOk && !tokenOk && t.balanceOf(V)==100);
    }
}
