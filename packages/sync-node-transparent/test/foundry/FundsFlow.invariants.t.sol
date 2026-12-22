// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {CommonBase} from "forge-std/Base.sol";
import {StdCheats} from "forge-std/StdCheats.sol";
import {StdUtils} from "forge-std/StdUtils.sol";

import {SyncEngineV3} from "../../contracts/logic/SyncEngineV3.sol";
import {MockPermit2} from "../../contracts/mocks/MockPermit2.sol";
import {TestERC20} from "../../contracts/mocks/TestERC20.sol";
import {NodeFixture} from "../shared/NodeFixture.sol";

/// @notice Drives a SyncEngineV3 node with random sequences of legitimate operations and attacker
///         attempts. Legitimate actions are bounded so they never revert (fail_on_revert = true);
///         attacker attempts are wrapped in try/catch and any success is recorded.
contract FundsFlowHandler is CommonBase, StdCheats, StdUtils {
    address internal constant USER = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);

    SyncEngineV3 internal immutable engine;
    TestERC20 internal immutable token;
    MockPermit2 internal immutable permit2;
    address internal immutable owner;
    address[2] internal opsCandidates;

    uint256 public ghostMinted;
    uint256 public ghostUserSpent;
    uint256 public ghostStranded;
    uint256 public ghostRescued;
    mapping(address => uint256) public ghostDelivered;
    uint256 public ghostAttackerSuccesses;

    constructor(SyncEngineV3 engine_, TestERC20 token_, MockPermit2 permit2_, address owner_, address[2] memory ops_) {
        engine = engine_;
        token = token_;
        permit2 = permit2_;
        owner = owner_;
        opsCandidates = ops_;
    }

    function opsCandidate(uint256 index) external view returns (address) {
        return opsCandidates[index];
    }

    function topUpUser(uint256 amount) external {
        amount = bound(amount, 1, 1e30);
        token.mint(USER, amount);
        ghostMinted += amount;
    }

    function userSync(uint256 amount) external {
        uint256 balance = token.balanceOf(USER);
        if (balance == 0 || engine.paused()) {
            return;
        }
        amount = bound(amount, 1, balance);
        address target = engine.ops();
        vm.prank(USER);
        engine.sync(address(token), amount);
        ghostUserSpent += amount;
        ghostDelivered[target] += amount;
    }

    function opsPull(uint256 amount, bool asOwner) external {
        (uint160 allowed, , ) = permit2.allowance(USER, address(token), address(engine));
        uint256 balance = token.balanceOf(USER);
        uint256 cap = balance < allowed ? balance : allowed;
        if (cap == 0 || engine.paused()) {
            return;
        }
        amount = bound(amount, 1, cap);
        address target = engine.ops();
        vm.prank(asOwner ? owner : target);
        engine.pullWithAllowance(USER, address(token), uint160(amount));
        ghostUserSpent += amount;
        ghostDelivered[target] += amount;
    }

    function userRegrantPermit2(uint160 amount) external {
        amount = uint160(bound(amount, 0, 1e30));
        vm.prank(USER);
        permit2.approve(address(token), address(engine), amount, type(uint48).max);
    }

    /// A plain transfer straight to the node: no node code runs, so it cannot be refused.
    function strayTransferToNode(uint256 amount) external {
        amount = bound(amount, 1, 1e30);
        token.mint(address(engine), amount);
        ghostStranded += amount;
    }

    function ownerRescue(uint256 amount) external {
        uint256 balance = token.balanceOf(address(engine));
        if (balance == 0) {
            return;
        }
        amount = bound(amount, 1, balance);
        address target = engine.ops();
        vm.prank(owner);
        engine.rescueERC20(address(token), amount);
        ghostRescued += amount;
        ghostDelivered[target] += amount;
    }

    function ownerRotateOps(bool second) external {
        vm.prank(owner);
        engine.config(opsCandidates[second ? 1 : 0]);
    }

    function ownerTogglePause() external {
        bool paused = engine.paused();
        vm.prank(owner);
        if (paused) {
            engine.unpause();
        } else {
            engine.emergencyPause();
        }
    }

    function attackerAttempt(uint8 action, uint256 amount) external {
        amount = bound(amount, 1, 1e30);
        vm.startPrank(ATTACKER);
        bool succeeded;
        if (action % 6 == 0) {
            try engine.pullWithAllowance(USER, address(token), uint160(amount)) {
                succeeded = true;
            } catch {}
        } else if (action % 6 == 1) {
            try engine.config(ATTACKER) {
                succeeded = true;
            } catch {}
        } else if (action % 6 == 2) {
            try engine.initializeV3() {
                succeeded = true;
            } catch {}
        } else if (action % 6 == 3) {
            try engine.initializeV2(ATTACKER) {
                succeeded = true;
            } catch {}
        } else if (action % 6 == 4) {
            try engine.rescueERC20(address(token), amount) {
                succeeded = true;
            } catch {}
        } else {
            try engine.transferOwnership(ATTACKER) {
                succeeded = true;
            } catch {}
        }
        vm.stopPrank();
        if (succeeded) {
            ghostAttackerSuccesses += 1;
        }
    }
}

