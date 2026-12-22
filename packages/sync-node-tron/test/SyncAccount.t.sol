// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncAccountFactory, EvmCreate2SyncNodeFactory, MockTRC20} from "./utils/TestBase.sol";
import {SyncAccount} from "../contracts/account/SyncAccount.sol";
import {SyncAccountFactory} from "../contracts/account/SyncAccountFactory.sol";
import {P256Native} from "../contracts/account/P256Native.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV3} from "../contracts/logic/SyncEngineV3.sol";
import {IPermit2} from "../contracts/interfaces/permit2/IPermit2.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/permit2/IAllowanceTransfer.sol";
import {P256} from "@openzeppelin/tron-contracts/utils/cryptography/P256.sol";

/// @dev UUPS V2 of SyncAccount; must be constructed with the same factory address as V1.
contract SyncAccountV2 is SyncAccount {
    constructor(address factory_) SyncAccount(factory_) {}

    function version() external pure override returns (string memory) {
        return "SyncAccount v2.0-TRON";
    }
}

contract SyncAccountTest is TestBase {
    uint256 constant OWNER_KEY = 0xA11CE;
    uint256 constant CO_KEY = 0xB0B;
    uint256 constant P256_KEY = 0xC0FFEE;
    address owner;
    address coSigner;
    address stranger = address(0x5157);
    address opsAccount = address(0x0B5);

    EvmCreate2SyncAccountFactory factory;
    address permit2;
    MockTRC20 token;
    SyncEngineV3 node;

    bytes32 salt = bytes32(uint256(1));

    function setUp() public {
        vm.warp(10 days);
        owner = vm.addr(OWNER_KEY);
        coSigner = vm.addr(CO_KEY);
        factory = new EvmCreate2SyncAccountFactory();
        permit2 = deployPermit2();
        token = new MockTRC20();

        DataNode dataNodeImpl = new DataNode(permit2);
        SyncEngineV3 v3Impl = new SyncEngineV3(permit2);
        EvmCreate2SyncNodeFactory nodeFactory =
            new EvmCreate2SyncNodeFactory(address(dataNodeImpl), address(this), address(this));
        address spender = nodeFactory.createSpender(address(this));
        nodeFactory.approveImplementation(address(v3Impl), 3);
        nodeFactory.setImplementationTemplate(address(v3Impl));
        nodeFactory.upgradeSpenderWithData(spender, abi.encodeCall(SyncEngineV3.initializeV3, ()));
        node = SyncEngineV3(payable(spender));
        node.config(opsAccount);
    }

    function _oneK1(address who, uint64 weight) internal pure returns (SyncAccount.SignerInit[] memory s) {
        s = new SyncAccount.SignerInit[](1);
        s[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, who, 0, 0, weight);
    }

    function _twoK1(uint64 w1, uint64 w2) internal view returns (SyncAccount.SignerInit[] memory s) {
        s = new SyncAccount.SignerInit[](2);
        s[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, owner, 0, 0, w1);
        s[1] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, coSigner, 0, 0, w2);
    }

    function _p256Signer(uint64 weight) internal view returns (SyncAccount.SignerInit memory s) {
        (uint256 qx, uint256 qy) = vm.publicKeyP256(P256_KEY);
        s = SyncAccount.SignerInit(SyncAccount.SignerKind.P256, address(0), bytes32(qx), bytes32(qy), weight);
    }

    function _packK1(uint256 key, bytes32 digest) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _tronMessageDigest(bytes32 digest) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19TRON Signed Message:\n32", digest));
    }

    /// @dev Mirrors TIP712Upgradeable domain (chainId masked to uint32) for a counterfactual verifyingContract.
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

    function _approveBatch(address account, address spender, uint160 amount, uint48 expiration)
        internal
        view
        returns (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks)
    {
        calls = new SyncAccount.Call[](2);
        calls[0] = SyncAccount.Call(
            address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, type(uint256).max)
        );
        calls[1] = SyncAccount.Call(
            permit2,
            0,
            abi.encodeWithSignature("approve(address,address,uint160,uint48)", address(token), spender, amount, expiration)
        );
        checks = new SyncAccount.Check[](2);
        checks[0] = SyncAccount.Check(
            address(token),
            abi.encodeWithSignature("allowance(address,address)", account, permit2),
            keccak256(abi.encode(type(uint256).max))
        );
        checks[1] = SyncAccount.Check(
            permit2,
            abi.encodeWithSignature("allowance(address,address,address)", account, address(token), spender),
            keccak256(abi.encode(amount, expiration, uint48(0)))
        );
    }

    function test_createAndExecute_approvesPermit2Atomically() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        address predicted = factory.predictAccount(signers, 1, salt);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) =
            _approveBatch(predicted, address(node), 10e6, uint48(block.timestamp + 1 days));

        vm.prank(owner);
        (address account,) = factory.createAndExecute(signers, 1, salt, calls, checks);
        assertEq(account, predicted, "CREATE2 address");
        assertEq(token.allowance(account, permit2), type(uint256).max, "TRC20 allowance");
        (uint160 amt, uint48 exp, uint48 n) = IPermit2(permit2).allowance(account, address(token), address(node));
        assertEq(uint256(amt), 10e6, "permit2 amount");
        assertEq(uint256(exp), block.timestamp + 1 days, "permit2 expiration");
        assertEq(uint256(n), 0, "permit2 nonce");
    }

    function test_createAndExecute_rollsBackWhenCheckFails() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        address predicted = factory.predictAccount(signers, 1, salt);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) =
            _approveBatch(predicted, address(node), 10e6, uint48(block.timestamp + 1 days));
        // Wrong expected allowance hash → whole createAndExecute reverts, no account, no approval.
        checks[0].resultHash = keccak256(abi.encode(uint256(1)));

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.CheckFailed.selector, uint256(0), keccak256(abi.encode(type(uint256).max))));
        factory.createAndExecute(signers, 1, salt, calls, checks);
        assertEq(predicted.code.length, 0, "not deployed");
        assertEq(token.allowance(predicted, permit2), 0, "no allowance");
    }

    function test_createAndExecute_rejectsNonSigner() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 1));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InsufficientWeight.selector, uint256(0), uint64(1)));
        factory.createAndExecute(signers, 1, salt, calls, checks);
    }

    function test_execute_requiresCallerWeight() public {
        SyncAccount.SignerInit[] memory signers = _twoK1(1, 1);
        address account = factory.createAccount(signers, 2, salt);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 1));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InsufficientWeight.selector, uint256(1), uint64(2)));
        SyncAccount(payable(account)).execute(calls, checks);
    }

    function test_executeWithSignatures_k1TypedAndTronMessage() public {
        SyncAccount.SignerInit[] memory signers = _twoK1(1, 1);
        address account = factory.createAccount(signers, 2, salt);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 7));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = SyncAccount(payable(account)).hashExecute(calls, checks, 0, deadline);

        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](2);
        // signerIds must be ascending: owner and coSigner ordered by address
        address first = owner < coSigner ? owner : coSigner;
        address second = owner < coSigner ? coSigner : owner;
        uint256 firstKey = first == owner ? OWNER_KEY : CO_KEY;
        uint256 secondKey = second == owner ? OWNER_KEY : CO_KEY;
        sigs[0] = SyncAccount.Signature(
            SyncAccount(payable(account)).SCHEME_K1_TYPED(),
            SyncAccount(payable(account)).k1SignerId(first),
            _packK1(firstKey, digest)
        );
        sigs[1] = SyncAccount.Signature(
            SyncAccount(payable(account)).SCHEME_K1_TRON_MESSAGE(),
            SyncAccount(payable(account)).k1SignerId(second),
            _packK1(secondKey, _tronMessageDigest(digest))
        );

        SyncAccount(payable(account)).executeWithSignatures(calls, checks, 0, deadline, sigs);
        assertEq(token.allowance(account, permit2), 7, "approved via relayed sigs");
        assertEq(SyncAccount(payable(account)).nonce(), 1, "nonce advanced");

        vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidNonce.selector, uint256(1), uint256(0)));
        SyncAccount(payable(account)).executeWithSignatures(calls, checks, 0, deadline, sigs);
    }

    function test_executeWithSignatures_p256AndRejectsUnsorted() public {
        SyncAccount.SignerInit[] memory signers = new SyncAccount.SignerInit[](2);
        signers[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, owner, 0, 0, 1);
        signers[1] = _p256Signer(1);
        address account = factory.createAccount(signers, 2, salt);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 3));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = SyncAccount(payable(account)).hashExecute(calls, checks, 0, deadline);
        (bytes32 r, bytes32 s) = vm.signP256(P256_KEY, digest);
        (uint256 qx, uint256 qy) = vm.publicKeyP256(P256_KEY);
        bytes32 p256Id = SyncAccount(payable(account)).p256SignerId(bytes32(qx), bytes32(qy));
        bytes32 k1Id = SyncAccount(payable(account)).k1SignerId(owner);

        SyncAccount.Signature[] memory badOrder = new SyncAccount.Signature[](2);
        // Deliberately descending signerIds.
        if (k1Id < p256Id) {
            badOrder[0] = SyncAccount.Signature(3, p256Id, abi.encode(r, s));
            badOrder[1] = SyncAccount.Signature(1, k1Id, _packK1(OWNER_KEY, digest));
        } else {
            badOrder[0] = SyncAccount.Signature(1, k1Id, _packK1(OWNER_KEY, digest));
            badOrder[1] = SyncAccount.Signature(3, p256Id, abi.encode(r, s));
        }
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.SignaturesNotSorted.selector, uint256(1)));
        SyncAccount(payable(account)).executeWithSignatures(calls, checks, 0, deadline, badOrder);

        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](2);
        if (k1Id < p256Id) {
            sigs[0] = SyncAccount.Signature(1, k1Id, _packK1(OWNER_KEY, digest));
            sigs[1] = SyncAccount.Signature(3, p256Id, abi.encode(r, s));
        } else {
            sigs[0] = SyncAccount.Signature(3, p256Id, abi.encode(r, s));
            sigs[1] = SyncAccount.Signature(1, k1Id, _packK1(OWNER_KEY, digest));
        }
        SyncAccount(payable(account)).executeWithSignatures(calls, checks, 0, deadline, sigs);
        assertEq(token.allowance(account, permit2), 3, "p256+k1");
    }

    function test_executeWithSignatures_rejectsExpired() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        address account = factory.createAccount(signers, 1, salt);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 1));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        uint256 deadline = block.timestamp - 1;
        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](0);
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.SignatureExpired.selector, deadline));
        SyncAccount(payable(account)).executeWithSignatures(calls, checks, 0, deadline, sigs);
    }

    function test_signerAdmin_onlySelfAndUpgrade() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 2);
        address account = factory.createAccount(signers, 2, salt);
        SyncAccount acct = SyncAccount(payable(account));

        vm.prank(owner);
        vm.expectRevert(SyncAccount.OnlySelf.selector);
        acct.addSigner(SyncAccount.SignerInit(SyncAccount.SignerKind.K1, coSigner, 0, 0, 1));

        SyncAccount.Call[] memory addCalls = new SyncAccount.Call[](1);
        addCalls[0] = SyncAccount.Call(
            account,
            0,
            abi.encodeCall(SyncAccount.addSigner, (SyncAccount.SignerInit(SyncAccount.SignerKind.K1, coSigner, 0, 0, 1)))
        );
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        vm.prank(owner);
        acct.execute(addCalls, checks);
        assertEq(uint256(acct.totalWeight()), 3, "weight after add");

        SyncAccountV2 v2 = new SyncAccountV2(acct.factory());
        SyncAccount.Call[] memory upCalls = new SyncAccount.Call[](1);
        upCalls[0] = SyncAccount.Call(
            account, 0, abi.encodeWithSignature("upgradeToAndCall(address,bytes)", address(v2), "")
        );
        vm.prank(owner);
        acct.execute(upCalls, checks);
        assertEq(SyncAccountV2(payable(account)).version(), "SyncAccount v2.0-TRON", "upgraded");
        assertEq(uint256(acct.threshold()), 2, "state preserved");
    }

    function test_isValidSignature_and_pullWithAllowanceFromAccount() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        address predicted = factory.predictAccount(signers, 1, salt);
        (SyncAccount.Call[] memory calls, SyncAccount.Check[] memory checks) =
            _approveBatch(predicted, address(node), 10e6, uint48(block.timestamp + 1 days));
        vm.prank(owner);
        (address account,) = factory.createAndExecute(signers, 1, salt, calls, checks);
        token.mint(account, 10e6);

        bytes32 permitHash = keccak256("foreign-permit-hash");
        bytes32 msgDigest = SyncAccount(payable(account)).hashMessage(permitHash);
        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(1, SyncAccount(payable(account)).k1SignerId(owner), _packK1(OWNER_KEY, msgDigest));
        assertEq(
            SyncAccount(payable(account)).isValidSignature(permitHash, abi.encode(sigs)),
            bytes4(0x1626ba7e),
            "TRC1271"
        );
        assertEq(
            SyncAccount(payable(account)).isValidSignature(permitHash, abi.encode(new SyncAccount.Signature[](0))),
            bytes4(0xffffffff),
            "empty weight"
        );

        vm.prank(opsAccount);
        node.pullWithAllowance(account, address(token), 4e6);
        assertEq(token.balanceOf(opsAccount), 4e6, "pulled from account via Permit2");
        assertEq(token.balanceOf(account), 6e6, "remainder");
    }

    function test_createAndExecuteWithSignatures_counterfactual() public {
        SyncAccount.SignerInit[] memory signers = _oneK1(owner, 1);
        address predicted = factory.predictAccount(signers, 1, salt);
        SyncAccount.Call[] memory calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", permit2, 9));
        SyncAccount.Check[] memory checks = new SyncAccount.Check[](0);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = _tip712Digest(predicted, _executeStructHash(calls, checks, 0, deadline));

        SyncAccount.Signature[] memory sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(1, bytes32(uint256(uint160(owner))), _packK1(OWNER_KEY, digest));

        assertEq(predicted.code.length, 0, "counterfactual");
        (address account,) = factory.createAndExecuteWithSignatures(signers, 1, salt, calls, checks, 0, deadline, sigs);
        assertEq(account, predicted, "deployed at predicted");
        assertEq(token.allowance(account, permit2), 9, "approved");
        assertEq(SyncAccount(payable(account)).hashExecute(calls, checks, 0, deadline), digest, "domain parity");
    }

    function test_p256Native_wycheproofAndFoundryKey() public view {
        // Exact Wycheproof vector from P256Native / OZ P256._tryVerifyNative; Foundry has no 0x100 precompile,
        // so verify falls back to P256.verifySolidity and must still accept the vector.
        assertTrue(
            P256Native.verify(
                0xbb5a52f42f9c9261ed4361f59422a1e30036e7c32b270c8807a419feca605023,
                bytes32(uint256(5)),
                bytes32(uint256(1)),
                0xa71af64de5126a4a4e02b7922d66ce9415ce88a4c9d25514d91082c8725ac957,
                0x5d47723c8fbe580bb369fec9c2665d8e30a435b9932645482e7c9f11e872296b
            ),
            "wycheproof via verifySolidity"
        );
        (uint256 x, uint256 y) = vm.publicKeyP256(P256_KEY);
        bytes32 digest = keccak256("sync-account-p256");
        (bytes32 rr, bytes32 ss) = vm.signP256(P256_KEY, digest);
        assertTrue(P256Native.verify(digest, rr, ss, bytes32(x), bytes32(y)), "foundry p256");
        assertTrue(P256.isValidPublicKey(bytes32(x), bytes32(y)), "pubkey on curve");
    }
}
