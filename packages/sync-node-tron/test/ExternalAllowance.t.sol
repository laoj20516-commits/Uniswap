// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncAccountFactory, MockTRC20} from "./utils/TestBase.sol";
import {SyncAccount} from "../contracts/account/SyncAccount.sol";
import {IPermit2} from "../contracts/interfaces/permit2/IPermit2.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/permit2/IAllowanceTransfer.sol";

interface IDomain {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// @dev External wallet A grants SyncAccount S a long-lived Permit2 allowance; S pulls via transferFrom.
contract ExternalAllowanceTest is TestBase {
    uint256 constant OWNER_A_KEY = 0xA11CE;
    uint256 constant SIGNER_KEY = 0xB0B;
    uint256 constant CO_KEY = 0xC0FFEE;
    address ownerA;
    address signer;
    address coSigner;
    address recipientB = address(0xBEEF);
    address stranger = address(0x5157);

    EvmCreate2SyncAccountFactory factory;
    address permit2;
    MockTRC20 token;
    bytes32 salt = bytes32(uint256(42));
    address accountS;

    function setUp() public {
        vm.warp(10 days);
        ownerA = vm.addr(OWNER_A_KEY);
        signer = vm.addr(SIGNER_KEY);
        coSigner = vm.addr(CO_KEY);
        factory = new EvmCreate2SyncAccountFactory();
        permit2 = deployPermit2();
        token = new MockTRC20();
        token.mint(ownerA, 1_000e6);

        SyncAccount.SignerInit[] memory signers = new SyncAccount.SignerInit[](1);
        signers[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, signer, 0, 0, 1);
        accountS = factory.createAccount(signers, 1, salt);
    }

    function _permitDigest(IAllowanceTransfer.PermitSingle memory p) internal view returns (bytes32) {
        bytes32 details = keccak256(
            abi.encode(
                keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"), p.details
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
                ),
                details,
                p.spender,
                p.sigDeadline
            )
        );
        return keccak256(abi.encodePacked(hex"1901", IDomain(permit2).DOMAIN_SEPARATOR(), structHash));
    }

