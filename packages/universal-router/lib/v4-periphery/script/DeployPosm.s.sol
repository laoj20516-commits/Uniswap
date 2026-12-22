// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/console2.sol";
import "forge-std/Script.sol";

import {Deploy, IPositionDescriptor, IPositionManager} from "../test/shared/Deploy.sol";

/// @notice Deploys PositionDescriptor and PositionManager (with PositionPoolLinked event support).
/// @dev Run with env vars or explicit args:
///   forge script --broadcast --rpc-url $RPC_URL --private-key $PRIVATE_KEY \
///     script/DeployPosm.s.sol:DeployPosm
///
/// Env vars (optional, for run() without args):
///   CHAIN_ID - 8453=base, 84532=base-sepolia, 11155111=sepolia, 42161=arbitrum-one, 1=mainnet
///   POOL_MANAGER - override chain default
///   PERMIT2 - override (default 0x000000000022D473030F116dDEE9F6B43aC78BA3)
///   WETH9 - override chain default
///   UNSUBSCRIBE_GAS_LIMIT - default 100_000
contract DeployPosm is Script {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    bytes32 constant NATIVE_LABEL_ETH = 0x4554480000000000000000000000000000000000000000000000000000000000;

    function getChainConfig(uint256 chainId)
        internal
        pure
        returns (address poolManager, address weth9, bytes32 label)
    {
        label = NATIVE_LABEL_ETH;
        if (chainId == 8453) {
            return (0x498581fF718922c3f8e6A244956aF099B2652b2b, 0x4200000000000000000000000000000000000006, label);
        } else if (chainId == 84532) {
            return (0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408, 0x4200000000000000000000000000000000000006, label);
        } else if (chainId == 11155111) {
            return (0xE03A1074c86CFeDd5C142C4F04F1a1536e203543, 0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14, label);
        } else if (chainId == 42161) {
            return (0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32, 0x82aF49447D8a07e3bd95BD0d56f35241523fBab1, label);
        } else if (chainId == 1) {
            return (0x000000000004444c5dc75cB358380D2e3dE08A90, 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2, label);
        }
        revert("DeployPosm: unsupported chain");
    }

    /// @notice Deploy using env vars (CHAIN_ID, optional POOL_MANAGER/PERMIT2/WETH9 overrides).
    function run() public returns (IPositionDescriptor positionDescriptor, IPositionManager posm) {
        uint256 chainId = block.chainid;
        (address poolManager, address weth9, bytes32 label) = getChainConfig(chainId);

        address pmOverride = vm.envOr("POOL_MANAGER", address(0));
        if (pmOverride != address(0)) poolManager = pmOverride;
        address permit2 = vm.envOr("PERMIT2", PERMIT2);
        address wethOverride = vm.envOr("WETH9", address(0));
        if (wethOverride != address(0)) weth9 = wethOverride;
        uint256 unsubscribeGasLimit = vm.envOr("UNSUBSCRIBE_GAS_LIMIT", uint256(100_000));

        return run(poolManager, permit2, unsubscribeGasLimit, weth9, label);
    }

    /// @notice Deploy with explicit parameters.
    /// @dev forge script --broadcast --sig 'run(address,address,uint256,address,bytes32)' \
    ///   --rpc-url $RPC --private-key $PK script/DeployPosm.s.sol:DeployPosm \
    ///   <POOL_MANAGER> <PERMIT2> <UNSUBSCRIBE_GAS_LIMIT> <WETH9> <LABEL_HEX>
    function run(
        address poolManager,
        address permit2,
        uint256 unsubscribeGasLimit,
        address wrappedNative,
        bytes32 nativeCurrencyLabelBytes
    ) public returns (IPositionDescriptor positionDescriptor, IPositionManager posm) {
        vm.startBroadcast();

        positionDescriptor = Deploy.positionDescriptor(poolManager, wrappedNative, nativeCurrencyLabelBytes, hex"00");
        console2.log("PositionDescriptor", address(positionDescriptor));

        posm = Deploy.positionManager(
            poolManager, permit2, unsubscribeGasLimit, address(positionDescriptor), wrappedNative, hex"03"
        );
        console2.log("PositionManager", address(posm));
        console2.log("PositionManager deployed at block", block.number);

        vm.stopBroadcast();
    }
}
