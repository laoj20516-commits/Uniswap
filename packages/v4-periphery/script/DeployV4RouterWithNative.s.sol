// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {V4RouterWithNative} from "../src/V4RouterWithNative.sol";
import {IWETH9} from "../src/interfaces/external/IWETH9.sol";

/// @notice Deploys V4RouterWithNative(poolManager, weth9).
/// @dev Run with env vars (or chain defaults on known chains):
///   export POOL_MANAGER=0x... WETH9=0x...
///   forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative --broadcast --rpc-url $RPC_URL --private-key $PRIVATE_KEY
///
/// Env vars:
///   POOL_MANAGER - override (required if chain not in getChainConfig)
///   WETH9 - override (required if chain not in getChainConfig)
///   CHAIN_ID - optional, defaults to block.chainid
///
/// Or with explicit args:
///   forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative --broadcast --sig "run(address,address)" --rpc-url $RPC --private-key $PK 0x... 0x...
contract DeployV4RouterWithNative is Script {
    function getChainConfig(uint256 chainId) internal pure returns (address poolManager, address weth9) {
        if (chainId == 8453) {
            return (0x498581fF718922c3f8e6A244956aF099B2652b2b, 0x4200000000000000000000000000000000000006);
        } else if (chainId == 84532) {
            return (0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408, 0x4200000000000000000000000000000000000006);
        } else if (chainId == 11155111) {
            return (0xE03A1074c86CFeDd5C142C4F04F1a1536e203543, 0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14);
        } else if (chainId == 42161) {
            return (0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32, 0x82aF49447D8a07e3bd95BD0d56f35241523fBab1);
        } else if (chainId == 1) {
            return (0x000000000004444c5dc75cB358380D2e3dE08A90, 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2);
        }
        revert("DeployV4RouterWithNative: unsupported chain");
    }

    /// @notice Deploy using env vars POOL_MANAGER / WETH9, or chain defaults when not set.
    function run() public returns (V4RouterWithNative router) {
        uint256 chainId = vm.envOr("CHAIN_ID", block.chainid);
        (address poolManager, address weth9) = getChainConfig(chainId);

        address pmOverride = vm.envOr("POOL_MANAGER", address(0));
        if (pmOverride != address(0)) poolManager = pmOverride;
        address wethOverride = vm.envOr("WETH9", address(0));
        if (wethOverride != address(0)) weth9 = wethOverride;

        return run(IPoolManager(poolManager), IWETH9(weth9));
    }

    /// @notice Deploy with explicit PoolManager and WETH9.
    function run(IPoolManager poolManager, IWETH9 weth9) public returns (V4RouterWithNative router) {
        vm.startBroadcast();
        router = new V4RouterWithNative(poolManager, weth9);
        console2.log("V4RouterWithNative", address(router));
        vm.stopBroadcast();
    }
}
