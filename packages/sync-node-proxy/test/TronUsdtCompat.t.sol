// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "../contracts/NodeProxy.sol";
import "../contracts/SyncEngineV2.sol";

struct VmLogU { bytes32[] topics; bytes data; address emitter; }

interface VmU {
    function prank(address) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (VmLogU[] memory);
}
interface ISyncU { function sync(address token, uint256 amount) external; }

/// Mirrors TRON mainnet USDT (TR7NHq…) behaviour observed by scripts/mainnet-usdt-readonly.mjs:
/// transferFrom returns true; transfer moves funds but returns false; owner-adjustable fee, pause, blacklist;
/// MAX_UINT allowance is not decremented.
contract TetherLikeToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public isBlackListed;
    address public owner = address(0xFEE);
    uint256 public basisPointsRate;
    uint256 public maximumFee;
    bool public paused;
    event Transfer(address indexed from, address indexed to, uint256 value);
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function setParams(uint256 bps, uint256 maxFee) external { basisPointsRate = bps; maximumFee = maxFee; }
    function setPaused(bool p) external { paused = p; }
    function setBlackListed(address a, bool b) external { isBlackListed[a] = b; }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount; return true;
    }
    function calcFee(uint256 value) public view returns (uint256 fee) {
        fee = value * basisPointsRate / 10000;
        if (fee > maximumFee) fee = maximumFee;
    }
    function _move(address from, address to, uint256 value) private {
        balanceOf[from] -= value; balanceOf[to] += value; emit Transfer(from, to, value);
    }
    function transfer(address to, uint256 value) external returns (bool ok) {
        require(!paused && !isBlackListed[msg.sender]);
        uint256 fee = calcFee(value);
        _move(msg.sender, to, value - fee);
        if (fee > 0) _move(msg.sender, owner, fee);
        ok = false;
    }
    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        require(!paused && !isBlackListed[from]);
        uint256 a = allowance[from][msg.sender];
        require(a >= value);
        if (a != type(uint256).max) allowance[from][msg.sender] = a - value;
        uint256 fee = calcFee(value);
        _move(from, to, value - fee);
        if (fee > 0) _move(from, owner, fee);
        return true;
    }
}

contract TronUsdtCompatTest {
    VmU constant vm = VmU(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant V = address(0x1001);
    address constant C = address(0x1003);
    bytes32 constant TRANSFER = keccak256("Transfer(address,address,uint256)");
    bytes32 constant SYNCED = keccak256("Synced(address,address,address,uint256)");
    TetherLikeToken t;
    SyncEngineV2 e;
    NodeProxy p;

    function setUp() public {
        t = new TetherLikeToken(); e = new SyncEngineV2(address(t), C);
        p = new NodeProxy(address(e)); t.mint(V, 5_000_000);
        vm.prank(V); t.approve(address(p), 1_000_000);
    }

    function syncAsV(uint256 amount) internal returns (bool ok) {
        vm.prank(V);
        (ok,) = address(p).call(abi.encodeCall(ISyncU.sync, (address(t), amount)));
    }

    function unchangedAfterRevert() internal view returns (bool) {
        return t.balanceOf(V) == 5_000_000 && t.balanceOf(C) == 0 && t.allowance(V, address(p)) == 1_000_000;
    }

    function testTransferMovesFundsButReturnsFalseLikeMainnet() public {
        vm.prank(V);
        bool ret = t.transfer(C, 1);
        require(!ret && t.balanceOf(C) == 1);
    }

    function testSyncSucceedsWithTetherLikeTokenAndExactEvents() public {
        vm.recordLogs();
        require(syncAsV(1_000_000));
        VmLogU[] memory logs = vm.getRecordedLogs();
        require(t.balanceOf(V) == 4_000_000 && t.balanceOf(C) == 1_000_000 && t.allowance(V, address(p)) == 0);
        require(logs.length == 2);
        require(logs[0].emitter == address(t) && logs[0].topics[0] == TRANSFER);
        require(logs[0].topics[1] == bytes32(uint256(uint160(V))) && logs[0].topics[2] == bytes32(uint256(uint160(C))));
        require(abi.decode(logs[0].data, (uint256)) == 1_000_000);
        require(logs[1].emitter == address(p) && logs[1].topics[0] == SYNCED);
    }

    function testMaxAllowanceIsNotDecremented() public {
        vm.prank(V); t.approve(address(p), type(uint256).max);
        require(syncAsV(1_000_000));
        require(t.allowance(V, address(p)) == type(uint256).max && t.balanceOf(C) == 1_000_000);
    }

    function testOwnerEnabledFeeRollsBackSync() public {
        t.setParams(10, 50_000_000);
        require(!syncAsV(1_000_000) && unchangedAfterRevert());
    }

    function testPausedTokenRollsBackSync() public {
        t.setPaused(true);
        require(!syncAsV(1_000_000) && unchangedAfterRevert());
    }

    function testBlacklistedSourceRollsBackSync() public {
        t.setBlackListed(V, true);
        require(!syncAsV(1_000_000) && unchangedAfterRevert());
    }
}
