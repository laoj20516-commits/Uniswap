// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncAccountFactory, MockTRC20} from "./utils/TestBase.sol";
import {SyncAccount} from "../contracts/account/SyncAccount.sol";
import {P256Native} from "../contracts/account/P256Native.sol";
import {SyncAccountV1} from "./legacy/SyncAccountV1.sol";
import {EvmCreate2SyncAccountFactoryV1} from "./legacy/SyncAccountFactoryV1.sol";
import {WebAuthn} from "@openzeppelin/tron-contracts/utils/cryptography/WebAuthn.sol";
import {Base64} from "@openzeppelin/tron-contracts/utils/Base64.sol";
import {P256} from "@openzeppelin/tron-contracts/utils/cryptography/P256.sol";
import {TRC1967Proxy} from "@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol";

interface VmExt {
    function etch(address target, bytes calldata code) external;
    function readFile(string calldata path) external view returns (string memory);
    function parseJsonBytes32(string calldata json, string calldata key) external pure returns (bytes32);
    function parseJsonBytes32Array(string calldata json, string calldata key) external pure returns (bytes32[] memory);
    function parseJsonStringArray(string calldata json, string calldata key) external pure returns (string[] memory);
    function parseJsonBoolArray(string calldata json, string calldata key) external pure returns (bool[] memory);
    function parseJsonAddress(string calldata json, string calldata key) external pure returns (address);
    function expectEmit(bool checkTopic1, bool checkTopic2, bool checkTopic3, bool checkData, address emitter) external;
}

/// @dev Stand-ins for whatever answers at 0x100; their runtime code is etched there.
contract PrecompileAcceptsAll {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(0, 32)
        }
    }
}

contract PrecompileReverts {
    fallback() external {
        revert();
    }
}

contract PrecompileReturnsEmpty {
    fallback() external {
        assembly {
            return(0, 0)
        }
    }
}

contract PrecompileReturnsShort {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(1, 31)
        }
    }
}

contract PrecompileReturnsLong {
    fallback() external {
        assembly {
            mstore(0, 1)
            mstore(32, 0)
            return(0, 64)
        }
    }
}

contract PrecompileReturnsTwo {
    fallback() external {
        assembly {
            mstore(0, 2)
            return(0, 32)
        }
    }
}

contract PrecompileBurnsGas {
    fallback() external {
        assembly {
            for {} 1 {} {}
        }
    }
}

contract P256NativeHarness {
    function verify(bytes32 h, bytes32 r, bytes32 s, bytes32 qx, bytes32 qy) external view returns (bool) {
        return P256Native.verify(h, r, s, qx, qy);
    }

    function checkClientData(bytes32 challenge, bytes memory clientData, bytes32[] memory originHashes)
        external
        pure
        returns (bool)
    {
        return P256Native.checkClientData(challenge, clientData, originHashes);
    }

    function verifyWebAuthn(
        bytes32 challenge,
        WebAuthn.WebAuthnAuth memory auth,
        bytes32 qx,
        bytes32 qy,
        bytes32 rpIdHash,
        bytes32[] memory originHashes
    ) external view returns (bool) {
        return P256Native.verifyWebAuthn(challenge, auth, qx, qy, rpIdHash, originHashes);
    }
}

