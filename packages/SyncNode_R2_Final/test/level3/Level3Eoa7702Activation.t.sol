// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {SponsoredPlanPaymaster} from "../../contracts/paymaster/SponsoredPlanPaymaster.sol";
import {Level3PolicySpender} from "../../contracts/level3/Level3PolicySpender.sol";
import {Level3PolicyTypes} from "../../contracts/level3/Level3PolicyTypes.sol";
import {IAllowanceTransfer} from "../../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "../mocks/MockERC20.sol";
import {FalseApproveToken} from "../mocks/FalseApproveToken.sol";

interface IAmbireExecuteBySender {
    struct Transaction {
        address to;
        uint256 value;
        bytes data;
    }

    function executeBySender(Transaction[] calldata calls) external payable;
}

interface IPermit2Approve {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

interface IERC20Approve {
    function approve(address spender, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
}

/**
 * @notice T0 for the Level 3 EOA path (design LEVEL3_EOA7702_AMBIRE_DESIGN.md §9): the token holder's
 *         own EOA, delegated with EIP-7702 to the real AmbireAccount7702 runtime, runs the activation
 *         batch through the real EntryPoint v0.7 runtime (both etched from Sepolia at their addresses,
 *         test/fixtures/*.sepolia.runtime.hex) and the project paymaster. Delegation state and business
 *         allowances are asserted separately: a reverted batch never undoes the 7702 delegation.
 *         Local only; not wallet or bundler evidence.
 */
contract Level3Eoa7702ActivationTest is Test {
    address constant ENTRY_POINT = 0x0000000071727De22E5E9d8BAf0edAc6f37da032;
    address constant AMBIRE_7702 = 0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d;
    bytes32 constant AMBIRE_7702_CODE_HASH = 0x386e55cb86f9a31fdb7926ceab54847aa4542b7a0517216144a956982a21ade3;
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    // Anvil accounts #3 / #2 — public test keys, never funded on a real network.
    uint256 constant OWNER_KEY = 0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6;
    uint256 constant SIGNER_KEY = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;

    uint256 constant BUDGET = 5_000_000;
    uint48 constant TTL = 30 days;

    IEntryPoint entryPoint = IEntryPoint(ENTRY_POINT);
    SponsoredPlanPaymaster paymaster;
    MockERC20 token;
    address owner;
    address payable bundler = payable(address(0xB0B));
    address treasury = address(0x7ea5);
    address operator = address(0x0B07);
    address guardian = address(0x6A2D);

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.warp(1_800_000_000);
        vm.etch(ENTRY_POINT, vm.parseBytes(vm.readFile("test/fixtures/entryPointV07.sepolia.runtime.hex")));
        vm.etch(AMBIRE_7702, vm.parseBytes(vm.readFile("test/fixtures/ambireAccount7702.sepolia.runtime.hex")));
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));
        assertEq(AMBIRE_7702.codehash, AMBIRE_7702_CODE_HASH, "fixture is the pinned AmbireAccount7702");

