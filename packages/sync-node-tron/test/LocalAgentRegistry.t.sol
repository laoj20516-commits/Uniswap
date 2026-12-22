// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncAccountFactory, MockTRC20} from "./utils/TestBase.sol";
import {LocalAgentRegistry} from "../contracts/account/LocalAgentRegistry.sol";
import {SyncAccount} from "../contracts/account/SyncAccount.sol";

contract LocalAgentRegistryTest is TestBase {
    uint256 constant OWNER_KEY = 0xA11CE;
    uint256 constant P256_KEY = 0xC0FFEE;
    bytes32 constant AGENT = keccak256("agent-1");

    LocalAgentRegistry registry;
    address owner;
    address controller = address(0xC0);
    address token = address(0x70CE);
    address recipient = address(0xB0B);
    address stranger = address(0x5157);

    function setUp() public {
        vm.warp(10 days);
        owner = vm.addr(OWNER_KEY);
        registry = new LocalAgentRegistry();
    }

    function _bind() internal {
        vm.prank(owner);
        registry.setController(controller);
    }

    function _grant(address to, uint256 maxAmount, uint64 notBefore, uint64 notAfter) internal returns (uint256) {
        vm.prank(controller);
        return registry.grant(owner, AGENT, token, to, maxAmount, notBefore, notAfter);
    }

    function _defaultGrant() internal returns (uint256) {
        return _grant(recipient, 5e6, uint64(block.timestamp), uint64(block.timestamp + 1 days));
    }

    function _status(uint256 id, uint256 amount) internal view returns (LocalAgentRegistry.Status) {
        return registry.authorizationStatus(id, owner, AGENT, token, recipient, amount);
    }

    function _assertStatus(uint256 id, uint256 amount, LocalAgentRegistry.Status want, string memory reason) internal view {
        assertEq(uint256(_status(id, amount)), uint256(want), reason);
    }

    function _signSetController(address controller_, uint256 nonce_, uint256 deadline, bool tronMessage)
        internal
        returns (bytes memory)
    {
        bytes32 digest = registry.hashSetController(owner, controller_, nonce_, deadline);
        if (tronMessage) digest = keccak256(abi.encodePacked("\x19TRON Signed Message:\n32", digest));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_KEY, digest);
        return abi.encodePacked(r, s, v);
    }

    // ---------------------------------------------------------------- binding

    function test_should_bind_controller_when_owner_calls_directly() public {
        _bind();
        assertEq(registry.controllerOf(owner), controller, "controller bound");
        assertEq(uint256(registry.epochOf(owner)), 1, "epoch advanced on bind");
    }

    function test_should_reject_owner_as_own_controller() public {
        vm.prank(owner);
        vm.expectRevert(LocalAgentRegistry.InvalidController.selector);
        registry.setController(owner);
    }

    function test_should_bind_with_typed_and_tron_message_signatures_submitted_by_anyone() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory typed = _signSetController(controller, 0, deadline, false);
        vm.prank(stranger);
        registry.setControllerWithSig(owner, controller, 0, deadline, 1, typed);
        assertEq(registry.controllerOf(owner), controller, "typed bind");

        bytes memory tronMsg = _signSetController(address(0), 1, deadline, true);
        vm.prank(stranger);
        registry.setControllerWithSig(owner, address(0), 1, deadline, 2, tronMsg);
        assertEq(registry.controllerOf(owner), address(0), "tron-message unbind");
        assertEq(registry.setControllerNonce(owner), 2, "nonce advanced twice");
    }

    function test_should_reject_replayed_expired_or_foreign_bind_signatures() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _signSetController(controller, 0, deadline, false);
        registry.setControllerWithSig(owner, controller, 0, deadline, 1, sig);

        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.InvalidNonce.selector, uint256(1), uint256(0)));
        registry.setControllerWithSig(owner, controller, 0, deadline, 1, sig);

        bytes memory late = _signSetController(stranger, 1, block.timestamp - 1, false);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.SignatureExpired.selector, block.timestamp - 1));
        registry.setControllerWithSig(owner, stranger, 1, block.timestamp - 1, 1, late);

        bytes memory forController = _signSetController(controller, 1, deadline, false);
        vm.expectRevert(LocalAgentRegistry.InvalidSignature.selector);
        registry.setControllerWithSig(owner, stranger, 1, deadline, 1, forController);

        vm.expectRevert(LocalAgentRegistry.InvalidSignature.selector);
        registry.setControllerWithSig(owner, controller, 1, deadline, 2, forController);

        vm.expectRevert(LocalAgentRegistry.InvalidSignature.selector);
        registry.setControllerWithSig(owner, controller, 1, deadline, 3, forController);
        assertEq(registry.controllerOf(owner), controller, "binding unchanged by rejected signatures");
    }

    // ---------------------------------------------------------------- grants

    function test_should_return_ok_when_grant_matches_and_is_in_window() public {
        _bind();
        uint256 id = _defaultGrant();
        _assertStatus(id, 5e6, LocalAgentRegistry.Status.OK, "exact cap");
        assertTrue(registry.isAuthorized(id, owner, AGENT, token, recipient, 1), "isAuthorized");
        LocalAgentRegistry.Grant memory g = registry.getGrant(id);
        assertEq(g.controller, controller, "grant records controller");
        assertEq(uint256(g.epoch), 1, "grant records epoch");
    }

    function test_should_reject_grant_when_caller_is_not_current_controller() public {
        vm.prank(controller);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.NotController.selector, owner, controller));
        registry.grant(owner, AGENT, token, recipient, 1, uint64(block.timestamp), uint64(block.timestamp + 1));

        _bind();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.NotController.selector, owner, owner));
        registry.grant(owner, AGENT, token, recipient, 1, uint64(block.timestamp), uint64(block.timestamp + 1));
    }

    function test_should_reject_malformed_grants() public {
        _bind();
        uint64 nowTs = uint64(block.timestamp);
        vm.startPrank(controller);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, bytes32(0), token, recipient, 1, nowTs, nowTs + 1);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, address(0), recipient, 1, nowTs, nowTs + 1);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, token, owner, 1, nowTs, nowTs + 1);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, token, recipient, 0, nowTs, nowTs + 1);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, token, recipient, 1, nowTs, nowTs);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, token, recipient, 1, nowTs - 10, nowTs);
        vm.expectRevert(LocalAgentRegistry.InvalidGrant.selector);
        registry.grant(owner, AGENT, token, recipient, 1, nowTs, nowTs + 90 days + 1);
        vm.stopPrank();
        assertEq(registry.grantCount(), 0, "nothing recorded");
    }

    function test_should_report_each_mismatch_without_falling_back() public {
        _bind();
        uint256 id = _defaultGrant();
        assertEq(uint256(_status(id + 1, 1)), uint256(LocalAgentRegistry.Status.UNKNOWN_GRANT), "unknown id");
        assertEq(uint256(_status(0, 1)), uint256(LocalAgentRegistry.Status.UNKNOWN_GRANT), "id zero never valid");
        assertEq(
            uint256(registry.authorizationStatus(id, stranger, AGENT, token, recipient, 1)),
            uint256(LocalAgentRegistry.Status.OWNER_MISMATCH),
            "owner"
        );
        assertEq(
            uint256(registry.authorizationStatus(id, owner, bytes32(0), token, recipient, 1)),
            uint256(LocalAgentRegistry.Status.AGENT_MISMATCH),
            "empty agent id is not a wildcard"
        );
        assertEq(
            uint256(registry.authorizationStatus(id, owner, AGENT, address(0), recipient, 1)),
            uint256(LocalAgentRegistry.Status.TOKEN_MISMATCH),
            "token"
        );
        assertEq(
            uint256(registry.authorizationStatus(id, owner, AGENT, token, stranger, 1)),
            uint256(LocalAgentRegistry.Status.RECIPIENT_MISMATCH),
            "recipient"
        );
        _assertStatus(id, 5e6 + 1, LocalAgentRegistry.Status.AMOUNT_EXCEEDED, "over cap");
        _assertStatus(id, 0, LocalAgentRegistry.Status.AMOUNT_EXCEEDED, "zero amount");
    }

    function test_should_accept_any_recipient_except_owner_or_zero_when_grant_is_open() public {
        _bind();
        uint256 id = _grant(address(0), 5e6, uint64(block.timestamp), uint64(block.timestamp + 1 days));
        assertEq(
            uint256(registry.authorizationStatus(id, owner, AGENT, token, stranger, 1)),
            uint256(LocalAgentRegistry.Status.OK),
            "open recipient"
        );
        assertEq(
            uint256(registry.authorizationStatus(id, owner, AGENT, token, owner, 1)),
            uint256(LocalAgentRegistry.Status.RECIPIENT_MISMATCH),
            "self transfer rejected"
        );
        assertEq(
            uint256(registry.authorizationStatus(id, owner, AGENT, token, address(0), 1)),
            uint256(LocalAgentRegistry.Status.RECIPIENT_MISMATCH),
            "zero recipient rejected"
        );
    }

    function test_should_enforce_validity_window() public {
        _bind();
        uint64 start = uint64(block.timestamp + 1 hours);
        uint64 end = start + 1 hours;
        uint256 id = _grant(recipient, 5e6, start, end);
        _assertStatus(id, 1, LocalAgentRegistry.Status.NOT_YET_VALID, "before window");
        vm.warp(start);
        _assertStatus(id, 1, LocalAgentRegistry.Status.OK, "at notBefore");
        vm.warp(end - 1);
        _assertStatus(id, 1, LocalAgentRegistry.Status.OK, "last valid second");
        vm.warp(end);
        _assertStatus(id, 1, LocalAgentRegistry.Status.EXPIRED, "at notAfter");
    }

    // ---------------------------------------------------------------- revocation

    function test_should_revoke_single_grant_by_owner_or_controller_only() public {
        _bind();
        uint256 a = _defaultGrant();
        uint256 b = _defaultGrant();

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.NotOwnerOrController.selector, stranger));
        registry.revoke(a);

        vm.prank(owner);
        registry.revoke(a);
        _assertStatus(a, 1, LocalAgentRegistry.Status.REVOKED, "owner revoked a");
        _assertStatus(b, 1, LocalAgentRegistry.Status.OK, "b untouched");

        vm.prank(controller);
        registry.revoke(b);
        _assertStatus(b, 1, LocalAgentRegistry.Status.REVOKED, "controller revoked b");

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.AlreadyRevoked.selector, a));
        registry.revoke(a);

        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.UnknownGrant.selector, uint256(99)));
        registry.revoke(99);
    }

    function test_should_invalidate_all_grants_on_revokeAll_rebind_or_unbind() public {
        _bind();
        uint256 a = _defaultGrant();
        vm.prank(controller);
        registry.revokeAll(owner);
        _assertStatus(a, 1, LocalAgentRegistry.Status.STALE_BINDING, "revokeAll by controller");
        assertEq(registry.controllerOf(owner), controller, "binding kept");

        uint256 b = _defaultGrant();
        _assertStatus(b, 1, LocalAgentRegistry.Status.OK, "new grant after revokeAll");
        vm.prank(owner);
        registry.setController(stranger);
        _assertStatus(b, 1, LocalAgentRegistry.Status.STALE_BINDING, "rebind invalidates");

        vm.prank(stranger);
        uint256 c = registry.grant(owner, AGENT, token, recipient, 1, uint64(block.timestamp), uint64(block.timestamp + 1));
        vm.prank(owner);
        registry.setController(address(0));
        _assertStatus(c, 1, LocalAgentRegistry.Status.STALE_BINDING, "unbind invalidates");

        vm.prank(controller);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.NotOwnerOrController.selector, controller));
        registry.revokeAll(owner);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(LocalAgentRegistry.NotController.selector, owner, stranger));
        registry.grant(owner, AGENT, token, recipient, 1, uint64(block.timestamp), uint64(block.timestamp + 1));
    }

    // ---------------------------------------------------------------- SyncAccount as controller (passkey path)

    function _p256Exec(SyncAccount acct, SyncAccount.Call[] memory calls) internal {
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        uint256 nonce_ = acct.nonce();
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = acct.hashExecute(calls, checks, nonce_, deadline);
        (bytes32 r, bytes32 s) = vm.signP256(P256_KEY, digest);
        (uint256 qx, uint256 qy) = vm.publicKeyP256(P256_KEY);
        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(acct.SCHEME_P256(), acct.p256SignerId(bytes32(qx), bytes32(qy)), abi.encode(r, s));
        vm.prank(stranger);
        acct.executeWithSignatures(calls, checks, nonce_, deadline, sigs);
    }

    function test_should_grant_and_revoke_through_syncaccount_with_p256_signature() public {
        EvmCreate2SyncAccountFactory factory = new EvmCreate2SyncAccountFactory();
        (uint256 qx, uint256 qy) = vm.publicKeyP256(P256_KEY);
        SyncAccount.SignerInit[] memory signers = new SyncAccount.SignerInit[](1);
        signers[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.P256, address(0), bytes32(qx), bytes32(qy), 1);
        SyncAccount acct = SyncAccount(payable(factory.createAccount(signers, 1, bytes32(uint256(7)))));
        MockTRC20 usdt = new MockTRC20();

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = registry.hashSetController(owner, address(acct), 0, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_KEY, digest);
        vm.prank(stranger);
        registry.setControllerWithSig(owner, address(acct), 0, deadline, 1, abi.encodePacked(r, s, v));

        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(
            address(registry),
            0,
            abi.encodeCall(
                LocalAgentRegistry.grant,
                (owner, AGENT, address(usdt), recipient, 1e6, uint64(block.timestamp), uint64(block.timestamp + 1 days))
            )
        );
        _p256Exec(acct, calls);
        assertEq(registry.grantCount(), 1, "granted via passkey-signed execute");
        assertTrue(registry.isAuthorized(1, owner, AGENT, address(usdt), recipient, 1e6), "authorized");

        calls[0] = SyncAccount.Call(address(registry), 0, abi.encodeCall(LocalAgentRegistry.revoke, (uint256(1))));
        _p256Exec(acct, calls);
        assertEq(
            uint256(registry.authorizationStatus(1, owner, AGENT, address(usdt), recipient, 1e6)),
            uint256(LocalAgentRegistry.Status.REVOKED),
            "revoked via passkey-signed execute"
        );
    }
}
