// Test-only copy of the v1 source frozen in build-tvm-frozen/tv_0.8.26-cancun-ir (the Nile SyncAccount v1 build).
// Only contract/library names and import paths are changed so it compiles next to the current contracts.
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {P256} from "@openzeppelin/tron-contracts/utils/cryptography/P256.sol";
import {WebAuthn} from "@openzeppelin/tron-contracts/utils/cryptography/WebAuthn.sol";
import {Base64} from "@openzeppelin/tron-contracts/utils/Base64.sol";
import {Bytes} from "@openzeppelin/tron-contracts/utils/Bytes.sol";
import {Strings} from "@openzeppelin/tron-contracts/utils/Strings.sol";
import {Math} from "@openzeppelin/tron-contracts/utils/math/Math.sol";

/**
 * @title P256Native (TRON)
 * @notice secp256r1 / WebAuthn verification that uses the TIP-7951 `P256VERIFY` precompile (0x100) when present
 *         and falls back to OpenZeppelin TRON's `P256.verifySolidity` otherwise.
 * @dev `verify` / `_tryVerifyNative` / `_rip7212` are ported verbatim from OpenZeppelin Contracts v5.7.0
 *      `utils/cryptography/P256.sol` (EVM). OpenZeppelin TRON 5.6.0's `P256.verify` only runs the Solidity path
 *      because TIP-7951 was not yet active when it was released; TIP-7951 is now active on Nile and mainnet
 *      (proposal 96 `ALLOW_TVM_OSAKA`, GreatVoyage-v4.8.2), so the upstream EVM behaviour applies unchanged.
 *      `verifyWebAuthn` performs the same checks as OpenZeppelin TRON's `WebAuthn.verify` (steps 11, 12, 16, 17,
 *      BE/BS consistency, 19, 20) with {verify} as the curve check.
 */
library P256NativeV1 {
    uint256 private constant HALF_N = 0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8;

    function verify(bytes32 h, bytes32 r, bytes32 s, bytes32 qx, bytes32 qy) internal view returns (bool) {
        (bool valid, bool supported) = _tryVerifyNative(h, r, s, qx, qy);
        return supported ? valid : P256.verifySolidity(h, r, s, qx, qy);
    }

    function verifyWebAuthn(
        bytes memory challenge,
        WebAuthn.WebAuthnAuth memory auth,
        bytes32 qx,
        bytes32 qy,
        bool requireUV
    ) internal view returns (bool) {
        return
            auth.authenticatorData.length > 36 &&
            _validateExpectedTypeHash(auth.clientDataJSON, auth.typeIndex) &&
            _validateChallenge(auth.clientDataJSON, auth.challengeIndex, challenge) &&
            (auth.authenticatorData[32] & WebAuthn.AUTH_DATA_FLAGS_UP) == WebAuthn.AUTH_DATA_FLAGS_UP &&
            (!requireUV || (auth.authenticatorData[32] & WebAuthn.AUTH_DATA_FLAGS_UV) == WebAuthn.AUTH_DATA_FLAGS_UV) &&
            ((auth.authenticatorData[32] & WebAuthn.AUTH_DATA_FLAGS_BE) == WebAuthn.AUTH_DATA_FLAGS_BE ||
                (auth.authenticatorData[32] & WebAuthn.AUTH_DATA_FLAGS_BS) == 0) &&
            verify(
                sha256(abi.encodePacked(auth.authenticatorData, sha256(bytes(auth.clientDataJSON)))),
                auth.r,
                auth.s,
                qx,
                qy
            );
    }

    function _tryVerifyNative(
        bytes32 h,
        bytes32 r,
        bytes32 s,
        bytes32 qx,
        bytes32 qy
    ) private view returns (bool valid, bool supported) {
        if (!_isProperSignature(r, s) || !P256.isValidPublicKey(qx, qy)) {
            return (false, true);
        } else if (_rip7212(h, r, s, qx, qy)) {
            return (true, true);
        } else if (
            // Wycheproof ecdsa_secp256r1_sha256_p1363 vector with small r/s: valid iff the precompile is present.
            _rip7212(
                0xbb5a52f42f9c9261ed4361f59422a1e30036e7c32b270c8807a419feca605023,
                0x0000000000000000000000000000000000000000000000000000000000000005,
                0x0000000000000000000000000000000000000000000000000000000000000001,
                0xa71af64de5126a4a4e02b7922d66ce9415ce88a4c9d25514d91082c8725ac957,
                0x5d47723c8fbe580bb369fec9c2665d8e30a435b9932645482e7c9f11e872296b
            )
        ) {
            return (false, true);
        } else {
            return (false, false);
        }
    }

    function _rip7212(bytes32 h, bytes32 r, bytes32 s, bytes32 qx, bytes32 qy) private view returns (bool isValid) {
        assembly ("memory-safe") {
            let ptr := mload(0x40)
            mstore(ptr, h)
            mstore(add(ptr, 0x20), r)
            mstore(add(ptr, 0x40), s)
            mstore(add(ptr, 0x60), qx)
            mstore(add(ptr, 0x80), qy)
            mstore(0x00, 0)
            if iszero(staticcall(gas(), 0x100, ptr, 0xa0, 0x00, 0x20)) {
                invalid()
            }
            isValid := mload(0x00)
        }
    }

    function _isProperSignature(bytes32 r, bytes32 s) private pure returns (bool) {
        return uint256(r) > 0 && uint256(r) < P256.N && uint256(s) > 0 && uint256(s) <= HALF_N;
    }

    function _validateExpectedTypeHash(string memory clientDataJSON, uint256 typeIndex)
        private
        pure
        returns (bool success)
    {
        assembly ("memory-safe") {
            success := and(
                gt(mload(clientDataJSON), add(typeIndex, 20)),
                eq(
                    and(mload(add(add(clientDataJSON, 0x20), typeIndex)), shl(88, not(0))),
                    '"type":"webauthn.get"'
                )
            )
        }
    }

    function _validateChallenge(string memory clientDataJSON, uint256 challengeIndex, bytes memory challenge)
        private
        pure
        returns (bool)
    {
        string memory expectedChallenge = string.concat('"challenge":"', Base64.encodeURL(challenge), '"');
        string memory actualChallenge = string(
            Bytes.slice(
                bytes(clientDataJSON),
                challengeIndex,
                Math.saturatingAdd(challengeIndex, bytes(expectedChallenge).length)
            )
        );
        return Strings.equal(actualChallenge, expectedChallenge);
    }
}