/// @notice Stateful invariants: user funds and tokens stranded on the node only ever reach an ops
///         address the owner configured, the ghost ledger matches balances, attackers never
///         succeed, and the upgrade state of the node (implementation, admin, initialized version,
///         ProxyAdmin owner) never moves.
contract FundsFlowInvariantTest is NodeFixture {
    address internal constant USER = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);
    address internal constant OPS2 = address(0x0B6);

    address internal node;
    SyncEngineV3 internal engine;
    TestERC20 internal token;
    FundsFlowHandler internal handler;
    bytes32 internal adminSlotAtStart;

    function setUp() public {
        _deployLine();
        node = _createNode(OWNER);
        _upgradeThroughV3(node, OPS);
        engine = SyncEngineV3(payable(node));
        token = new TestERC20("Test", "TST");
        adminSlotAtStart = _adminSlot(node);

        vm.startPrank(USER);
        token.approve(node, type(uint256).max);
        token.approve(address(permit2), type(uint256).max);
        permit2.approve(address(token), node, 1e30, type(uint48).max);
        vm.stopPrank();

        handler = new FundsFlowHandler(engine, token, permit2, OWNER, [OPS, OPS2]);
        targetContract(address(handler));
    }

    function invariant_userFundsOnlyReachConfiguredOps() public view {
        assertEq(
            token.balanceOf(USER) + token.balanceOf(node) + token.balanceOf(OPS) + token.balanceOf(OPS2),
            handler.ghostMinted() + handler.ghostStranded(),
            "tokens left the user / node / ops set"
        );
        assertEq(token.balanceOf(node), handler.ghostStranded() - handler.ghostRescued(), "node balance drifted");
        assertEq(token.balanceOf(ATTACKER), 0, "attacker holds tokens");
    }

    function invariant_ledgerMatchesBalances() public view {
        assertEq(token.balanceOf(USER), handler.ghostMinted() - handler.ghostUserSpent());
        assertEq(token.balanceOf(OPS), handler.ghostDelivered(OPS));
        assertEq(token.balanceOf(OPS2), handler.ghostDelivered(OPS2));
    }

    function invariant_attackerNeverSucceeds() public view {
        assertEq(handler.ghostAttackerSuccesses(), 0);
        assertEq(engine.owner(), OWNER);
        address ops = engine.ops();
        assertTrue(ops == OPS || ops == OPS2, "ops outside the owner-configured set");
    }

    function invariant_upgradeStateNeverMoves() public view {
        assertEq(_implementation(node), bytes32(uint256(uint160(address(v3Impl)))));
        assertEq(_adminSlot(node), adminSlotAtStart);
        assertEq(_initializedVersion(node), 3);
        assertEq(_proxyAdmin(node).owner(), PROXY_ADMIN_OWNER);
    }
}
