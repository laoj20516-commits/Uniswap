// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncAccountFactory, MockTRC20, FalseToken} from "./utils/TestBase.sol";
import {SyncAccount} from "../contracts/account/SyncAccount.sol";

/// @dev External wallet A approves SyncAccount S directly on the token (no Permit2); S pulls with token.transferFrom,
///      and the balance checks catch a token that returns false instead of reverting.
contract DirectAllowanceTest is TestBase {
    uint256 constant SIGNER_KEY = 0xB0B;
    address ownerA = address(0xA11CE);
    address signer;
    address recipientB = address(0xBEEF);
    address stranger = address(0x5157);

    EvmCreate2SyncAccountFactory factory;
    MockTRC20 token;
    address accountS;

    function setUp() public {
        vm.warp(10 days);
        signer = vm.addr(SIGNER_KEY);
        factory = new EvmCreate2SyncAccountFactory();
        token = new MockTRC20();
        token.mint(ownerA, 1_000e6);
        token.mint(recipientB, 7e6);

        SyncAccount.SignerInit[] memory signers = new SyncAccount.SignerInit[](1);
        signers[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, signer, 0, 0, 1);
        accountS = factory.createAccount(signers, 1, bytes32(uint256(42)));
    }

    function _tip712Digest(bytes32 structHash) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("SyncAccount")),
                keccak256(bytes("1")),
                block.chainid & 0xffffffff,
                accountS
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function _executeStructHash(
        SyncAccount.Call[] memory calls,
        SyncAccount.Check[] memory checks,
        uint256 nonce_,
        uint256 deadline
    ) internal pure returns (bytes32) {
        bytes32[] memory callHashes = new bytes32[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            callHashes[i] = keccak256(
                abi.encode(
                    keccak256("Call(address target,uint256 value,bytes data)"),
                    calls[i].target,
                    calls[i].value,
                    keccak256(calls[i].data)
                )
            );
        }
        bytes32[] memory checkHashes = new bytes32[](checks.length);
        for (uint256 i = 0; i < checks.length; i++) {
            checkHashes[i] = keccak256(
                abi.encode(
                    keccak256("Check(address target,bytes data,bytes32 resultHash)"),
                    checks[i].target,
                    keccak256(checks[i].data),
                    checks[i].resultHash
                )
            );
        }
        return keccak256(
            abi.encode(
                keccak256(
                    "Execute(Call[] calls,Check[] checks,uint256 nonce,uint256 deadline)Call(address target,uint256 value,bytes data)Check(address target,bytes data,bytes32 resultHash)"
                ),
                keccak256(abi.encodePacked(callHashes)),
                keccak256(abi.encodePacked(checkHashes)),
                nonce_,
                deadline
            )
        );
    }

    /// One call USDT.transferFrom(A, B, amount); checks balanceOf(A) = before − amount, balanceOf(B) = before + amount.
    function _directPlan(MockTRC20 t, uint256 amount, address to)
        internal
        view
        returns (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks)
    {
        calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(
            address(t), 0, abi.encodeWithSignature("transferFrom(address,address,uint256)", ownerA, to, amount)
        );
        checks = new SyncAccount.Check[](2);
        checks[0] = SyncAccount.Check(
            address(t),
            abi.encodeWithSignature("balanceOf(address)", ownerA),
            keccak256(abi.encode(t.balanceOf(ownerA) - amount))
        );
        checks[1] = SyncAccount.Check(
            address(t), abi.encodeWithSignature("balanceOf(address)", to), keccak256(abi.encode(t.balanceOf(to) + amount))
        );
    }

    function _sign(SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks)
        internal
        returns (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs)
    {
        nonce_ = SyncAccount(payable(accountS)).nonce();
        deadline = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_KEY, _tip712Digest(_executeStructHash(calls, checks, nonce_, deadline)));
        sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(signer))), abi.encodePacked(r, s, v));
    }

    function _execute(SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) internal {
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
    }

    function _approveS(MockTRC20 t, uint256 amount) internal {
        vm.prank(ownerA);
        t.approve(accountS, amount);
        assertEq(t.allowance(ownerA, accountS), amount, "allowance(A, S)");
    }

    function test_directMaxApproveThenRepeatedPullsWithoutNewOwnerSignature() public {
        _approveS(token, type(uint256).max);

        (SyncAccount.Call[] memory calls1, SyncAccount.Check[] memory checks1) = _directPlan(token, 4e6, recipientB);
        _execute(calls1, checks1);
        assertEq(token.balanceOf(ownerA), 1_000e6 - 4e6, "A decreased by the first amount");
        assertEq(token.balanceOf(recipientB), 7e6 + 4e6, "B increased by the first amount");
        assertEq(token.balanceOf(accountS), 0, "S never holds the funds");

        (SyncAccount.Call[] memory calls2, SyncAccount.Check[] memory checks2) = _directPlan(token, 6e6, recipientB);
        _execute(calls2, checks2);
        assertEq(token.balanceOf(ownerA), 1_000e6 - 10e6, "A decreased by both amounts");
        assertEq(token.balanceOf(recipientB), 7e6 + 10e6, "B increased by both amounts");
        assertEq(SyncAccount(payable(accountS)).nonce(), 2, "one nonce per execute");
    }

    function test_falseReturningTransferFromIsCaughtByBalanceCheck() public {
        FalseToken bad = new FalseToken();
        bad.mint(ownerA, 1_000e6);
        _approveS(bad, type(uint256).max);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _directPlan(bad, 1e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);

        // The call "succeeds" with false; balanceOf(A) is unchanged, so check 0 reverts the whole execute.
        vm.expectRevert(
            abi.encodeWithSelector(SyncAccount.CheckFailed.selector, uint256(0), keccak256(abi.encode(uint256(1_000e6))))
        );
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(SyncAccount(payable(accountS)).nonce(), nonce_, "nonce not consumed");
    }

    function test_tamperedRecipientOrAmountFailsSignatureCheck() public {
        _approveS(token, type(uint256).max);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _directPlan(token, 1e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);

        calls[0].data = abi.encodeWithSignature("transferFrom(address,address,uint256)", ownerA, stranger, uint256(1e6));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidSignature.selector, uint256(0)));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);

        calls[0].data = abi.encodeWithSignature("transferFrom(address,address,uint256)", ownerA, recipientB, uint256(2e6));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidSignature.selector, uint256(0)));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(token.balanceOf(stranger), 0, "no transfer to the stranger");
        assertEq(token.balanceOf(recipientB), 7e6, "no transfer to B");
    }

    function test_revokeToZeroBlocksLaterPull() public {
        _approveS(token, type(uint256).max);
        _approveS(token, 0);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _directPlan(token, 1e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);
        vm.expectRevert();
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(token.balanceOf(recipientB), 7e6, "blocked after revoke");
        assertEq(SyncAccount(payable(accountS)).nonce(), nonce_, "failed execute does not consume nonce");
    }

    function test_balanceMovedAfterSigningRollsBackTransferAndNonce() public {
        _approveS(token, type(uint256).max);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _directPlan(token, 3e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);
        // A receives funds between signing and relaying: the pinned "A after" no longer holds.
        token.mint(ownerA, 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                SyncAccount.CheckFailed.selector, uint256(0), keccak256(abi.encode(uint256(1_000e6 + 1 - 3e6)))
            )
        );
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(token.balanceOf(ownerA), 1_000e6 + 1, "A rolled back");
        assertEq(token.balanceOf(recipientB), 7e6, "B rolled back");
        assertEq(SyncAccount(payable(accountS)).nonce(), nonce_, "nonce rolled back");
    }

    function test_replayOfExecutedPlanIsRejected() public {
        _approveS(token, type(uint256).max);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _directPlan(token, 1e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _sign(calls, checks);
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidNonce.selector, nonce_ + 1, nonce_));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(token.balanceOf(recipientB), 7e6 + 1e6, "pulled exactly once");
    }
}