        paymaster = new SponsoredPlanPaymaster(entryPoint, vm.addr(SIGNER_KEY), address(this));
        paymaster.deposit{value: 10 ether}();
        token = new MockERC20();
        owner = vm.addr(OWNER_KEY);
        assertEq(owner.code.length, 0, "the owner starts as a plain EOA");
        assertEq(owner.balance, 0, "the owner holds no ETH");
    }

    // ---------------------------------------------------------------- helpers

    function _spender(address tokenAddress, uint256 version) internal returns (Level3PolicySpender) {
        return new Level3PolicySpender(
            Level3PolicyTypes.Policy({
                owner: owner,
                token: tokenAddress,
                permit2: PERMIT2,
                treasury: treasury,
                operator: operator,
                guardian: guardian,
                maxPerOperation: BUDGET / 5,
                maxPerDay: BUDGET / 2,
                lifetimeBudget: BUDGET,
                expiration: uint48(block.timestamp + TTL),
                mode: Level3PolicyTypes.AuthorizationMode.STANDING,
                permittedOperations: bytes32(0),
                version: version
            })
        );
    }

    function _calls(address tokenAddress, Level3PolicySpender target, bytes32 policyHash, bool resetFirst)
        internal
        view
        returns (IAmbireExecuteBySender.Transaction[] memory calls)
    {
        uint48 expiration = uint48(block.timestamp + TTL);
        uint256 offset = resetFirst ? 1 : 0;
        calls = new IAmbireExecuteBySender.Transaction[](3 + offset);
        if (resetFirst) {
            calls[0] = IAmbireExecuteBySender.Transaction(tokenAddress, 0, abi.encodeCall(IERC20Approve.approve, (PERMIT2, 0)));
        }
        calls[offset] = IAmbireExecuteBySender.Transaction(tokenAddress, 0, abi.encodeCall(IERC20Approve.approve, (PERMIT2, BUDGET)));
        calls[offset + 1] = IAmbireExecuteBySender.Transaction(
            PERMIT2, 0, abi.encodeCall(IPermit2Approve.approve, (tokenAddress, address(target), uint160(BUDGET), expiration))
        );
        calls[offset + 2] =
            IAmbireExecuteBySender.Transaction(address(target), 0, abi.encodeCall(target.activateByOwner, (policyHash)));
    }

    function _op(IAmbireExecuteBySender.Transaction[] memory calls) internal view returns (PackedUserOperation memory op) {
        op.sender = owner;
        op.nonce = entryPoint.getNonce(owner, 0);
        op.callData = abi.encodeCall(IAmbireExecuteBySender.executeBySender, (calls));
        op.accountGasLimits = bytes32((uint256(300_000) << 128) | uint256(600_000));
        op.preVerificationGas = 60_000;
        op.gasFees = bytes32((uint256(1 gwei) << 128) | uint256(2 gwei));
        op.paymasterAndData = _sponsorData(op, uint48(block.timestamp + 10 minutes));
        // The deployed AmbireAccount7702 validates the wallet's EIP-712 `Ambire4337AccountOp` digest
        // (ambire-common get7702UserOpTypedData) in Unprotected mode (trailing 0x00); the 7702 account
        // grants `address(this)`, i.e. the EOA key, full privilege.
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_KEY, _ambireDigest(op, calls));
        op.signature = abi.encodePacked(r, s, v, uint8(0));
    }

    bytes32 constant AMBIRE_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract,bytes32 salt)");
    bytes32 constant TRANSACTION_TYPEHASH = keccak256("Transaction(address to,uint256 value,bytes data)");
    bytes32 constant ACCOUNT_OP_TYPEHASH = keccak256(
        "Ambire4337AccountOp(address account,uint256 chainId,uint256 nonce,bytes initCode,bytes32 accountGasLimits,uint256 preVerificationGas,bytes32 gasFees,bytes paymasterAndData,bytes callData,Transaction[] calls,bytes32 hash)Transaction(address to,uint256 value,bytes data)"
    );

    function _callsHash(IAmbireExecuteBySender.Transaction[] memory calls) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            hashes[i] = keccak256(abi.encode(TRANSACTION_TYPEHASH, calls[i].to, calls[i].value, keccak256(calls[i].data)));
        }
        return keccak256(abi.encodePacked(hashes));
    }

    function _ambireDigest(PackedUserOperation memory op, IAmbireExecuteBySender.Transaction[] memory calls)
        internal
        view
        returns (bytes32)
    {
        bytes32 domain = keccak256(
            abi.encode(AMBIRE_DOMAIN_TYPEHASH, keccak256("Ambire"), keccak256("1"), block.chainid, op.sender, bytes32(0))
        );
        bytes32 structHash = keccak256(
            bytes.concat(
                abi.encode(
                    ACCOUNT_OP_TYPEHASH,
                    op.sender,
                    block.chainid,
                    op.nonce,
                    keccak256(op.initCode),
                    op.accountGasLimits,
                    op.preVerificationGas,
                    op.gasFees
                ),
                abi.encode(keccak256(op.paymasterAndData), keccak256(op.callData), _callsHash(calls), entryPoint.getUserOpHash(op))
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    /// SponsoredPlanPaymaster data signed by the project signer key (same digest as the contract's `getHash`).
    function _sponsorData(PackedUserOperation memory op, uint48 validUntil) internal view returns (bytes memory) {
        bytes32 sponsorHash = keccak256(
            abi.encode(
                op.sender,
                op.nonce,
                keccak256(op.initCode),
                keccak256(op.callData),
                op.accountGasLimits,
                uint256((uint256(60_000) << 128) | 0),
                op.preVerificationGas,
                op.gasFees,
                block.chainid,
                address(paymaster),
                validUntil,
                uint48(0)
            )
        );
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(SIGNER_KEY, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", sponsorHash)));
        return abi.encodePacked(
            address(paymaster), uint128(60_000), uint128(0), abi.encode(validUntil, uint48(0)), abi.encodePacked(r, s, v)
        );
    }

    function _policyOwner(Level3PolicySpender target) internal view returns (address) {
        (bool ok, bytes memory data) = address(target).staticcall(abi.encodeWithSignature("policy()"));
        require(ok && data.length >= 32, "policy() unreadable");
        return abi.decode(data, (address));
    }

    function _handle(PackedUserOperation memory op) internal {
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(bundler, bundler);
        entryPoint.handleOps(ops, bundler);
    }

    /// The first operation carries the EOA's 7702 authorization, as a type-4 bundle transaction would.
    function _handleWithFirstUpgrade(PackedUserOperation memory op) internal {
        vm.signAndAttachDelegation(AMBIRE_7702, OWNER_KEY);
        _handle(op);
    }

    function _assertDelegated() internal view {
        assertEq(owner.code, abi.encodePacked(hex"ef0100", AMBIRE_7702), "delegation designator to AmbireAccount7702");
    }

    function _permit2(address tokenAddress, address target) internal view returns (uint160 amount, uint48 expiration) {
        (amount, expiration,) = IAllowanceTransfer(PERMIT2).allowance(owner, tokenAddress, target);
    }

    // ---------------------------------------------------------------- stub data

    /// The gate's stub (src/sponsored/userOperation.ts STUB_SIGNATURE: r = 1, s = 1, v = 27) parses and
    /// fails signature validation instead of reverting, so bundler estimation can run on it.
    function test_stubSignatureFailsValidationWithoutReverting() public {
        Level3PolicySpender target = _spender(address(token), 1);
        PackedUserOperation memory op = _op(_calls(address(token), target, target.POLICY_HASH(), false));
        op.paymasterAndData = abi.encodePacked(
            address(paymaster),
            uint128(60_000),
            uint128(0),
            abi.encode(uint48(block.timestamp + 10 minutes), uint48(0)),
            abi.encodePacked(bytes32(uint256(1)), bytes32(uint256(1)), uint8(27))
        );
        vm.prank(ENTRY_POINT);
        (, uint256 validationData) = paymaster.validatePaymasterUserOp(op, bytes32(0), 1);
        assertEq(uint160(validationData), 1, "SIG_VALIDATION_FAILED");
        assertEq(uint48(validationData >> 160), uint48(block.timestamp + 10 minutes), "validUntil kept");
    }

    // ---------------------------------------------------------------- T1 / T5

    function test_T1_firstUpgradeAndActivationInOneSponsoredOperation() public {
        Level3PolicySpender target = _spender(address(token), 1);
        uint256 depositBefore = entryPoint.balanceOf(address(paymaster));
        _handleWithFirstUpgrade(_op(_calls(address(token), target, target.POLICY_HASH(), false)));

        _assertDelegated();
        assertEq(entryPoint.getNonce(owner, 0), 1);
        assertTrue(target.activated());
        assertEq(_policyOwner(target), owner, "Policy.owner is the token holder's EOA");
        assertEq(token.allowance(owner, PERMIT2), BUDGET, "ERC-20 allowance belongs to the EOA");
        (uint160 amount, uint48 expiration) = _permit2(address(token), address(target));
        assertEq(amount, BUDGET);
        assertEq(expiration, uint48(block.timestamp + TTL));
        assertEq(owner.balance, 0, "the EOA paid nothing");
        assertLt(entryPoint.balanceOf(address(paymaster)), depositBefore, "the project paymaster paid the gas");
    }

    function test_T5_secondActivationAfterDelegationNeedsNoAuthorization() public {
        Level3PolicySpender first = _spender(address(token), 1);
        _handleWithFirstUpgrade(_op(_calls(address(token), first, first.POLICY_HASH(), false)));
        Level3PolicySpender second = _spender(address(token), 2);
        _handle(_op(_calls(address(token), second, second.POLICY_HASH(), true)));
        assertTrue(second.activated());
        assertEq(token.allowance(owner, PERMIT2), BUDGET);
        _assertDelegated();
    }

    // ---------------------------------------------------------------- T2

    function test_T2_lastCallFailureRollsBackBusinessStateButKeepsTheDelegation() public {
        Level3PolicySpender target = _spender(address(token), 1);
        _handleWithFirstUpgrade(_op(_calls(address(token), target, bytes32(uint256(42)), false)));

        _assertDelegated();
        assertEq(entryPoint.getNonce(owner, 0), 1, "the reverted operation still consumes its nonce");
        assertFalse(target.activated());
        assertEq(token.allowance(owner, PERMIT2), 0, "ERC-20 approval rolled back");
        (uint160 amount, uint48 expiration) = _permit2(address(token), address(target));
        assertEq(amount, 0, "Permit2 approval rolled back");
        assertEq(expiration, 0);
    }

    // ---------------------------------------------------------------- T3

    function test_T3a_falseApproveWithZeroAllowanceRollsBackTheBatch() public {
        FalseApproveToken falseToken = new FalseApproveToken();
        Level3PolicySpender target = _spender(address(falseToken), 1);
        _handleWithFirstUpgrade(_op(_calls(address(falseToken), target, target.POLICY_HASH(), false)));

        _assertDelegated();
        assertFalse(target.activated(), "activateByOwner refused the missing ERC-20 allowance");
        assertEq(falseToken.allowance(owner, PERMIT2), 0);
        (uint160 amount,) = _permit2(address(falseToken), address(target));
        assertEq(amount, 0, "Permit2 approval rolled back with the batch");
    }

    /// Documents the gap of design §5.3: with a sufficient prior allowance, `false` approvals are not caught.
    function test_T3b_falseApproveWithSufficientPriorAllowanceStillActivates() public {
        FalseApproveToken falseToken = new FalseApproveToken();
        Level3PolicySpender target = _spender(address(falseToken), 1);
        falseToken.setAllowance(owner, PERMIT2, 2 * BUDGET);
        _handleWithFirstUpgrade(_op(_calls(address(falseToken), target, target.POLICY_HASH(), true)));

        _assertDelegated();
        assertTrue(target.activated(), "the batch did not roll back");
        assertEq(falseToken.allowance(owner, PERMIT2), 2 * BUDGET, "ERC-20 allowance stayed at its prior value, not the budget");
        (uint160 amount,) = _permit2(address(falseToken), address(target));
        assertEq(amount, BUDGET, "only the Permit2 layer is bounded");
    }
}
