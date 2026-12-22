// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {FalseApproveToken} from "../mocks/FalseApproveToken.sol";
import {E2EPermitToken} from "../mocks/E2EPermitToken.sol";

interface IApproveToken {
    function approve(address spender, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
}

/**
 * @notice D6 option A admission evidence for the Level 3 EOA path (LEVEL3_EOA7702_AMBIRE_DESIGN.md §14):
 *         a token is admitted only if, on its exact runtime code, every `approve` either writes the
 *         requested allowance and returns true (or nothing), or reverts. Runs against the Sepolia
 *         runtime etched at its real address. FalseApproveToken is the rejected counter-example.
 */
contract Eoa7702TokenAdmissionTest is Test {
    address constant SNUSD = 0x801a52e09193e533770075fe4e1F15065EA39016;
    bytes32 constant SNUSD_CODE_HASH = 0xb5225c7af597f73bef61cc2603fdf50c229f8d285f6f61a4ae0b78123790cb8e;
    address constant SNUSD_MINTER = 0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7;
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    address owner = address(0x0A11CE);

    function setUp() public {
        vm.etch(SNUSD, vm.parseBytes(vm.readFile("test/fixtures/snUsd.sepolia.runtime.hex")));
        assertEq(SNUSD.codehash, SNUSD_CODE_HASH, "fixture is the registered snUSD runtime");
    }

    /// One `approve` from `owner`: true when it either reverted, or wrote `amount` and returned true / nothing.
    function _approveIsSafe(address token, address spender, uint256 amount) internal returns (bool) {
        vm.prank(owner);
        (bool ok, bytes memory ret) = token.call(abi.encodeCall(IApproveToken.approve, (spender, amount)));
        if (!ok) return true;
        bool returnedTrue = ret.length == 0 || (ret.length == 32 && abi.decode(ret, (bool)));
        return returnedTrue && IApproveToken(token).allowance(owner, spender) == amount;
    }

    /// The sequences the activation batch performs: from zero, over a non-zero value, and reset-then-set.
    function _admissionHolds(address token) internal returns (bool) {
        return _approveIsSafe(token, PERMIT2, 5_000_000) // zero -> X
            && _approveIsSafe(token, PERMIT2, 9_000_000) // X -> larger
            && _approveIsSafe(token, PERMIT2, 1_000_000) // -> smaller
            && _approveIsSafe(token, PERMIT2, 0) // reset
            && _approveIsSafe(token, PERMIT2, 5_000_000) // reset -> X
            && _approveIsSafe(token, PERMIT2, type(uint256).max);
    }

    /// Runtime code without the trailing CBOR metadata (whose length is the last two bytes).
    function _withoutMetadata(bytes memory code) internal pure returns (bytes memory stripped) {
        uint256 metadata = (uint256(uint8(code[code.length - 2])) << 8) | uint256(uint8(code[code.length - 1]));
        uint256 length = code.length - metadata - 2;
        stripped = new bytes(length);
        for (uint256 i = 0; i < length; i++) stripped[i] = code[i];
    }

    /// The runtime embeds only the immutable MINTER (its address is not part of the code). The executable
    /// part must equal a local build of the reviewed source; only the metadata hash (comments, paths) may differ.
    function test_snUsdExecutableCodeIsTheReviewedSource() public {
        E2EPermitToken rebuilt = new E2EPermitToken(SNUSD_MINTER);
        assertEq(
            keccak256(_withoutMetadata(address(rebuilt).code)),
            keccak256(_withoutMetadata(SNUSD.code)),
            "Sepolia snUSD executes E2EPermitToken(MINTER) from this repo"
        );
    }

    function test_snUsdWritesTheRequestedAllowanceInEverySequence() public {
        assertTrue(_admissionHolds(SNUSD));
        assertEq(IApproveToken(SNUSD).allowance(owner, PERMIT2), type(uint256).max);
    }

    function test_snUsdApproveReturnsTrueAndOverwrites() public {
        vm.startPrank(owner);
        assertTrue(IApproveToken(SNUSD).approve(PERMIT2, 7));
        assertEq(IApproveToken(SNUSD).allowance(owner, PERMIT2), 7);
        assertTrue(IApproveToken(SNUSD).approve(PERMIT2, 3));
        assertEq(IApproveToken(SNUSD).allowance(owner, PERMIT2), 3, "a non-zero allowance is overwritten, not added");
        vm.stopPrank();
    }

    function test_snUsdApproveFailureReverts() public {
        vm.deal(owner, 1 ether);
        vm.prank(owner);
        (bool ok,) = SNUSD.call{value: 1}(abi.encodeCall(IApproveToken.approve, (PERMIT2, 5)));
        assertFalse(ok, "a failing approve (non-payable call with value) reverts");
        assertEq(IApproveToken(SNUSD).allowance(owner, PERMIT2), 0, "nothing was written");
    }

    function testFuzz_snUsdApproveNeverReturnsFalse(address spender, uint256 prior, uint256 amount) public {
        vm.prank(owner);
        IApproveToken(SNUSD).approve(spender, prior);
        assertTrue(_approveIsSafe(SNUSD, spender, amount));
    }

    /// Counter-example kept from T3b: the same admission check rejects a token whose approve returns false.
    function test_falseApproveTokenFailsAdmission() public {
        FalseApproveToken token = new FalseApproveToken();
        assertFalse(_admissionHolds(address(token)));
    }
}
