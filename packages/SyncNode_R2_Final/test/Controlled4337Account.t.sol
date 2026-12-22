// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EntryPoint} from "account-abstraction/core/EntryPoint.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {Controlled4337Account} from "../contracts/account/Controlled4337Account.sol";
import {Controlled4337AccountFactory} from "../contracts/account/Controlled4337AccountFactory.sol";
import {SponsoredPlanPaymaster} from "../contracts/paymaster/SponsoredPlanPaymaster.sol";
import {BoundedSpender} from "../contracts/BoundedSpender.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "./mocks/MockERC20.sol";

interface IPermit2Approve {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

/**
 * @notice Level 2 account + paymaster against the real eth-infinitism EntryPoint v0.7 (v0.7.0),
 *         the Permit2 runtime deployed on Sepolia and the real BoundedSpender: every case goes
 *         through `handleOps`, so the EntryPoint's own validation order and error codes apply.
 *
 *         The digests built here (`_controllerDigest`, `_paymasterDigest`) are independent of the
 *         contracts' helpers; tests/controlled4337.test.ts pins the same vector from viem.
 */
contract Controlled4337AccountTest is Test {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address constant SEPOLIA_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    address constant SPENDER = address(uint160(0xB0DED5));
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    // Anvil accounts #0..#2 — public test keys, never funded on a real network.
    uint256 constant CONTROLLER_KEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 constant OTHER_KEY = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;
    uint256 constant SIGNER_KEY = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;

    uint256 constant AMOUNT = 100_000_000; // 100 USDC
    uint160 constant MAX_PER_PULL = 50_000_000;
    uint160 constant MAX_PER_DAY = 100_000_000;
    uint48 constant TTL = 30 days;

    bytes32 constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    EntryPoint entryPoint;
    SponsoredPlanPaymaster paymaster;
    Controlled4337AccountFactory factory;
    BoundedSpender spender;
    MockERC20 usdc;

    address controller;
    address account;
    address payable bundler = payable(address(0xB0B));
    address treasury = address(0x7ea5);
    address operator = address(0x0B07);

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.warp(1_800_000_000);
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));
        deployCodeTo("test/mocks/MockERC20.sol:MockERC20", SEPOLIA_USDC);
        usdc = MockERC20(SEPOLIA_USDC);
        deployCodeTo(
            "contracts/BoundedSpender.sol:BoundedSpender",
            abi.encode(PERMIT2, treasury, address(this), operator, MAX_PER_PULL, MAX_PER_DAY, TTL),
            SPENDER
        );
        spender = BoundedSpender(SPENDER);

        entryPoint = new EntryPoint();
        paymaster = new SponsoredPlanPaymaster(entryPoint, vm.addr(SIGNER_KEY), address(this));
        paymaster.deposit{value: 10 ether}();
        factory = new Controlled4337AccountFactory(entryPoint, address(paymaster), PERMIT2);

        controller = vm.addr(CONTROLLER_KEY);
        account = factory.getAddress(controller, 0);
        usdc.mint(account, AMOUNT);
    }

    // ---------------------------------------------------------------- helpers

    function _planCalls(uint48 expiration) internal view returns (Controlled4337Account.Call[] memory calls) {
        calls = new Controlled4337Account.Call[](3);
        calls[0] = Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeCall(usdc.approve, (PERMIT2, AMOUNT)));
        calls[1] = Controlled4337Account.Call(
            PERMIT2, 0, abi.encodeCall(IPermit2Approve.approve, (SEPOLIA_USDC, SPENDER, uint160(AMOUNT), expiration))
        );
        calls[2] = Controlled4337Account.Call(SPENDER, 0, abi.encodeCall(spender.activatePermit2Allowance, (SEPOLIA_USDC)));
    }

    function _initCode() internal view returns (bytes memory) {
        return abi.encodePacked(address(factory), abi.encodeCall(factory.createAccount, (controller, 0)));
    }

    /// An unsigned v0.7 UserOperation for the counterfactual account, with the plan's batch.
    function _userOp() internal view returns (PackedUserOperation memory op) {
        op.sender = account;
        op.nonce = entryPoint.getNonce(account, 0);
        op.initCode = account.code.length == 0 ? _initCode() : bytes("");
        op.callData = abi.encodeCall(Controlled4337Account.executeBatch, (_planCalls(uint48(block.timestamp + TTL))));
        op.accountGasLimits = bytes32((uint256(1_000_000) << 128) | uint256(500_000));
        op.preVerificationGas = 60_000;
        op.gasFees = bytes32((uint256(1 gwei) << 128) | uint256(2 gwei));
    }

    function _paymasterStatic(address pm) internal pure returns (bytes memory) {
        return abi.encodePacked(pm, uint128(200_000), uint128(0));
    }

    function _paymasterDigest(PackedUserOperation memory op, address pm, uint48 validUntil, uint48 validAfter)
        internal
        view
        returns (bytes32)
    {
        bytes32 hash = keccak256(
            abi.encode(
                op.sender,
                op.nonce,
                keccak256(op.initCode),
                keccak256(op.callData),
                op.accountGasLimits,
                uint256((uint256(200_000) << 128) | 0),
                op.preVerificationGas,
                op.gasFees,
                block.chainid,
                pm,
                validUntil,
                validAfter
            )
        );
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", hash));
    }

    function _sponsor(PackedUserOperation memory op, address pm, uint256 signerKey, uint48 validUntil)
        internal
        view
        returns (PackedUserOperation memory)
    {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, _paymasterDigest(op, pm, validUntil, 0));
        op.paymasterAndData =
            abi.encodePacked(_paymasterStatic(pm), abi.encode(validUntil, uint48(0)), abi.encodePacked(r, s, v));
        return op;
    }

    function _controllerDigest(bytes32 userOpHash) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH, keccak256("Controlled4337Account"), keccak256("1"), block.chainid, account
            )
        );
        bytes32 structHash = keccak256(abi.encode(keccak256("ControlledUserOperation(bytes32 userOpHash)"), userOpHash));
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function _sign(PackedUserOperation memory op, uint256 key) internal view returns (PackedUserOperation memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, _controllerDigest(entryPoint.getUserOpHash(op)));
        op.signature = abi.encodePacked(r, s, v);
        return op;
    }

    /// Sponsored by the project paymaster, then signed by the controller (the signature covers paymasterAndData).
    function _validOp() internal view returns (PackedUserOperation memory) {
        return _sign(_sponsor(_userOp(), address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
    }

    function _handle(PackedUserOperation memory op) internal {
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(bundler, bundler);
        entryPoint.handleOps(ops, bundler);
    }

    function _expectFailedOp(string memory reason) internal {
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, reason));
    }

    function _expectFailedOpWithRevert(string memory reason, bytes memory inner) internal {
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOpWithRevert.selector, 0, reason, inner));
    }

    // ---------------------------------------------------------------- 100 USDC flow

    function test_sponsoredPlanDeploysTheAccountAndActivatesExactly100Usdc() public {
        uint48 expiration = uint48(block.timestamp + TTL);
        uint256 depositBefore = paymaster.getDeposit();

        _handle(_validOp());

        assertEq(Controlled4337Account(account).controller(), controller);
        assertEq(usdc.allowance(account, PERMIT2), AMOUNT);
        (uint160 amount, uint48 exp,) = IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, SPENDER);
        assertEq(amount, AMOUNT);
        assertEq(exp, expiration);
        assertEq(spender.lifetimeBudget(account, SEPOLIA_USDC), AMOUNT);
        assertEq(uint8(spender.pullSource(account, SEPOLIA_USDC)), uint8(BoundedSpender.PullSource.Permit2));
        assertLt(paymaster.getDeposit(), depositBefore, "the project paymaster paid");
        assertEq(entryPoint.balanceOf(account), 0, "the account never paid a prefund");

        vm.prank(operator);
        spender.pull(account, SEPOLIA_USDC, 40_000_000);
        assertEq(usdc.balanceOf(treasury), 40_000_000);
    }

    function test_replayedUserOperationIsRejected() public {
        PackedUserOperation memory first = _validOp();
        _handle(first);
        _expectFailedOp("AA10 sender already constructed");
        _handle(first);

        PackedUserOperation memory second = _validOp();
        assertEq(second.initCode.length, 0);
        _handle(second);
        _expectFailedOp("AA25 invalid account nonce");
        _handle(second);
    }

    // ---------------------------------------------------------------- account-level paymaster policy

    function test_missingPaymasterIsRejectedByTheAccount() public {
        vm.deal(account, 1 ether); // even an account that could prefund refuses
        PackedUserOperation memory op = _sign(_userOp(), CONTROLLER_KEY);
        _expectFailedOpWithRevert(
            "AA23 reverted", abi.encodeWithSelector(Controlled4337Account.MissingRequiredPaymaster.selector)
        );
        _handle(op);
    }

    function test_wrongPaymasterIsRejectedByTheAccount() public {
        SponsoredPlanPaymaster attacker = new SponsoredPlanPaymaster(entryPoint, vm.addr(SIGNER_KEY), address(this));
        attacker.deposit{value: 1 ether}();
        PackedUserOperation memory op =
            _sign(_sponsor(_userOp(), address(attacker), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
        _expectFailedOpWithRevert(
            "AA23 reverted", abi.encodeWithSelector(Controlled4337Account.WrongPaymaster.selector, address(attacker))
        );
        _handle(op);
    }

    function test_truncatedPaymasterFieldIsRejectedBeforeValidation() public {
        PackedUserOperation memory op = _userOp();
        op.paymasterAndData = abi.encodePacked(address(paymaster), uint64(0));
        op = _sign(op, CONTROLLER_KEY);
        vm.expectRevert(bytes("AA93 invalid paymasterAndData"));
        _handle(op);
    }

    function test_malformedPaymasterDataIsRejectedByThePaymaster() public {
        PackedUserOperation memory op = _userOp();
        op.paymasterAndData = abi.encodePacked(_paymasterStatic(address(paymaster)), abi.encode(uint48(1), uint48(0)));
        op = _sign(op, CONTROLLER_KEY);
        _expectFailedOpWithRevert(
            "AA33 reverted",
            abi.encodeWithSelector(SponsoredPlanPaymaster.InvalidPaymasterDataLength.selector, uint256(116))
        );
        _handle(op);
    }

    function test_paymasterSignatureFromAnotherSignerFails() public {
        PackedUserOperation memory op =
            _sign(_sponsor(_userOp(), address(paymaster), OTHER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
        _expectFailedOp("AA34 signature error");
        _handle(op);
    }

    function test_expiredSponsorshipFails() public {
        PackedUserOperation memory op =
            _sign(_sponsor(_userOp(), address(paymaster), SIGNER_KEY, uint48(block.timestamp - 1)), CONTROLLER_KEY);
        _expectFailedOp("AA32 paymaster expired or not due");
        _handle(op);
    }

    function test_sponsorshipWithoutExpiryIsRejected() public {
        PackedUserOperation memory op = _sign(_sponsor(_userOp(), address(paymaster), SIGNER_KEY, 0), CONTROLLER_KEY);
        _expectFailedOpWithRevert(
            "AA33 reverted", abi.encodeWithSelector(SponsoredPlanPaymaster.ValidUntilRequired.selector)
        );
        _handle(op);
    }

    function test_sponsorshipIsBoundToTheCallData() public {
        PackedUserOperation memory op = _sponsor(_userOp(), address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes));
        Controlled4337Account.Call[] memory calls = _planCalls(uint48(block.timestamp + TTL));
        calls[0].data = abi.encodeCall(usdc.approve, (PERMIT2, type(uint256).max));
        op.callData = abi.encodeCall(Controlled4337Account.executeBatch, (calls));
        op = _sign(op, CONTROLLER_KEY);
        _expectFailedOp("AA34 signature error");
        _handle(op);
    }

    // ---------------------------------------------------------------- signer rotation

    function test_rotatedSignerSponsorsAndTheOldSignerNoLongerDoes() public {
        PackedUserOperation memory signedByOld = _validOp();

        vm.expectEmit(true, true, false, false, address(paymaster));
        emit SponsoredPlanPaymaster.VerifyingSignerChanged(vm.addr(SIGNER_KEY), vm.addr(OTHER_KEY));
        paymaster.setVerifyingSigner(vm.addr(OTHER_KEY));
        assertEq(paymaster.verifyingSigner(), vm.addr(OTHER_KEY));

        _expectFailedOp("AA34 signature error");
        _handle(signedByOld);

        _handle(_sign(_sponsor(_userOp(), address(paymaster), OTHER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY));
        assertEq(Controlled4337Account(account).controller(), controller);
    }

    function test_onlyTheOwnerRotatesTheSigner() public {
        vm.prank(vm.addr(OTHER_KEY));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, vm.addr(OTHER_KEY)));
        paymaster.setVerifyingSigner(vm.addr(OTHER_KEY));
        assertEq(paymaster.verifyingSigner(), vm.addr(SIGNER_KEY));
    }

    function test_signerCannotBeRotatedToZero() public {
        vm.expectRevert(SponsoredPlanPaymaster.ZeroSigner.selector);
        paymaster.setVerifyingSigner(address(0));
        vm.expectRevert(SponsoredPlanPaymaster.ZeroSigner.selector);
        new SponsoredPlanPaymaster(entryPoint, address(0), address(this));
    }

    // ---------------------------------------------------------------- controller signature

    function test_signatureFromAnotherKeyFails() public {
        PackedUserOperation memory op =
            _sign(_sponsor(_userOp(), address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), OTHER_KEY);
        _expectFailedOp("AA24 signature error");
        _handle(op);
    }

    function test_malformedControllerSignatureFails() public {
        PackedUserOperation memory op = _validOp();
        op.signature = abi.encodePacked(bytes32(uint256(1)), bytes32(uint256(2)));
        _expectFailedOp("AA24 signature error");
        _handle(op);
    }

    function test_signatureMadeBeforeTheFinalPaymasterDataFails() public {
        PackedUserOperation memory op = _userOp();
        op.paymasterAndData = abi.encodePacked(
            _paymasterStatic(address(paymaster)), abi.encode(uint48(block.timestamp + 10 minutes), uint48(0)), new bytes(65)
        );
        op = _sign(op, CONTROLLER_KEY);
        PackedUserOperation memory sponsored =
            _sponsor(op, address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes));
        _expectFailedOp("AA24 signature error");
        _handle(sponsored);
    }

    function test_validationOnlyFromThePinnedEntryPoint() public {
        _handle(_validOp());
        PackedUserOperation memory op = _userOp();
        vm.expectRevert(Controlled4337Account.NotEntryPoint.selector);
        Controlled4337Account(account).validateUserOp(op, bytes32(0), 0);

        EntryPoint otherEntryPoint = new EntryPoint();
        vm.deal(address(this), 1 ether);
        otherEntryPoint.depositTo{value: 1 ether}(address(paymaster));
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = _sign(_sponsor(_userOp(), address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
        vm.expectRevert(
            abi.encodeWithSelector(
                IEntryPoint.FailedOpWithRevert.selector,
                0,
                "AA23 reverted",
                abi.encodeWithSelector(Controlled4337Account.NotEntryPoint.selector)
            )
        );
        vm.prank(bundler, bundler);
        otherEntryPoint.handleOps(ops, bundler);
    }

    function test_accountNeverPaysAPrefund() public {
        _handle(_validOp());
        PackedUserOperation memory op = _userOp();
        op.paymasterAndData = abi.encodePacked(_paymasterStatic(address(paymaster)), new bytes(129));
        vm.prank(address(entryPoint));
        vm.expectRevert(abi.encodeWithSelector(Controlled4337Account.PrefundNotAllowed.selector, uint256(1)));
        Controlled4337Account(account).validateUserOp(op, bytes32(0), 1);
    }

    // ---------------------------------------------------------------- execution surface

    function test_executeIsEntryPointOnly() public {
        _handle(_validOp());
        Controlled4337Account.Call[] memory calls = new Controlled4337Account.Call[](1);
        calls[0] = Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeCall(usdc.transfer, (controller, 1)));

        vm.startPrank(controller);
        vm.expectRevert(Controlled4337Account.NotEntryPoint.selector);
        Controlled4337Account(account).execute(SEPOLIA_USDC, 0, calls[0].data);
        vm.expectRevert(Controlled4337Account.NotEntryPoint.selector);
        Controlled4337Account(account).executeBatch(calls);
        vm.stopPrank();
    }

    function test_batchIsAtomicAndRefusesSelfCalls() public {
        _handle(_validOp());
        Controlled4337Account.Call[] memory calls = new Controlled4337Account.Call[](2);
        calls[0] = Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeCall(usdc.approve, (PERMIT2, 1)));
        calls[1] = Controlled4337Account.Call(account, 0, abi.encodeCall(Controlled4337Account.initialize, (address(1))));

        vm.prank(address(entryPoint));
        vm.expectRevert(Controlled4337Account.SelfCallNotAllowed.selector);
        Controlled4337Account(account).executeBatch(calls);
        assertEq(usdc.allowance(account, PERMIT2), AMOUNT, "the first call rolled back");

        vm.prank(address(entryPoint));
        vm.expectRevert(Controlled4337Account.EmptyBatch.selector);
        Controlled4337Account(account).executeBatch(new Controlled4337Account.Call[](0));
    }

    // ---------------------------------------------------------------- factory / initialization

    function test_factoryIsDeterministicIdempotentAndBindsTheController() public {
        address deployed = address(factory.createAccount(controller, 0));
        assertEq(deployed, account);
        assertEq(address(factory.createAccount(controller, 0)), account);
        assertEq(Controlled4337Account(account).controller(), controller);
        assertEq(address(Controlled4337Account(account).entryPoint()), address(entryPoint));
        assertEq(Controlled4337Account(account).expectedPaymaster(), address(paymaster));

        address other = address(factory.createAccount(vm.addr(OTHER_KEY), 0));
        assertEq(other.codehash, account.codehash, "one code hash per generation");
        assertTrue(other != account);
    }

    function test_initializeOnlyByTheFactoryOnce() public {
        factory.createAccount(controller, 0);
        vm.expectRevert(Controlled4337Account.NotFactory.selector);
        Controlled4337Account(account).initialize(address(this));

        Controlled4337Account implementation = factory.accountImplementation();
        vm.expectRevert(Controlled4337Account.NotFactory.selector);
        implementation.initialize(address(this));
        assertEq(implementation.controller(), address(0));

        vm.prank(address(factory));
        vm.expectRevert(Controlled4337Account.AlreadyInitialized.selector);
        Controlled4337Account(account).initialize(address(this));
    }

    // ---------------------------------------------------------------- emergency exit

    function test_controllerCanExitWithoutThePaymaster() public {
        _handle(_validOp());
        address[] memory tokens = new address[](1);
        tokens[0] = SEPOLIA_USDC;
        address[] memory spenders = new address[](1);
        spenders[0] = SPENDER;

        vm.prank(vm.addr(OTHER_KEY));
        vm.expectRevert(Controlled4337Account.NotController.selector);
        Controlled4337Account(account).emergencyExit(tokens, spenders);

        vm.prank(controller);
        Controlled4337Account(account).emergencyExit(tokens, spenders);

        assertEq(usdc.balanceOf(controller), AMOUNT);
        assertEq(usdc.balanceOf(account), 0);
        assertEq(usdc.allowance(account, PERMIT2), 0);
        (uint160 amount,,) = IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, SPENDER);
        assertEq(amount, 0);
        vm.prank(operator);
        vm.expectRevert();
        spender.pull(account, SEPOLIA_USDC, 1);
    }
}
