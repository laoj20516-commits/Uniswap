// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "../contracts/NodeProxy.sol";
import "../contracts/SyncEngineV2.sol";

struct VmLog { bytes32[] topics; bytes data; address emitter; }

interface VmB {
    function prank(address) external;
    function deal(address, uint256) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (VmLog[] memory);
}
interface ISyncB { function sync(address token, uint256 amount) external; }

/// mode 0 true; 4 fee-on-transfer (1 unit burned); 5 64-byte return; 6 re-enters the proxy during transferFrom.
contract BoundaryToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public mode;
    bool public reentryBlocked;
    bool private reentered;
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function setMode(uint256 m) external { mode = m; }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount; return true;
    }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += mode == 4 ? amount - 1 : amount;
        if (mode == 5) { assembly { mstore(0, 1) mstore(32, 1) return(0, 64) } }
        if (mode == 6 && !reentered) {
            reentered = true;
            (bool ok,) = msg.sender.call(abi.encodeCall(ISyncB.sync, (address(this), 1)));
            reentryBlocked = !ok;
        }
        return true;
    }
}

contract NodeProxyBoundaryTest {
    VmB constant vm = VmB(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant V = address(0x1001);
    address constant C = address(0x1003);
    BoundaryToken t;
    SyncEngineV2 e;
    NodeProxy p;

    function setUp() public {
        t = new BoundaryToken(); e = new SyncEngineV2(address(t), C);
        p = new NodeProxy(address(e)); t.mint(V, 100);
        vm.prank(V); t.approve(address(p), 70);
    }

    function rejected(address caller, bytes memory data) internal returns (bool) {
        vm.prank(caller);
        (bool ok,) = address(p).call(data);
        return !ok && t.balanceOf(V) == 100 && t.balanceOf(C) == 0 && t.allowance(V, address(p)) == 70;
    }

    function testDirectEngineCallRejectedEvenWithEngineAllowance() public {
        vm.prank(V); t.approve(address(e), 70);
        vm.prank(V);
        (bool ok,) = address(e).call(abi.encodeCall(ISyncB.sync, (address(t), 30)));
        require(!ok && t.balanceOf(V) == 100 && t.balanceOf(C) == 0 && t.allowance(V, address(e)) == 70);
    }

    function testFeeOnTransferTokenRollsBack() public {
        t.setMode(4);
        require(rejected(V, abi.encodeCall(ISyncB.sync, (address(t), 30))));
    }

    function testMalformed64ByteReturnRollsBack() public {
        t.setMode(5);
        require(rejected(V, abi.encodeCall(ISyncB.sync, (address(t), 30))));
    }

    function testOpsCannotSyncItself() public {
        t.mint(C, 50); vm.prank(C); t.approve(address(p), 50);
        vm.prank(C);
        (bool ok,) = address(p).call(abi.encodeCall(ISyncB.sync, (address(t), 10)));
        require(!ok && t.balanceOf(C) == 50);
    }

    function testExtraCalldataRejectedByProxy() public {
        require(rejected(V, abi.encodePacked(abi.encodeCall(ISyncB.sync, (address(t), 30)), uint8(0))));
    }

    function testThreeArgumentSyncRejectedByProxy() public {
        require(rejected(V, abi.encodeWithSignature("sync(address,address,uint256)", address(t), V, 30)));
    }

    function testTrxValueRejected() public {
        vm.deal(V, 1 ether);
        vm.prank(V);
        (bool ok,) = address(p).call{value: 1}(abi.encodeCall(ISyncB.sync, (address(t), 30)));
        require(!ok && t.balanceOf(V) == 100 && address(p).balance == 0);
    }

    function testReentryDuringTransferFromIsBlocked() public {
        // The token itself holds an allowance to the proxy, so only the reentrancy guard can stop the nested sync.
        t.mint(address(t), 5);
        vm.prank(address(t)); t.approve(address(p), 5);
        t.setMode(6);
        vm.prank(V); ISyncB(address(p)).sync(address(t), 30);
        require(t.reentryBlocked());
        require(t.balanceOf(V) == 70 && t.balanceOf(C) == 30);
    }

    function testSyncedIsEmittedByProxyNotEngine() public {
        vm.recordLogs();
        vm.prank(V); ISyncB(address(p)).sync(address(t), 30);
        VmLog[] memory logs = vm.getRecordedLogs();
        bytes32 sig = keccak256("Synced(address,address,address,uint256)");
        uint256 found;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics.length == 4 && logs[i].topics[0] == sig) {
                require(logs[i].emitter == address(p), "emitter");
                require(logs[i].topics[1] == bytes32(uint256(uint160(V))), "source");
                require(logs[i].topics[2] == bytes32(uint256(uint160(address(t)))), "token");
                require(logs[i].topics[3] == bytes32(uint256(uint160(C))), "ops");
                require(abi.decode(logs[i].data, (uint256)) == 30, "amount");
                found++;
            }
        }
        require(found == 1, "exactly one Synced");
    }
}