    function _signPermit(IAllowanceTransfer.PermitSingle memory p) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_A_KEY, _permitDigest(p));
        return abi.encodePacked(r, s, v);
    }

    function _tip712Digest(address verifying, bytes32 structHash) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("SyncAccount")),
                keccak256(bytes("1")),
                block.chainid & 0xffffffff,
                verifying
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

    function _packK1(uint256 key, bytes32 digest) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _grantUnlimitedLayers() internal returns (uint48 permitNonceAfter) {
        vm.prank(ownerA);
        token.approve(permit2, type(uint256).max);
        assertEq(token.allowance(ownerA, permit2), type(uint256).max, "layer1 max");

        (, , uint48 nonceBefore) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle(
            IAllowanceTransfer.PermitDetails(
                address(token), type(uint160).max, type(uint48).max, nonceBefore
            ),
            accountS,
            block.timestamp + 1 hours
        );
        bytes memory sig = _signPermit(p);
        // Relayer (anyone) submits; resources are the caller's, not A's.
        IPermit2(permit2).permit(ownerA, p, sig);

        (uint160 amt, uint48 exp, uint48 n) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        assertEq(uint256(amt), type(uint160).max, "layer2 amount");
        assertEq(uint256(exp), type(uint48).max, "layer2 expiration");
        assertEq(uint256(n), uint256(nonceBefore) + 1, "permit increments nonce");
        return n;
    }

    function _transferCall(uint160 amount, address to)
        internal
        view
        returns (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks)
    {
        calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(
            permit2,
            0,
            abi.encodeWithSignature("transferFrom(address,address,uint160,address)", ownerA, to, amount, address(token))
        );
        (, , uint48 n) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        checks = new SyncAccount.Check[](2);
        checks[0] = SyncAccount.Check(
            permit2,
            abi.encodeWithSignature("allowance(address,address,address)", ownerA, address(token), accountS),
            keccak256(abi.encode(type(uint160).max, type(uint48).max, n))
        );
        checks[1] = SyncAccount.Check(
            address(token),
            abi.encodeWithSignature("balanceOf(address)", to),
            keccak256(abi.encode(token.balanceOf(to) + amount))
        );
    }

    function _signExecute(SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks)
        internal
        returns (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs)
    {
        nonce_ = SyncAccount(payable(accountS)).nonce();
        deadline = block.timestamp + 1 hours;
        bytes32 digest = _tip712Digest(accountS, _executeStructHash(calls, checks, nonce_, deadline));
        sigs = new SyncAccount.Signature[](1);
        // Pack the signature before any vm.expectRevert — vm.sign would otherwise consume it.
        sigs[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(signer))), _packK1(SIGNER_KEY, digest));
    }

    function _executeAsSigner(SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) internal {
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _signExecute(calls, checks);
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
    }

    function test_twoLayerMaxThenRepeatedPullsKeepUint160Max() public {
        uint48 n = _grantUnlimitedLayers();
        assertEq(token.balanceOf(accountS), 0, "S holds nothing");

        (SyncAccount.Call[] memory calls1, SyncAccount.Check[] memory checks1) = _transferCall(4e6, recipientB);
        _executeAsSigner(calls1, checks1);
        assertEq(token.balanceOf(recipientB), 4e6, "first pull");
        assertEq(token.balanceOf(ownerA), 1_000e6 - 4e6, "A decreased");
        assertEq(token.balanceOf(accountS), 0, "S still empty");
        (uint160 amt1, uint48 exp1, uint48 n1) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        assertEq(uint256(amt1), type(uint160).max, "still unlimited after first");
        assertEq(uint256(exp1), type(uint48).max, "still max expiration");
        assertEq(uint256(n1), uint256(n), "transferFrom does not bump nonce");

        // No new A signature: second pull reuses the same layer-2 grant.
        (SyncAccount.Call[] memory calls2, SyncAccount.Check[] memory checks2) = _transferCall(6e6, recipientB);
        _executeAsSigner(calls2, checks2);
        assertEq(token.balanceOf(recipientB), 10e6, "second pull");
        (uint160 amt2,,) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        assertEq(uint256(amt2), type(uint160).max, "still unlimited after second");
    }

    function test_tamperedRecipientOrAmountFailsSignatureCheck() public {
        _grantUnlimitedLayers();
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _transferCall(1e6, recipientB);
        (uint256 nonce_, uint256 deadline, SyncAccount.Signature[] memory sigs) = _signExecute(calls, checks);

        // Mutate recipient after signing → digest no longer matches.
        calls[0].data = abi.encodeWithSignature(
            "transferFrom(address,address,uint160,address)", ownerA, stranger, uint160(1e6), address(token)
        );
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidSignature.selector, uint256(0)));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);

        // Restore call, mutate amount.
        calls[0].data = abi.encodeWithSignature(
            "transferFrom(address,address,uint160,address)", ownerA, recipientB, uint160(2e6), address(token)
        );
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidSignature.selector, uint256(0)));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, sigs);
        assertEq(token.balanceOf(recipientB), 0, "no transfer");
        assertEq(SyncAccount(payable(accountS)).nonce(), nonce_, "nonce unchanged");
    }

    function test_revokeLayer1OrLayer2BlocksLaterPull() public {
        _grantUnlimitedLayers();

        vm.prank(ownerA);
        token.approve(permit2, 0);
        (SyncAccount.Call[] memory calls1, SyncAccount.Check[] memory checks1) = _transferCall(1e6, recipientB);
        (uint256 n1, uint256 d1, SyncAccount.Signature[] memory s1) = _signExecute(calls1, checks1);
        // transferFrom needs both layers; layer-1 gone → Permit2 reports TRANSFER_FROM_FAILED, wrapped as CallFailed.
        vm.expectRevert();
        SyncAccount(payable(accountS)).executeWithSignatures(calls1, checks1, n1, d1, s1);
        assertEq(token.balanceOf(recipientB), 0, "blocked by layer1 revoke");
        assertEq(SyncAccount(payable(accountS)).nonce(), 0, "failed execute does not consume nonce");

        vm.prank(ownerA);
        token.approve(permit2, type(uint256).max);
        vm.prank(ownerA);
        IPermit2(permit2).approve(address(token), accountS, 0, type(uint48).max);
        (SyncAccount.Call[] memory calls2, SyncAccount.Check[] memory checks2) = _transferCall(1e6, recipientB);
        (uint256 n2, uint256 d2, SyncAccount.Signature[] memory s2) = _signExecute(calls2, checks2);
        // Permit2 InsufficientAllowance is wrapped as SyncAccount.CallFailed(index, reason).
        vm.expectRevert();
        SyncAccount(payable(accountS)).executeWithSignatures(calls2, checks2, n2, d2, s2);
        assertEq(token.balanceOf(recipientB), 0, "blocked by layer2 revoke");
    }

    function test_oldPermitSingleCannotReplay() public {
        (, , uint48 nonceBefore) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        vm.prank(ownerA);
        token.approve(permit2, type(uint256).max);
        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle(
            IAllowanceTransfer.PermitDetails(address(token), type(uint160).max, type(uint48).max, nonceBefore),
            accountS,
            block.timestamp + 1 hours
        );
        bytes memory sig = _signPermit(p);
        IPermit2(permit2).permit(ownerA, p, sig);

        vm.expectRevert(abi.encodeWithSignature("InvalidNonce()"));
        IPermit2(permit2).permit(ownerA, p, sig);
    }

    function test_failedCheckRollsBackTransferAndNonce() public {
        _grantUnlimitedLayers();
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _transferCall(3e6, recipientB);
        // Wrong expected B balance → whole execute reverts.
        checks[1].resultHash = keccak256(abi.encode(uint256(999)));
        uint256 nonceBefore = SyncAccount(payable(accountS)).nonce();
        uint256 aBefore = token.balanceOf(ownerA);

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = _tip712Digest(accountS, _executeStructHash(calls, checks, nonceBefore, deadline));
        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(signer))), _packK1(SIGNER_KEY, digest));
        vm.expectRevert();
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonceBefore, deadline, sigs);

        assertEq(token.balanceOf(ownerA), aBefore, "A balance rolled back");
        assertEq(token.balanceOf(recipientB), 0, "B got nothing");
        assertEq(SyncAccount(payable(accountS)).nonce(), nonceBefore, "S nonce rolled back");
    }

    function test_thresholdK1SignerCanOperateWholeAccountGrant() public {
        // Redeploy S with two K1 signers, threshold 2; either path still spends A's grant once weight is met.
        SyncAccount.SignerInit[] memory signers = new SyncAccount.SignerInit[](2);
        signers[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, signer, 0, 0, 1);
        signers[1] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, coSigner, 0, 0, 1);
        bytes32 salt2 = bytes32(uint256(99));
        accountS = factory.createAccount(signers, 2, salt2);

        _grantUnlimitedLayers();
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) = _transferCall(2e6, recipientB);
        uint256 nonce_ = SyncAccount(payable(accountS)).nonce();
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = _tip712Digest(accountS, _executeStructHash(calls, checks, nonce_, deadline));

        SyncAccount.Signature[] memory one = new SyncAccount.Signature[](1);
        one[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(signer))), _packK1(SIGNER_KEY, digest));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InsufficientWeight.selector, uint256(1), uint64(2)));
        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, one);

        SyncAccount.Signature[] memory both = new SyncAccount.Signature[](2);
        // Sorted by signerId ascending (address order).
        address first = signer < coSigner ? signer : coSigner;
        address second = signer < coSigner ? coSigner : signer;
        uint256 firstKey = first == signer ? SIGNER_KEY : CO_KEY;
        uint256 secondKey = second == signer ? SIGNER_KEY : CO_KEY;
        both[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(first))), _packK1(firstKey, digest));
        both[1] = SyncAccount.Signature(1, bytes32(uint256(uint160(second))), _packK1(secondKey, digest));

        SyncAccount(payable(accountS)).executeWithSignatures(calls, checks, nonce_, deadline, both);
        assertEq(token.balanceOf(recipientB), 2e6, "threshold met");
    }

    function test_approvePathDoesNotIncrementNonceUnlikePermit() public {
        vm.prank(ownerA);
        token.approve(permit2, type(uint256).max);
        (, , uint48 n0) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        vm.prank(ownerA);
        IPermit2(permit2).approve(address(token), accountS, type(uint160).max, type(uint48).max);
        (, , uint48 n1) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        assertEq(uint256(n1), uint256(n0), "approve leaves nonce unchanged");

        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle(
            IAllowanceTransfer.PermitDetails(address(token), type(uint160).max, type(uint48).max, n1),
            accountS,
            block.timestamp + 1 hours
        );
        IPermit2(permit2).permit(ownerA, p, _signPermit(p));
        (, , uint48 n2) = IPermit2(permit2).allowance(ownerA, address(token), accountS);
        assertEq(uint256(n2), uint256(n1) + 1, "permit increments nonce");
    }
}
