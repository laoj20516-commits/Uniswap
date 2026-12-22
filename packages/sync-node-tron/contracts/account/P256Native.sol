// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {P256} from "@openzeppelin/tron-contracts/utils/cryptography/P256.sol";
import {WebAuthn} from "@openzeppelin/tron-contracts/utils/cryptography/WebAuthn.sol";
import {Base64} from "@openzeppelin/tron-contracts/utils/Base64.sol";

/**
 * @title P256Native (TRON)
 * @notice secp256r1 / WebAuthn verification that uses the TIP-7951 `P256VERIFY` precompile (0x100) and falls back
 *         to OpenZeppelin TRON's `P256.verifySolidity` whenever the precompile does not explicitly accept.
 * @dev {verify} accepts only proper signatures (0 < r < N, 0 < s <= N/2) on valid public keys. The precompile counts
 *      as accepting only for a successful call returning exactly 32 bytes equal to 1; a revert, a missing
 *      precompile, an empty / short / long / other-valued return or running out of {NATIVE_GAS_LIMIT} all go to
 *      the Solidity path, so no precompile behaviour can make a signature pass that the Solidity path rejects
 *      except an explicit 1. That path costs far more energy: with too little energy left a valid signature can
 *      still fail to verify.
 *
 *      {verifyWebAuthn} follows the WebAuthn L3 limited verification algorithm (§5.8.1.2) for clientDataJSON
 *      instead of parsing JSON. The authorization is taken only from this fixed prefix:
 *
 *          {"type":"webauthn.get","challenge":"<base64url(challenge), 43 chars>","origin":"<origin>"
 *
 *      followed by either the L3 continuation `,"crossOrigin":false` and then `,` (ignored suffix) or `}` as the
 *      last byte, or — a compatibility branch for clients that omit crossOrigin, not part of the L3 algorithm —
 *      `}` immediately after the origin as the last byte. Fields after the prefix take no part in authorization;
 *      duplicates of type / challenge / origin there are ignored, not rejected. The origin is accepted only as
 *      unescaped printable ASCII without `"` or `\` (1..{MAX_ORIGIN_LENGTH} bytes) and is compared by keccak256
 *      against the caller's allow-list. The signed message is
 *      sha256(authenticatorData ‖ sha256(clientDataJSON)) over the raw bytes as submitted.
 *      `challengeIndex` / `typeIndex` of `WebAuthnAuth` are ignored.
 */
