// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {EntryPoint} from "account-abstraction/core/EntryPoint.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {Controlled4337Account} from "../contracts/account/Controlled4337Account.sol";
import {Controlled4337AccountFactory} from "../contracts/account/Controlled4337AccountFactory.sol";
import {SponsoredPlanPaymaster} from "../contracts/paymaster/SponsoredPlanPaymaster.sol";
import {MockERC20} from "./mocks/MockERC20.sol";

/**
 * @notice Cross-language vectors for the SyncNode backend and the web Direct4337Adapter: the
 *         values below are produced by the real contracts (EntryPoint v0.7 at its canonical address,
 *         Sepolia chain id) and pinned again in tests/level2Vectors.test.ts, which computes them
 *         offline with viem. A change on either side breaks one of the two suites.
 *
 *         The same operation then runs through `handleOps` with the backend's default paymaster
 *         verification gas (SPONSOR_PAYMASTER_VERIFICATION_GAS = 60000), so that budget is proven
 *         sufficient for a first (deploying) operation.
 */
contract Level2VectorsTest is Test {
    address constant ENTRY_POINT_V07 = 0x0000000071727De22E5E9d8BAf0edAc6f37da032;
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address constant SEPOLIA_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    // Anvil accounts #0 and #2 — public test keys, never funded on a real network.
    uint256 constant CONTROLLER_KEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 constant SIGNER_KEY = 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a;

    uint128 constant PAYMASTER_VERIFICATION_GAS = 60_000;
    uint48 constant VALID_UNTIL = 1_800_000_600;

    IEntryPoint entryPoint = IEntryPoint(ENTRY_POINT_V07);
    SponsoredPlanPaymaster paymaster;
    Controlled4337AccountFactory factory;
    address controller;
    address account;

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.warp(1_800_000_000);
        vm.etch(ENTRY_POINT_V07, address(new EntryPoint()).code);
        deployCodeTo("test/mocks/MockERC20.sol:MockERC20", SEPOLIA_USDC);
        paymaster = new SponsoredPlanPaymaster(entryPoint, vm.addr(SIGNER_KEY), address(this));
        paymaster.deposit{value: 1 ether}();
        factory = new Controlled4337AccountFactory(entryPoint, address(paymaster), PERMIT2);
        controller = vm.addr(CONTROLLER_KEY);
        account = factory.getAddress(controller, 0);
    }

    function _op() internal view returns (PackedUserOperation memory op) {
        Controlled4337Account.Call[] memory calls = new Controlled4337Account.Call[](1);
        calls[0] = Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeCall(MockERC20.approve, (PERMIT2, 100_000_000)));
        op.sender = account;
        op.nonce = 0;
        op.initCode = abi.encodePacked(address(factory), abi.encodeCall(factory.createAccount, (controller, 0)));
        op.callData = abi.encodeCall(Controlled4337Account.executeBatch, (calls));
        op.accountGasLimits = bytes32((uint256(1_000_000) << 128) | uint256(500_000));
        op.preVerificationGas = 60_000;
        op.gasFees = bytes32((uint256(1 gwei) << 128) | uint256(2 gwei));
        op.paymasterAndData = abi.encodePacked(address(paymaster), PAYMASTER_VERIFICATION_GAS, uint128(0));
    }

    function test_vectors() public {
        PackedUserOperation memory op = _op();
        bytes32 paymasterHash = paymaster.getHash(op, VALID_UNTIL, 0);
        (uint8 pv, bytes32 pr, bytes32 ps) =
            vm.sign(SIGNER_KEY, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", paymasterHash)));
        bytes memory paymasterSignature = abi.encodePacked(pr, ps, pv);
        op.paymasterAndData = abi.encodePacked(op.paymasterAndData, abi.encode(VALID_UNTIL, uint48(0)), paymasterSignature);
        bytes32 userOpHash = entryPoint.getUserOpHash(op);

        // controllerDigest is a view of the deployed clone; a throwaway snapshot deploys it to read it.
        uint256 snapshot = vm.snapshotState();
        factory.createAccount(controller, 0);
        bytes32 controllerDigest = Controlled4337Account(account).controllerDigest(userOpHash);
        bytes32 codeHash = account.codehash;
        vm.revertToState(snapshot);
        (uint8 cv, bytes32 cr, bytes32 cs) = vm.sign(CONTROLLER_KEY, controllerDigest);

        assertEq(address(factory), 0xF62849F9A0B5Bf2913b396098F7c7019b51A820a);
        assertEq(address(factory.accountImplementation()), 0x4f81992FCe2E1846dD528eC0102e6eE1f61ed3e2);
        assertEq(address(paymaster), 0x2e234DAe75C793f67A35089C9d99245E1C58470b);
        assertEq(account, 0xFEf62BAB9b1a8a53dd111226519731171e5F8287);
        assertEq(codeHash, 0xb394daca8476d7d4089dcbb4529b59f4d3e80d32cd88626b0cb4a0ef96360136);
        assertEq(paymasterHash, 0x6afc94edd5a9ad1d6caa5906f7afc4be2ddc4c6f38e9382565c7ff4bec0935e7);
        assertEq(
            paymasterSignature,
            hex"984d29eb2600113b9de24d1041f7ab570baf0585b0384b855cc456d3d6d286de1ae2d302e30b58911e7f81b9e3aab67de7935a344ce93b9e263715f7ab7586231b"
        );
        assertEq(userOpHash, 0xf80ac20954bc168b07b08f60ff6e98ba33e24f687bbc0fd19440d53b3f450b14);
        assertEq(controllerDigest, 0x9fc4fdb64be0f76028ffa8b50eab57c89108cedc50dd9a05e7d19e5e4458c8e6);
        op.signature = abi.encodePacked(cr, cs, cv);
        assertEq(
            op.signature,
            hex"e1b8eb2c77db50b60da07adb7cd1bba142855d41cc6ff8815e7b96df114376283f5ef7e5974d900b4a79a0d06be6d8b5367a1cbce3bf4726bb2b7e8eda816aa91c"
        );

        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(address(0xB0B), address(0xB0B));
        entryPoint.handleOps(ops, payable(address(0xB0B)));
        assertEq(Controlled4337Account(account).controller(), controller);
        assertEq(MockERC20(SEPOLIA_USDC).allowance(account, PERMIT2), 100_000_000);
    }
}
