// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {Bounded7702Delegate} from "../contracts/Bounded7702Delegate.sol";
import {Bounded7702DelegateFactory} from "../contracts/Bounded7702DelegateFactory.sol";
import {BoundedSpender} from "../contracts/BoundedSpender.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {ResetFirstERC20} from "./mocks/ResetFirstERC20.sol";

/**
 * @notice A code-less owner signs one EIP-7702 authorization to a policy delegate; the relayer
 *         bootstraps the account batch; pulls run through the real Sepolia Permit2 runtime
 *         (test/fixtures/permit2.sepolia.runtime.hex) and the real BoundedSpender.
 */
contract Bounded7702DelegateRealPermit2Test is Test {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    // Anvil accounts #2 / #3 — public test keys, never funded on a real network.
    uint256 constant OWNER_KEY = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;
    uint256 constant OTHER_KEY = 0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6;

    uint160 constant MAX_PER_PULL = 1_000_000;
    uint160 constant MAX_PER_DAY = 5_000_000;
    uint48 constant ERC2612_TTL = 30 days;
    uint160 constant AMOUNT = 2_000_000;
    uint48 constant PERMIT2_TTL = 30 days;

    address admin = address(0xA11CE);
    address operator = address(0x0B07);
    address treasury = address(0x7ea5);
    address relayer = address(0x5E55);
    address owner;

    MockERC20 token;
    BoundedSpender spender;
    Bounded7702DelegateFactory factory;
    Bounded7702Delegate delegate;
    IAllowanceTransfer permit2 = IAllowanceTransfer(PERMIT2);

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.warp(1_790_000_000);
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));

        token = new MockERC20();
        spender = new BoundedSpender(PERMIT2, treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY, ERC2612_TTL);
        factory = new Bounded7702DelegateFactory();
        delegate = Bounded7702Delegate(payable(factory.deploy(_policy(address(token), AMOUNT))));

        owner = vm.addr(OWNER_KEY);
        token.mint(owner, 100_000_000);
    }

    // ---------------------------------------------------------------- helpers

    function _policy(address tokenAddr, uint160 amount) internal view returns (Bounded7702Delegate.Policy memory) {
        return Bounded7702Delegate.Policy({
            permit2: PERMIT2,
            spender: address(spender),
            token: tokenAddr,
            relayer: relayer,
            amount: amount,
            permit2Ttl: PERMIT2_TTL,
            bootstrapDeadline: uint48(block.timestamp + 1 days)
        });
    }

    /// @dev The owner's only signature, then the relayer's bootstrap call on the owner's address.
    function _authorizeAndBootstrap(Bounded7702Delegate target) internal {
        vm.signAndAttachDelegation(address(target), OWNER_KEY);
        vm.prank(relayer);
        Bounded7702Delegate(payable(owner)).bootstrap();
    }

    function _account() internal view returns (Bounded7702Delegate) {
        return Bounded7702Delegate(payable(owner));
    }

    function _signRevoke(uint256 key, uint256 deadline) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, _account().revokeDigest(deadline));
        return abi.encodePacked(r, s, v);
    }

    // ---------------------------------------------------------------- one signature, many pulls

    function test_oneAuthorizationThenRelayerBootstrapAuthorizesRepeatedPulls() public {
        assertEq(owner.code.length, 0);
        assertEq(token.allowance(owner, PERMIT2), 0);
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.None));

        _authorizeAndBootstrap(delegate);

        assertEq(owner.code, abi.encodePacked(hex"ef0100", address(delegate)), "EOA delegated to the policy");
        assertTrue(_account().isBootstrapped());
        assertEq(token.allowance(owner, PERMIT2), AMOUNT);
        (uint160 amount, uint48 expiration, uint48 nonce) = permit2.allowance(owner, address(token), address(spender));
        assertEq(amount, AMOUNT);
        assertEq(expiration, uint48(block.timestamp) + PERMIT2_TTL);
        assertEq(nonce, 0, "no PermitSingle consumed");
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.Permit2));
        assertEq(spender.lifetimeBudget(owner, address(token)), AMOUNT);

        vm.startPrank(operator);
        spender.pull(owner, address(token), MAX_PER_PULL);
        spender.pull(owner, address(token), MAX_PER_PULL);
        vm.expectRevert(abi.encodeWithSelector(BoundedSpender.LifetimeLimitExceeded.selector, uint160(1), uint160(0)));
        spender.pull(owner, address(token), 1);
        vm.stopPrank();
        assertEq(token.balanceOf(treasury), AMOUNT);
    }

    function test_bootstrapKeepsALargerErc20ApprovalToPermit2() public {
        vm.prank(owner);
        token.approve(PERMIT2, type(uint256).max);
        _authorizeAndBootstrap(delegate);
        assertEq(token.allowance(owner, PERMIT2), type(uint256).max, "other Permit2 spenders keep their headroom");
    }

    function test_bootstrapResetsAShortApprovalForResetFirstTokens() public {
        ResetFirstERC20 usdt = new ResetFirstERC20();
        usdt.mint(owner, 100_000_000);
        vm.prank(owner);
        usdt.approve(PERMIT2, 5);
        Bounded7702Delegate usdtDelegate = Bounded7702Delegate(payable(factory.deploy(_policy(address(usdt), AMOUNT))));

        _authorizeAndBootstrap(usdtDelegate);

        assertEq(usdt.allowance(owner, PERMIT2), AMOUNT);
        vm.prank(operator);
        spender.pull(owner, address(usdt), MAX_PER_PULL);
        assertEq(usdt.balanceOf(treasury), MAX_PER_PULL);
    }

    // ---------------------------------------------------------------- bootstrap is narrow

    function test_onlyTheRelayerCanBootstrap() public {
        vm.signAndAttachDelegation(address(delegate), OWNER_KEY);
        vm.prank(address(0xBAD));
        vm.expectRevert(Bounded7702Delegate.Unauthorized.selector);
        _account().bootstrap();
        assertEq(token.allowance(owner, PERMIT2), 0);
    }

    function test_bootstrapRunsOncePerPolicy() public {
        _authorizeAndBootstrap(delegate);
        vm.prank(relayer);
        vm.expectRevert(Bounded7702Delegate.AlreadyBootstrapped.selector);
        _account().bootstrap();
    }

    function test_bootstrapAfterTheDeadlineReverts() public {
        uint48 deadline = delegate.BOOTSTRAP_DEADLINE();
        vm.signAndAttachDelegation(address(delegate), OWNER_KEY);
        vm.warp(uint256(deadline) + 1);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(Bounded7702Delegate.BootstrapExpired.selector, deadline));
        _account().bootstrap();
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.None));
    }

    function test_theImplementationItselfCannotBeBootstrappedOrRevoked() public {
        vm.startPrank(relayer);
        vm.expectRevert(Bounded7702Delegate.NotDelegated.selector);
        delegate.bootstrap();
        vm.expectRevert(Bounded7702Delegate.NotDelegated.selector);
        delegate.relayerRevoke();
        vm.stopPrank();
    }

    function test_theRelayerCannotMoveTheOwnersTokensOrRunArbitraryCalls() public {
        _authorizeAndBootstrap(delegate);
        uint256 balance = token.balanceOf(owner);

        vm.startPrank(relayer);
        (bool transferOk,) = owner.call(abi.encodeCall(MockERC20.transfer, (relayer, 1)));
        (bool executeOk,) = owner.call(
            abi.encodeWithSignature(
                "execute(address,uint256,bytes)",
                address(token),
                uint256(0),
                abi.encodeCall(MockERC20.transfer, (relayer, 1))
            )
        );
        (bool approveOk,) = owner.call(abi.encodeWithSignature("approve(address,uint256)", relayer, 1));
        vm.stopPrank();

        assertFalse(transferOk);
        assertFalse(executeOk);
        assertFalse(approveOk);
        assertEq(token.balanceOf(owner), balance);
        assertEq(token.allowance(owner, relayer), 0);
    }

    function test_aNewPolicyCannotRaiseTheFrozenLifetimeBudget() public {
        _authorizeAndBootstrap(delegate);
        vm.prank(operator);
        spender.pull(owner, address(token), MAX_PER_PULL);

        Bounded7702Delegate larger = Bounded7702Delegate(payable(factory.deploy(_policy(address(token), 5_000_000))));
        _authorizeAndBootstrap(larger);

        assertEq(spender.lifetimeBudget(owner, address(token)), AMOUNT, "budget frozen at the first activation");
        assertEq(spender.remainingLifetime(owner, address(token)), AMOUNT - MAX_PER_PULL);
    }

    // ---------------------------------------------------------------- revocation

    function test_relayerRevokeStopsPullsAndKeepsTheErc20ApprovalToPermit2() public {
        _authorizeAndBootstrap(delegate);
        vm.prank(relayer);
        _account().relayerRevoke();

        assertTrue(spender.tokenDisabled(owner, address(token)));
        (uint160 amount,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(amount, 0);
        assertEq(token.allowance(owner, PERMIT2), AMOUNT, "revocation never zeroes the ERC-20 approval to Permit2");
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(BoundedSpender.TokenDisabled.selector, owner, address(token)));
        spender.pull(owner, address(token), 1);
    }

    function test_anyoneCanSubmitTheOwnersSignedRevocation() public {
        _authorizeAndBootstrap(delegate);
        uint256 deadline = block.timestamp + 10 minutes;

        vm.prank(address(0xCAFE));
        _account().ownerRevoke(deadline, _signRevoke(OWNER_KEY, deadline));

        assertTrue(spender.tokenDisabled(owner, address(token)));
        (uint160 amount,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(amount, 0);
    }

    function test_ownerRevokeRejectsAnotherSignerAndExpiredRequests() public {
        _authorizeAndBootstrap(delegate);
        uint256 deadline = block.timestamp + 10 minutes;

        bytes memory forged = _signRevoke(OTHER_KEY, deadline);
        vm.expectRevert(Bounded7702Delegate.InvalidSignature.selector);
        _account().ownerRevoke(deadline, forged);

        bytes memory late = _signRevoke(OWNER_KEY, deadline);
        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(Bounded7702Delegate.SignatureExpired.selector, deadline));
        _account().ownerRevoke(deadline, late);
        assertFalse(spender.tokenDisabled(owner, address(token)));
    }

    /// @dev Vector from `delegateRevokeTypedData` (src/onboarding/delegate7702.ts) hashed by viem;
    ///      tests/delegate7702.test.ts pins the same constant, so both sides must change together.
    function test_revokeDigestMatchesTheBackendTypedData() public {
        Bounded7702Delegate.Policy memory policy = _policy(address(0x1111111111111111111111111111111111111111), AMOUNT);
        policy.spender = 0x2222222222222222222222222222222222222222;
        Bounded7702Delegate vectorDelegate = new Bounded7702Delegate(policy);
        vm.signAndAttachDelegation(address(vectorDelegate), OWNER_KEY);
        assertEq(owner, 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC);
        assertEq(
            _account().revokeDigest(1790000600), 0x8c9fddbc0acf6bc8469860ce8228b52bdb0af1f33f4d4885fdd673fc453ea36a
        );
    }

    function test_onlyTheRelayerCanUseTheRelayerRevoke() public {
        _authorizeAndBootstrap(delegate);
        vm.prank(address(0xBAD));
        vm.expectRevert(Bounded7702Delegate.Unauthorized.selector);
        _account().relayerRevoke();
    }

    // ---------------------------------------------------------------- the EOA keeps working

    function test_erc1271AcceptsOnlyTheOwnersKey() public {
        _authorizeAndBootstrap(delegate);
        bytes32 hash = keccak256("message");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_KEY, hash);
        assertEq(_account().isValidSignature(hash, abi.encodePacked(r, s, v)), bytes4(0x1626ba7e));
        (v, r, s) = vm.sign(OTHER_KEY, hash);
        assertEq(_account().isValidSignature(hash, abi.encodePacked(r, s, v)), bytes4(0xffffffff));
        assertEq(_account().isValidSignature(hash, hex"00"), bytes4(0xffffffff));
    }

    function test_theDelegatedEoaStillReceivesEthAndTokens() public {
        _authorizeAndBootstrap(delegate);
        vm.deal(address(this), 1 ether);
        (bool ok,) = owner.call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(owner.balance, 1 ether);
        assertEq(_account().onERC721Received(address(0), address(0), 1, ""), bytes4(0x150b7a02));
        assertEq(_account().onERC1155Received(address(0), address(0), 1, 1, ""), bytes4(0xf23a6e61));
        assertTrue(_account().supportsInterface(0x150b7a02));
        assertTrue(_account().supportsInterface(0x4e2312e0));
    }

    // ---------------------------------------------------------------- factory

    function test_factoryAddressIsAFunctionOfThePolicyAndDeployIsIdempotent() public {
        Bounded7702Delegate.Policy memory policy = _policy(address(token), AMOUNT);
        assertEq(factory.predict(policy), address(delegate));
        assertEq(factory.deploy(policy), address(delegate));
        assertEq(delegate.AMOUNT(), AMOUNT);
        assertEq(delegate.RELAYER(), relayer);

        policy.relayer = address(0xBAD);
        assertTrue(factory.predict(policy) != address(delegate), "another relayer is another delegate");
    }

    function test_policyValidationRejectsUnlimitedOrStaleTerms() public {
        Bounded7702Delegate.Policy memory policy = _policy(address(token), type(uint160).max);
        vm.expectRevert(Bounded7702Delegate.InvalidPolicy.selector);
        factory.deploy(policy);

        policy = _policy(address(token), AMOUNT);
        policy.bootstrapDeadline = uint48(block.timestamp);
        vm.expectRevert(Bounded7702Delegate.InvalidPolicy.selector);
        factory.deploy(policy);

        policy = _policy(address(token), AMOUNT);
        policy.permit2Ttl = 366 days;
        vm.expectRevert(Bounded7702Delegate.InvalidPolicy.selector);
        factory.deploy(policy);
    }
}