library P256Native {
    uint256 private constant HALF_N = 0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8;

    /// @dev Energy forwarded to P256VERIFY. TIP-7951 prices a call at 6900; this is a tuning value, not a guarantee
    ///      for later forks — a precompile that needs more simply routes to the Solidity path.
    uint256 internal constant NATIVE_GAS_LIMIT = 15_000;

    uint256 internal constant MAX_ORIGIN_LENGTH = 256;
    uint256 internal constant MAX_CLIENT_DATA_JSON_LENGTH = 2048;
    uint256 internal constant MIN_AUTHENTICATOR_DATA_LENGTH = 37;

    bytes private constant CROSS_ORIGIN_FALSE = ',"crossOrigin":false';

    function verify(bytes32 h, bytes32 r, bytes32 s, bytes32 qx, bytes32 qy) internal view returns (bool) {
        if (!_isProperSignature(r, s) || !P256.isValidPublicKey(qx, qy)) {
            return false;
        }
        return _p256Verify(h, r, s, qx, qy) || P256.verifySolidity(h, r, s, qx, qy);
    }

    /**
     * @param challenge  the 32-byte digest the assertion must be bound to
     * @param rpIdHash   expected sha256(rpId); must equal authenticatorData[0:32]
     * @param originHashes keccak256 of every allowed origin
     */
    function verifyWebAuthn(
        bytes32 challenge,
        WebAuthn.WebAuthnAuth memory auth,
        bytes32 qx,
        bytes32 qy,
        bytes32 rpIdHash,
        bytes32[] memory originHashes
    ) internal view returns (bool) {
        bytes memory authData = auth.authenticatorData;
        if (authData.length < MIN_AUTHENTICATOR_DATA_LENGTH || bytes32(authData) != rpIdHash) return false;
        bytes1 flags = authData[32];
        if ((flags & WebAuthn.AUTH_DATA_FLAGS_UP) == 0 || (flags & WebAuthn.AUTH_DATA_FLAGS_UV) == 0) return false;
        if ((flags & WebAuthn.AUTH_DATA_FLAGS_BS) != 0 && (flags & WebAuthn.AUTH_DATA_FLAGS_BE) == 0) return false;
        if (!checkClientData(challenge, bytes(auth.clientDataJSON), originHashes)) return false;
        return verify(sha256(abi.encodePacked(authData, sha256(bytes(auth.clientDataJSON)))), auth.r, auth.s, qx, qy);
    }

    /// @notice clientDataJSON rule of {verifyWebAuthn} on its own (no signature); shared with the off-chain checks.
    function checkClientData(bytes32 challenge, bytes memory clientData, bytes32[] memory originHashes)
        internal
        pure
        returns (bool)
    {
        if (clientData.length > MAX_CLIENT_DATA_JSON_LENGTH) return false;
        bytes memory head = abi.encodePacked(
            '{"type":"webauthn.get","challenge":"', Base64.encodeURL(abi.encodePacked(challenge)), '","origin":"'
        );
        if (!_hasAt(clientData, 0, head)) return false;

        uint256 start = head.length;
        uint256 limit = clientData.length;
        if (limit - start > MAX_ORIGIN_LENGTH + 1) limit = start + MAX_ORIGIN_LENGTH + 1;
        uint256 end = start;
        while (end < limit && clientData[end] != '"') {
            bytes1 b = clientData[end];
            if (b < 0x20 || b > 0x7e || b == "\\") return false;
            end++;
        }
        if (end == start || end == limit) return false;
        if (!_contains(originHashes, _keccakRange(clientData, start, end - start))) return false;

        uint256 next = end + 1;
        if (next == clientData.length - 1 && clientData[next] == "}") return true;
        if (!_hasAt(clientData, next, CROSS_ORIGIN_FALSE)) return false;
        next += CROSS_ORIGIN_FALSE.length;
        if (next >= clientData.length) return false;
        return clientData[next] == "," || (clientData[next] == "}" && next == clientData.length - 1);
    }

    function _p256Verify(bytes32 h, bytes32 r, bytes32 s, bytes32 qx, bytes32 qy) private view returns (bool isValid) {
        assembly ("memory-safe") {
            let ptr := mload(0x40)
            mstore(ptr, h)
            mstore(add(ptr, 0x20), r)
            mstore(add(ptr, 0x40), s)
            mstore(add(ptr, 0x60), qx)
            mstore(add(ptr, 0x80), qy)
            mstore(0x00, 0)
            let ok := staticcall(NATIVE_GAS_LIMIT, 0x100, ptr, 0xa0, 0x00, 0x20)
            isValid := and(and(ok, eq(returndatasize(), 0x20)), eq(mload(0x00), 1))
        }
    }

    function _isProperSignature(bytes32 r, bytes32 s) private pure returns (bool) {
        return uint256(r) > 0 && uint256(r) < P256.N && uint256(s) > 0 && uint256(s) <= HALF_N;
    }

    function _hasAt(bytes memory data, uint256 index, bytes memory expected) private pure returns (bool) {
        if (index > data.length || expected.length > data.length - index) return false;
        for (uint256 i = 0; i < expected.length; i++) {
            if (data[index + i] != expected[i]) return false;
        }
        return true;
    }

    /// @dev Caller guarantees `start + length <= data.length`.
    function _keccakRange(bytes memory data, uint256 start, uint256 length) private pure returns (bytes32 result) {
        assembly ("memory-safe") {
            result := keccak256(add(add(data, 0x20), start), length)
        }
    }

    function _contains(bytes32[] memory set, bytes32 value) private pure returns (bool) {
        for (uint256 i = 0; i < set.length; i++) {
            if (set[i] == value) return true;
        }
        return false;
    }
}