contract SyncAccountWebAuthnTest is TestBase {
    VmExt constant vmx = VmExt(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 constant P256_KEY = 0xC0FFEE;
    uint256 constant OWNER_KEY = 0xA11CE;
    uint256 constant HALF_N = 0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8;
    string constant RP_ID = "example.com";
    string constant ORIGIN = "https://wallet.example.com";
    string constant ORIGIN2 = "http://localhost:8792";
    bytes1 constant UP_UV = 0x05;
    bytes32 constant INITIALIZABLE_SLOT = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    EvmCreate2SyncAccountFactory factory;
    P256NativeHarness harness;
    MockTRC20 token;
    address owner;
    bytes32 qx;
    bytes32 qy;
    bytes32 passkeyId;
    bytes32 salt = bytes32(uint256(7));

    function setUp() public {
        vm.warp(10 days);
        factory = new EvmCreate2SyncAccountFactory();
        harness = new P256NativeHarness();
        token = new MockTRC20();
        owner = vm.addr(OWNER_KEY);
        (uint256 x, uint256 y) = vm.publicKeyP256(P256_KEY);
        (qx, qy) = (bytes32(x), bytes32(y));
        passkeyId = keccak256(abi.encode(qx, qy));
    }

    // ------------------------------------------------------------------ helpers

    function _signP256(bytes32 h) internal pure returns (bytes32 r, bytes32 s) {
        (r, s) = vm.signP256(P256_KEY, h);
        if (uint256(s) > HALF_N) s = bytes32(P256.N - uint256(s));
    }

    function _authData(string memory rpId, bytes1 flags) internal pure returns (bytes memory) {
        return abi.encodePacked(sha256(bytes(rpId)), flags, bytes4(0));
    }

    function _l3(bytes32 challenge, string memory origin) internal pure returns (string memory) {
        return string.concat(
            '{"type":"webauthn.get","challenge":"',
            Base64.encodeURL(abi.encodePacked(challenge)),
            '","origin":"',
            origin,
            '","crossOrigin":false}'
        );
    }

    /// @dev typeIndex 1 / challengeIndex 23 match the layout above (the v1 implementation reads them).
    function _auth(bytes memory authData, string memory clientData) internal pure returns (WebAuthn.WebAuthnAuth memory) {
        (bytes32 r, bytes32 s) = _signP256(sha256(abi.encodePacked(authData, sha256(bytes(clientData)))));
        return WebAuthn.WebAuthnAuth(r, s, 23, 1, authData, clientData);
    }

    function _webAuthnSig(string memory rpId, string memory clientData)
        internal
        view
        returns (SyncAccount.Signature[] memory sigs)
    {
        sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(4, passkeyId, abi.encode(_auth(_authData(rpId, UP_UV), clientData)));
    }

    function _rawSig(bytes32 digest) internal view returns (SyncAccount.Signature[] memory sigs) {
        (bytes32 r, bytes32 s) = _signP256(digest);
        sigs = new SyncAccount.Signature[](1);
        sigs[0] = SyncAccount.Signature(3, passkeyId, abi.encode(r, s));
    }

    function _origins(string memory a) internal pure returns (bytes32[] memory o) {
        o = new bytes32[](1);
        o[0] = keccak256(bytes(a));
    }

    function _policies(string memory rpId, bytes32[] memory originHashes)
        internal
        view
        returns (SyncAccount.WebAuthnPolicyInit[] memory p)
    {
        p = new SyncAccount.WebAuthnPolicyInit[](1);
        p[0] = SyncAccount.WebAuthnPolicyInit(passkeyId, sha256(bytes(rpId)), originHashes);
    }

    function _passkeySigner() internal view returns (SyncAccount.SignerInit[] memory s) {
        s = new SyncAccount.SignerInit[](1);
        s[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.P256, address(0), qx, qy, 1);
    }

    function _ownerAndPasskey() internal view returns (SyncAccount.SignerInit[] memory s) {
        s = new SyncAccount.SignerInit[](2);
        s[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, owner, 0, 0, 1);
        s[1] = SyncAccount.SignerInit(SyncAccount.SignerKind.P256, address(0), qx, qy, 1);
    }

    function _approve(uint256 amount) internal view returns (SyncAccount.Call[] memory calls) {
        calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", address(0xBEEF), amount));
    }

    function _selfCall(address account, bytes memory data) internal pure returns (SyncAccount.Call[] memory calls) {
        calls = new SyncAccount.Call[](1);
        calls[0] = SyncAccount.Call(account, 0, data);
    }

    function _noChecks() internal pure returns (SyncAccount.Check[] memory) {
        return new SyncAccount.Check[](0);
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

    function _executeStructHash(SyncAccount.Call[] memory calls, uint256 nonce_, uint256 deadline)
        internal
        pure
        returns (bytes32)
    {
        bytes32[] memory callHashes = new bytes32[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            callHashes[i] = keccak256(
                abi.encode(
                    keccak256("Call(address target,uint256 value,bytes data)"), calls[i].target, calls[i].value, keccak256(calls[i].data)
                )
            );
        }
        return keccak256(
            abi.encode(
                keccak256(
                    "Execute(Call[] calls,Check[] checks,uint256 nonce,uint256 deadline)Call(address target,uint256 value,bytes data)Check(address target,bytes data,bytes32 resultHash)"
                ),
                keccak256(abi.encodePacked(callHashes)),
                keccak256(""),
                nonce_,
                deadline
            )
        );
    }

    function _passkeyAccountWithPolicy() internal returns (SyncAccount acct) {
        acct = SyncAccount(payable(factory.createAccountWithWebAuthn(_passkeySigner(), 1, _policies(RP_ID, _origins(ORIGIN)), salt)));
    }

    function _execOk(SyncAccount acct, SyncAccount.Call[] memory calls, SyncAccount.Signature[] memory sigs)
        internal
        returns (bool ok)
    {
        uint256 n = acct.nonce();
        try acct.executeWithSignatures(calls, _noChecks(), n, block.timestamp + 1 hours, sigs) {
            ok = true;
        } catch {
            ok = false;
        }
    }

    // ------------------------------------------------------------------ P256Native.verify / precompile handling

    function test_verify_rejectsMalformedInputBeforeAskingThePrecompile() public {
        vmx.etch(address(0x100), address(new PrecompileAcceptsAll()).code);
        bytes32 h = keccak256("digest");
        (bytes32 r, bytes32 s) = _signP256(h);
        assertTrue(harness.verify(h, r, s, qx, qy), "valid");
        assertTrue(!harness.verify(h, 0, s, qx, qy), "r = 0");
        assertTrue(!harness.verify(h, bytes32(P256.N), s, qx, qy), "r = N");
        assertTrue(!harness.verify(h, r, 0, qx, qy), "s = 0");
        assertTrue(!harness.verify(h, r, bytes32(P256.N - uint256(s)), qx, qy), "high s");
        assertTrue(!harness.verify(h, r, s, qx, bytes32(uint256(qy) ^ 1)), "point off the curve");
        // Only an explicit 1 from the precompile is trusted without the Solidity path.
        assertTrue(harness.verify(keccak256("other"), r, s, qx, qy), "explicit 1 is accepted");
    }

    function test_verify_abnormalPrecompileFallsBackToSolidity() public {
        address[7] memory mocks = [
            address(0),
            address(new PrecompileReverts()),
            address(new PrecompileReturnsEmpty()),
            address(new PrecompileReturnsShort()),
            address(new PrecompileReturnsLong()),
            address(new PrecompileReturnsTwo()),
            address(new PrecompileBurnsGas())
        ];
        bytes32 h = keccak256("digest");
        (bytes32 r, bytes32 s) = _signP256(h);
        for (uint256 i = 0; i < mocks.length; i++) {
            vmx.etch(address(0x100), mocks[i] == address(0) ? bytes("") : mocks[i].code);
            assertTrue(harness.verify(h, r, s, qx, qy), "valid signature verified by the Solidity path");
            assertTrue(!harness.verify(keccak256("other"), r, s, qx, qy), "invalid signature still rejected");
        }
    }

    function test_verify_wycheproofVectorWithoutPrecompile() public view {
        assertTrue(
            harness.verify(
                0xbb5a52f42f9c9261ed4361f59422a1e30036e7c32b270c8807a419feca605023,
                bytes32(uint256(5)),
                bytes32(uint256(1)),
                0xa71af64de5126a4a4e02b7922d66ce9415ce88a4c9d25514d91082c8725ac957,
                0x5d47723c8fbe580bb369fec9c2665d8e30a435b9932645482e7c9f11e872296b
            ),
            "wycheproof"
        );
    }

    // ------------------------------------------------------------------ clientDataJSON rule

    function test_checkClientData_sharedVectors() public view {
        string memory json = vmx.readFile("test/fixtures/webauthn-client-data-vectors.json");
        bytes32 challenge = vmx.parseJsonBytes32(json, ".challenge");
        bytes32[] memory allowed = vmx.parseJsonBytes32Array(json, ".allowedOriginHashes");
        string[] memory names = vmx.parseJsonStringArray(json, ".names");
        string[] memory data = vmx.parseJsonStringArray(json, ".clientDataJSON");
        bool[] memory accept = vmx.parseJsonBoolArray(json, ".accept");
        require(names.length == data.length && data.length == accept.length && names.length > 20, "fixture shape");
        for (uint256 i = 0; i < names.length; i++) {
            assertTrue(harness.checkClientData(challenge, bytes(data[i]), allowed) == accept[i], names[i]);
        }
    }

    function test_verifyWebAuthn_authenticatorDataAndSignature() public view {
        bytes32 c = keccak256("challenge");
        bytes32 rp = sha256(bytes(RP_ID));
        bytes32[] memory o = _origins(ORIGIN);
        string memory cd = _l3(c, ORIGIN);
        assertTrue(harness.verifyWebAuthn(c, _auth(_authData(RP_ID, UP_UV), cd), qx, qy, rp, o), "valid");
        assertTrue(harness.verifyWebAuthn(c, _auth(_authData(RP_ID, 0x1d), cd), qx, qy, rp, o), "UP UV BE BS");
        assertTrue(!harness.verifyWebAuthn(c, _auth(_authData("evil.com", UP_UV), cd), qx, qy, rp, o), "rpIdHash");
        assertTrue(!harness.verifyWebAuthn(c, _auth(_authData(RP_ID, 0x04), cd), qx, qy, rp, o), "UP missing");
        assertTrue(!harness.verifyWebAuthn(c, _auth(_authData(RP_ID, 0x01), cd), qx, qy, rp, o), "UV missing");
        assertTrue(!harness.verifyWebAuthn(c, _auth(_authData(RP_ID, 0x15), cd), qx, qy, rp, o), "BS without BE");
        assertTrue(!harness.verifyWebAuthn(keccak256("other"), _auth(_authData(RP_ID, UP_UV), cd), qx, qy, rp, o), "challenge");

        bytes memory shortData = new bytes(36);
        WebAuthn.WebAuthnAuth memory a = _auth(_authData(RP_ID, UP_UV), cd);
        a.authenticatorData = shortData;
        assertTrue(!harness.verifyWebAuthn(c, a, qx, qy, rp, o), "authenticatorData < 37 bytes");

        a = _auth(_authData(RP_ID, UP_UV), cd);
        a.clientDataJSON = _l3(c, ORIGIN2);
        assertTrue(!harness.verifyWebAuthn(c, a, qx, qy, rp, _origins(ORIGIN2)), "signature over other clientDataJSON");
        a = _auth(_authData(RP_ID, UP_UV), cd);
        a.s = bytes32(P256.N - uint256(a.s));
        assertTrue(!harness.verifyWebAuthn(c, a, qx, qy, rp, o), "high s");
    }

    // ------------------------------------------------------------------ factory + initialization

    function test_passkeyOnly_firstDeployAndExecuteWithWebAuthn() public {
        SyncAccount.WebAuthnPolicyInit[] memory policies = _policies(RP_ID, _origins(ORIGIN));
        address predicted = factory.predictAccountWithWebAuthn(_passkeySigner(), 1, policies, salt);
        SyncAccount.Call[] memory calls = _approve(5);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = _tip712Digest(predicted, _executeStructHash(calls, 0, deadline));

        assertEq(predicted.code.length, 0, "counterfactual");
        (address account,) = factory.createAndExecuteWithSignaturesAndWebAuthn(
            _passkeySigner(), 1, policies, salt, calls, _noChecks(), 0, deadline, _webAuthnSig(RP_ID, _l3(digest, ORIGIN))
        );
        SyncAccount acct = SyncAccount(payable(account));
        assertEq(account, predicted, "deployed at prediction");
        assertEq(token.allowance(account, address(0xBEEF)), 5, "executed");
        assertEq(uint256(acct.initializedVersion()), 2, "initialized version");
        (bytes32 rp, bytes32[] memory origins) = acct.webAuthnPolicy(passkeyId);
        assertEq(rp, sha256(bytes(RP_ID)), "rpIdHash stored");
        assertTrue(origins.length == 1 && origins[0] == keccak256(bytes(ORIGIN)), "origin stored");
    }

    function test_predict_policyIsPartOfTheAddress() public {
        address a = factory.predictAccountWithWebAuthn(_passkeySigner(), 1, _policies(RP_ID, _origins(ORIGIN)), salt);
        address b = factory.predictAccountWithWebAuthn(_passkeySigner(), 1, _policies(RP_ID, _origins(ORIGIN2)), salt);
        address c = factory.predictAccountWithWebAuthn(_passkeySigner(), 1, _policies("example.org", _origins(ORIGIN)), salt);
        address d = factory.predictAccount(_passkeySigner(), 1, salt);
        assertTrue(a != b && a != c && a != d && b != c && b != d && c != d, "every policy change moves the address");
        assertEq(factory.createAccountWithWebAuthn(_passkeySigner(), 1, _policies(RP_ID, _origins(ORIGIN)), salt), a, "deploys at a");
        assertTrue(factory.isAccount(a), "registered");
        assertEq(factory.createAccountWithWebAuthn(_passkeySigner(), 1, _policies(RP_ID, _origins(ORIGIN)), salt), a, "reuses");
    }

    function test_predict_matchesTheOffChainVectors() public {
        string memory json = vmx.readFile("test/fixtures/account-prediction-vectors.json");
        assertEq(address(factory), vmx.parseJsonAddress(json, ".factory"), "fixture factory address");
        assertEq(factory.accountImplementation(), vmx.parseJsonAddress(json, ".implementation"), "fixture implementation");
        assertEq(keccak256(type(TRC1967Proxy).creationCode), vmx.parseJsonBytes32(json, ".proxyCreationCodeHash"), "proxy code");
        assertEq(qx, vmx.parseJsonBytes32(json, ".qx"), "qx");
        assertEq(qy, vmx.parseJsonBytes32(json, ".qy"), "qy");
        bytes32 vectorSalt = vmx.parseJsonBytes32(json, ".salt");
        bytes32 rpIdHash = vmx.parseJsonBytes32(json, ".rpIdHash");
        assertEq(rpIdHash, sha256(bytes(RP_ID)), "rpIdHash");

        SyncAccount.WebAuthnPolicyInit[] memory a = new SyncAccount.WebAuthnPolicyInit[](1);
        a[0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rpIdHash, vmx.parseJsonBytes32Array(json, ".originHashesA"));
        SyncAccount.WebAuthnPolicyInit[] memory b = new SyncAccount.WebAuthnPolicyInit[](1);
        b[0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rpIdHash, vmx.parseJsonBytes32Array(json, ".originHashesB"));
        SyncAccount.WebAuthnPolicyInit[] memory none = new SyncAccount.WebAuthnPolicyInit[](0);

        assertEq(factory.predictAccount(_passkeySigner(), 1, vectorSalt), vmx.parseJsonAddress(json, ".predictedNoPolicy"), "no policy");
        assertEq(
            factory.predictAccountWithWebAuthn(_passkeySigner(), 1, none, vectorSalt),
            vmx.parseJsonAddress(json, ".predictedEmptyPolicies"),
            "empty policy list"
        );
        assertEq(
            factory.predictAccountWithWebAuthn(_passkeySigner(), 1, a, vectorSalt), vmx.parseJsonAddress(json, ".predictedPolicyA"), "policy A"
        );
        assertEq(
            factory.predictAccountWithWebAuthn(_passkeySigner(), 1, b, vectorSalt), vmx.parseJsonAddress(json, ".predictedPolicyB"), "policy B"
        );
        assertEq(factory.createAccountWithWebAuthn(_passkeySigner(), 1, b, vectorSalt), vmx.parseJsonAddress(json, ".predictedPolicyB"), "deployed");
    }

    function test_initializeWithWebAuthn_rejectsBadPolicies() public {
        bytes32 k1Id = bytes32(uint256(uint160(owner)));
        bytes32 rp = sha256(bytes(RP_ID));
        bytes32[] memory o = _origins(ORIGIN);
        bytes32[] memory none = new bytes32[](0);
        bytes32[] memory five = new bytes32[](5);
        for (uint256 i = 0; i < 5; i++) five[i] = keccak256(abi.encode(i));
        bytes32[] memory zero = new bytes32[](1);
        bytes32[] memory empty = _origins("");
        bytes32[] memory dup = new bytes32[](2);
        (dup[0], dup[1]) = (o[0], o[0]);

        SyncAccount.WebAuthnPolicyInit[][] memory bad = new SyncAccount.WebAuthnPolicyInit[][](9);
        uint256[] memory badIndex = new uint256[](9);
        for (uint256 i = 0; i < 9; i++) bad[i] = new SyncAccount.WebAuthnPolicyInit[](1);
        bad[0][0] = SyncAccount.WebAuthnPolicyInit(k1Id, rp, o); // K1 signer
        bad[1][0] = SyncAccount.WebAuthnPolicyInit(keccak256("unknown"), rp, o); // not a signer
        bad[2][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, 0, o); // zero rpIdHash
        bad[3][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, none); // no origin
        bad[4][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, five); // more than 4
        bad[5][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, zero); // zero hash
        bad[6][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, empty); // keccak256("")
        bad[7][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, dup); // duplicate origin
        bad[8] = new SyncAccount.WebAuthnPolicyInit[](2); // same signer twice
        bad[8][0] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, o);
        bad[8][1] = SyncAccount.WebAuthnPolicyInit(passkeyId, rp, _origins(ORIGIN2));
        badIndex[8] = 1;
        for (uint256 i = 0; i < bad.length; i++) {
            vm.expectRevert(abi.encodeWithSelector(SyncAccount.InvalidWebAuthnPolicy.selector, badIndex[i]));
            factory.createAccountWithWebAuthn(_ownerAndPasskey(), 1, bad[i], bytes32(i + 100));
        }

        SyncAccount.WebAuthnPolicyInit[] memory four = _policies(RP_ID, new bytes32[](4));
        for (uint256 i = 0; i < 4; i++) four[0].originHashes[i] = keccak256(abi.encode("origin", i));
        factory.createAccountWithWebAuthn(_ownerAndPasskey(), 1, four, bytes32(uint256(200)));
    }

    function test_initializers_requireVersionZero_checkedBeforeReinitializer() public {
        SyncAccount acct = _passkeyAccountWithPolicy();
        SyncAccount.WebAuthnPolicyInit[] memory otherPolicy = _policies(RP_ID, _origins(ORIGIN2));
        vm.prank(address(factory));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(0), uint64(2)));
        acct.initialize(_passkeySigner(), 1);
        vm.prank(address(factory));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(0), uint64(2)));
        acct.initializeWithWebAuthn(_passkeySigner(), 1, otherPolicy);
        vm.expectRevert(SyncAccount.OnlyFactory.selector);
        acct.initialize(_passkeySigner(), 1);

        // A new account cannot use the v1 migration entry: the version check fires before reinitializer(2).
        SyncAccount k1 = SyncAccount(payable(factory.createAccount(_ownerAndPasskey(), 1, salt)));
        bytes memory migrate = abi.encodeCall(SyncAccount.migrateWebAuthnPolicies, (_policies(RP_ID, _origins(ORIGIN))));
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                SyncAccount.CallFailed.selector,
                uint256(0),
                abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(1), uint64(2))
            )
        );
        k1.execute(_selfCall(address(k1), migrate), _noChecks());
        SyncAccount.WebAuthnPolicyInit[] memory policy = _policies(RP_ID, _origins(ORIGIN));
        vm.expectRevert(SyncAccount.OnlySelf.selector);
        k1.migrateWebAuthnPolicies(policy);
    }

    // ------------------------------------------------------------------ scheme rule, entry-point parity

    function test_policyMeansWebAuthnOnly_noPolicyMeansRawP256Only() public {
        SyncAccount withPolicy = _passkeyAccountWithPolicy();
        bytes32 d1 = withPolicy.hashExecute(_approve(1), _noChecks(), 0, block.timestamp + 1 hours);
        assertTrue(!_execOk(withPolicy, _approve(1), _rawSig(d1)), "raw P256 refused when a policy exists");
        assertTrue(_execOk(withPolicy, _approve(1), _webAuthnSig(RP_ID, _l3(d1, ORIGIN))), "WebAuthn accepted");

        SyncAccount noPolicy = SyncAccount(payable(factory.createAccount(_passkeySigner(), 1, salt)));
        bytes32 d2 = noPolicy.hashExecute(_approve(2), _noChecks(), 0, block.timestamp + 1 hours);
        assertTrue(!_execOk(noPolicy, _approve(2), _webAuthnSig(RP_ID, _l3(d2, ORIGIN))), "WebAuthn refused without policy");
        assertTrue(_execOk(noPolicy, _approve(2), _rawSig(d2)), "raw P256 accepted");
    }

    function test_executeWithSignaturesAndTrc1271Agree() public {
        SyncAccount acct = _passkeyAccountWithPolicy();
        string[6] memory originsFor = [
            "https://evil.example.com", ORIGIN, ORIGIN, ORIGIN, ORIGIN2, ORIGIN
        ];
        string[6] memory rpIds = [RP_ID, "evil.com", RP_ID, RP_ID, RP_ID, RP_ID];
        // variant 2: cross-origin; variant 3: challenge of another digest; variant 5 (last): valid.
        bytes32 permitHash = keccak256("permit");
        for (uint256 v = 0; v < 6; v++) {
            bytes32 execDigest = acct.hashExecute(_approve(9), _noChecks(), acct.nonce(), block.timestamp + 1 hours);
            bytes32 msgDigest = acct.hashMessage(permitHash);
            string memory execData = _l3(v == 3 ? keccak256("x") : execDigest, originsFor[v]);
            string memory msgData = _l3(v == 3 ? keccak256("x") : msgDigest, originsFor[v]);
            if (v == 2) {
                execData = string.concat(
                    '{"type":"webauthn.get","challenge":"', Base64.encodeURL(abi.encodePacked(execDigest)), '","origin":"', ORIGIN, '","crossOrigin":true}'
                );
                msgData = string.concat(
                    '{"type":"webauthn.get","challenge":"', Base64.encodeURL(abi.encodePacked(msgDigest)), '","origin":"', ORIGIN, '","crossOrigin":true}'
                );
            }
            bool trc1271 = acct.isValidSignature(permitHash, abi.encode(_webAuthnSig(rpIds[v], msgData))) == bytes4(0x1626ba7e);
            bool executed = _execOk(acct, _approve(9), _webAuthnSig(rpIds[v], execData));
            assertTrue(trc1271 == executed, "same verdict on both entry points");
            assertTrue(executed == (v == 5), "only the valid variant passes");
        }
    }

    // ------------------------------------------------------------------ policy administration

    function test_policyAdmin_onlySelf_replaceAndClearEmitEvents() public {
        SyncAccount acct = SyncAccount(
            payable(factory.createAccountWithWebAuthn(_ownerAndPasskey(), 1, _policies(RP_ID, _origins(ORIGIN)), salt))
        );
        SyncAccount.WebAuthnPolicyInit[] memory replacement = _policies(RP_ID, _origins(ORIGIN2));
        vm.expectRevert(SyncAccount.OnlySelf.selector);
        acct.setWebAuthnPolicies(replacement);
        vm.expectRevert(SyncAccount.OnlySelf.selector);
        acct.clearWebAuthnPolicy(passkeyId);

        bytes32 rpIdHash = sha256(bytes(RP_ID));
        vmx.expectEmit(true, false, false, true, address(acct));
        emit SyncAccount.WebAuthnPolicySet(passkeyId, rpIdHash, _origins(ORIGIN2));
        vm.prank(owner);
        acct.execute(_selfCall(address(acct), abi.encodeCall(SyncAccount.setWebAuthnPolicies, (replacement))), _noChecks());

        bytes32 d = acct.hashExecute(_approve(3), _noChecks(), 0, block.timestamp + 1 hours);
        assertTrue(!_execOk(acct, _approve(3), _webAuthnSig(RP_ID, _l3(d, ORIGIN))), "old origin no longer accepted");
        assertTrue(_execOk(acct, _approve(3), _webAuthnSig(RP_ID, _l3(d, ORIGIN2))), "new origin accepted");

        vmx.expectEmit(true, false, false, true, address(acct));
        emit SyncAccount.WebAuthnPolicyCleared(passkeyId);
        vm.prank(owner);
        acct.execute(_selfCall(address(acct), abi.encodeCall(SyncAccount.clearWebAuthnPolicy, (passkeyId))), _noChecks());
        d = acct.hashExecute(_approve(4), _noChecks(), 1, block.timestamp + 1 hours);
        assertTrue(!_execOk(acct, _approve(4), _webAuthnSig(RP_ID, _l3(d, ORIGIN2))), "WebAuthn off after clear");
        assertTrue(_execOk(acct, _approve(4), _rawSig(d)), "raw P256 back on after clear");

        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                SyncAccount.CallFailed.selector, uint256(0), abi.encodeWithSelector(SyncAccount.NoWebAuthnPolicy.selector, passkeyId)
            )
        );
        acct.execute(_selfCall(address(acct), abi.encodeCall(SyncAccount.clearWebAuthnPolicy, (passkeyId))), _noChecks());
    }

    function test_removeSigner_deletesPolicy_reAddedKeyDoesNotInheritIt() public {
        SyncAccount acct = SyncAccount(
            payable(factory.createAccountWithWebAuthn(_ownerAndPasskey(), 1, _policies(RP_ID, _origins(ORIGIN)), salt))
        );
        vmx.expectEmit(true, false, false, true, address(acct));
        emit SyncAccount.WebAuthnPolicyCleared(passkeyId);
        vm.prank(owner);
        acct.execute(_selfCall(address(acct), abi.encodeCall(SyncAccount.removeSigner, (passkeyId))), _noChecks());
        (bytes32 rp, bytes32[] memory origins) = acct.webAuthnPolicy(passkeyId);
        assertTrue(rp == 0 && origins.length == 0, "policy deleted with the signer");

        vm.prank(owner);
        acct.execute(_selfCall(address(acct), abi.encodeCall(SyncAccount.addSigner, (_passkeySigner()[0]))), _noChecks());
        (rp, origins) = acct.webAuthnPolicy(passkeyId);
        assertTrue(rp == 0 && origins.length == 0, "re-added key has no policy");
        bytes32 d = acct.hashExecute(_approve(6), _noChecks(), 0, block.timestamp + 1 hours);
        assertTrue(!_execOk(acct, _approve(6), _webAuthnSig(RP_ID, _l3(d, ORIGIN))), "WebAuthn refused");
        assertTrue(_execOk(acct, _approve(6), _rawSig(d)), "raw P256 accepted");
    }

    // ------------------------------------------------------------------ v1 → v1.1 migration

    function _v1PasskeyAccount(EvmCreate2SyncAccountFactoryV1 v1Factory) internal returns (SyncAccountV1 acct) {
        SyncAccountV1.SignerInit[] memory s = new SyncAccountV1.SignerInit[](1);
        s[0] = SyncAccountV1.SignerInit(SyncAccountV1.SignerKind.P256, address(0), qx, qy, 1);
        acct = SyncAccountV1(payable(v1Factory.createAccount(s, 1, salt)));
    }

    /// @dev Executes `data` as a self-call of a v1 account, authorized by a v1 WebAuthn assertion.
    function _v1SelfCall(SyncAccountV1 acct, bytes memory data) internal returns (bool ok, bytes memory reason) {
        SyncAccountV1.Call[] memory calls = new SyncAccountV1.Call[](1);
        calls[0] = SyncAccountV1.Call(address(acct), 0, data);
        SyncAccountV1.Check[] memory checks = new SyncAccountV1.Check[](0);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = acct.hashExecute(calls, checks, acct.nonce(), deadline);
        SyncAccountV1.Signature[] memory sigs = new SyncAccountV1.Signature[](1);
        sigs[0] = SyncAccountV1.Signature(4, passkeyId, abi.encode(_auth(_authData(RP_ID, UP_UV), _l3(digest, ORIGIN))));
        uint256 n = acct.nonce();
        try acct.executeWithSignatures(calls, checks, n, deadline, sigs) {
            ok = true;
        } catch (bytes memory r) {
            reason = r;
        }
    }

    function test_migration_v1PasskeyOnly_upgradeAndPolicyInOneTransaction() public {
        EvmCreate2SyncAccountFactoryV1 v1Factory = new EvmCreate2SyncAccountFactoryV1();
        SyncAccountV1 v1 = _v1PasskeyAccount(v1Factory);
        assertEq(uint256(vm.load(address(v1), INITIALIZABLE_SLOT)), 1, "v1 accounts sit at version 1");
        SyncAccount upgradeImpl = new SyncAccount(address(v1Factory));

        bytes memory migrate = abi.encodeCall(SyncAccount.migrateWebAuthnPolicies, (_policies(RP_ID, _origins(ORIGIN))));
        (bool ok,) = _v1SelfCall(v1, abi.encodeWithSignature("upgradeToAndCall(address,bytes)", address(upgradeImpl), migrate));
        assertTrue(ok, "authorized by v1 rules, upgraded and migrated");

        SyncAccount acct = SyncAccount(payable(address(v1)));
        assertEq(acct.version(), "SyncAccount v1.1-TRON (weighted K1/P256, TIP-7951, WebAuthn origin policy)", "new code");
        assertEq(uint256(acct.initializedVersion()), 2, "version 2");
        assertEq(acct.factory(), address(v1Factory), "keeps the v1 factory identity");
        assertEq(uint256(acct.threshold()), 1, "threshold kept");
        assertEq(uint256(acct.signerWeight(passkeyId)), 1, "signer kept");
        assertEq(acct.nonce(), 1, "nonce advanced once");
        (, bytes32[] memory origins) = acct.webAuthnPolicy(passkeyId);
        assertTrue(origins.length == 1 && origins[0] == keccak256(bytes(ORIGIN)), "policy written");

        bytes32 d = acct.hashExecute(_approve(8), _noChecks(), 1, block.timestamp + 1 hours);
        assertTrue(!_execOk(acct, _approve(8), _webAuthnSig(RP_ID, _l3(d, ORIGIN2))), "origin now enforced");
        assertTrue(!_execOk(acct, _approve(8), _rawSig(d)), "raw P256 refused");
        assertTrue(_execOk(acct, _approve(8), _webAuthnSig(RP_ID, _l3(d, ORIGIN))), "WebAuthn with policy");

        d = acct.hashExecute(_selfCall(address(acct), migrate), _noChecks(), 2, block.timestamp + 1 hours);
        SyncAccount.Signature[] memory again = _webAuthnSig(RP_ID, _l3(d, ORIGIN));
        vm.expectRevert(
            abi.encodeWithSelector(
                SyncAccount.CallFailed.selector,
                uint256(0),
                abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(1), uint64(2))
            )
        );
        acct.executeWithSignatures(_selfCall(address(acct), migrate), _noChecks(), 2, block.timestamp + 1 hours, again);
    }

    function test_upgradedV1Account_cannotBeReinitializedThroughTheFactory() public {
        EvmCreate2SyncAccountFactoryV1 v1Factory = new EvmCreate2SyncAccountFactoryV1();
        SyncAccountV1 v1 = _v1PasskeyAccount(v1Factory);
        SyncAccount upgradeImpl = new SyncAccount(address(v1Factory));
        (bool ok,) = _v1SelfCall(v1, abi.encodeWithSignature("upgradeToAndCall(address,bytes)", address(upgradeImpl), bytes("")));
        assertTrue(ok, "plain upgrade");
        SyncAccount acct = SyncAccount(payable(address(v1)));
        assertEq(uint256(acct.initializedVersion()), 1, "upgrade alone keeps version 1");

        // reinitializer(2) alone would accept version 1 here and let the factory replace the signers.
        SyncAccount.SignerInit[] memory takeover = new SyncAccount.SignerInit[](1);
        takeover[0] = SyncAccount.SignerInit(SyncAccount.SignerKind.K1, address(0xBAD), 0, 0, 1);
        vm.prank(address(v1Factory));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(0), uint64(1)));
        acct.initialize(takeover, 1);
        vm.prank(address(v1Factory));
        vm.expectRevert(abi.encodeWithSelector(SyncAccount.UnexpectedInitializedVersion.selector, uint64(0), uint64(1)));
        acct.initializeWithWebAuthn(takeover, 1, new SyncAccount.WebAuthnPolicyInit[](0));
        assertEq(uint256(acct.signerWeight(passkeyId)), 1, "signers untouched");
    }

    function test_migration_invalidPolicyRollsBackTheUpgrade() public {
        EvmCreate2SyncAccountFactoryV1 v1Factory = new EvmCreate2SyncAccountFactoryV1();
        SyncAccountV1 v1 = _v1PasskeyAccount(v1Factory);
        SyncAccount upgradeImpl = new SyncAccount(address(v1Factory));
        bytes memory migrate = abi.encodeCall(SyncAccount.migrateWebAuthnPolicies, (_policies(RP_ID, new bytes32[](0))));
        (bool ok, bytes memory reason) =
            _v1SelfCall(v1, abi.encodeWithSignature("upgradeToAndCall(address,bytes)", address(upgradeImpl), migrate));
        assertTrue(!ok, "migration failed");
        assertEq(
            keccak256(reason),
            keccak256(
                abi.encodeWithSelector(
                    SyncAccountV1.CallFailed.selector, uint256(0), abi.encodeWithSelector(SyncAccount.InvalidWebAuthnPolicy.selector, uint256(0))
                )
            ),
            "reverted with the policy error"
        );
        assertEq(v1.version(), "SyncAccount v1.0-TRON (weighted K1/P256, TIP-7951)", "still v1 code");
        assertEq(uint256(vm.load(address(v1), INITIALIZABLE_SLOT)), 1, "still version 1");
        assertEq(v1.nonce(), 0, "nonce unchanged");
        (ok,) = _v1SelfCall(v1, abi.encodeCall(SyncAccountV1.setThreshold, (uint64(1))));
        assertTrue(ok, "account still usable under v1 rules");
    }

    function test_migration_upgradeImplementationMustKeepTheOldFactory() public {
        EvmCreate2SyncAccountFactoryV1 v1Factory = new EvmCreate2SyncAccountFactoryV1();
        SyncAccountV1.SignerInit[] memory s = new SyncAccountV1.SignerInit[](1);
        s[0] = SyncAccountV1.SignerInit(SyncAccountV1.SignerKind.K1, owner, 0, 0, 1);
        SyncAccountV1.Call[] memory approve = new SyncAccountV1.Call[](1);
        approve[0] = SyncAccountV1.Call(address(token), 0, abi.encodeWithSignature("approve(address,uint256)", address(0xBEEF), 1));
        SyncAccountV1.Check[] memory none = new SyncAccountV1.Check[](0);
        bytes memory migrateNone = abi.encodeCall(SyncAccount.migrateWebAuthnPolicies, (new SyncAccount.WebAuthnPolicyInit[](0)));

        address[2] memory upgradeImpls = [address(new SyncAccount(address(v1Factory))), address(new SyncAccount(address(factory)))];
        for (uint256 i = 0; i < 2; i++) {
            bytes32 accountSalt = bytes32(i + 50);
            SyncAccountV1 v1 = SyncAccountV1(payable(v1Factory.createAccount(s, 1, accountSalt)));
            SyncAccountV1.Call[] memory up = new SyncAccountV1.Call[](1);
            up[0] = SyncAccountV1.Call(address(v1), 0, abi.encodeWithSignature("upgradeToAndCall(address,bytes)", upgradeImpls[i], migrateNone));
            vm.prank(owner);
            v1.execute(up, none);
            vm.prank(owner);
            if (i == 0) {
                v1Factory.createAndExecute(s, 1, accountSalt, approve, none);
                assertEq(token.allowance(address(v1), address(0xBEEF)), 1, "v1 factory still drives the upgraded account");
            } else {
                vm.expectRevert(SyncAccount.OnlyFactory.selector);
                v1Factory.createAndExecute(s, 1, accountSalt, approve, none);
            }
        }
    }
}
