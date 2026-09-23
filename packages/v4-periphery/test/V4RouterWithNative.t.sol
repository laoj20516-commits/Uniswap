// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {Constants} from "@uniswap/v4-core/test/utils/Constants.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";

import {WETH} from "solmate/src/tokens/WETH.sol";
import {IWETH9} from "../src/interfaces/external/IWETH9.sol";

import {V4RouterWithNative} from "../src/V4RouterWithNative.sol";
import {V4RouterEncoder} from "../src/libraries/V4RouterEncoder.sol";
import {IV4Router} from "../src/interfaces/IV4Router.sol";
import {Actions} from "../src/libraries/Actions.sol";
import {ActionConstants} from "../src/libraries/ActionConstants.sol";

/// @notice Tests for V4RouterWithNative: unlock(unlockData) with WRAP, UNWRAP, CLEAR_OR_TAKE.
/// @dev DONATE requires non-zero pool liquidity (v4-core Pool.NoLiquidityToReceiveFees).
contract V4RouterWithNativeTest is Test {
    using LPFeeLibrary for uint24;

    IPoolManager manager;
    PoolModifyLiquidityTest liquidityRouter;
    WETH weth;
    V4RouterWithNative router;

    Currency currency0;
    Currency currency1;
    PoolKey poolKey;
    PoolId poolId;

    uint160 constant SQRT_PRICE_1_1 = Constants.SQRT_PRICE_1_1;
    uint256 constant AMOUNT = 1e18;

    /// @dev PoolModifyLiquidityTest refunds dust ETH after settle; must accept it.
    receive() external payable {}

    function setUp() public {
        manager = new PoolManager(address(this));
        liquidityRouter = new PoolModifyLiquidityTest(manager);
        weth = new WETH();
        router = new V4RouterWithNative(manager, IWETH9(address(weth)));

        currency0 = CurrencyLibrary.ADDRESS_ZERO;
        currency1 = Currency.wrap(address(weth));

        // fee 3000 → tickSpacing 60 (same as RoutingTestHelpers native pools)
        poolKey = PoolKey({
            currency0: currency0,
            currency1: currency1,
            fee: 3000,
            tickSpacing: 60,
            hooks: IHooks(address(0))
        });
        poolId = poolKey.toId();
        manager.initialize(poolKey, SQRT_PRICE_1_1);

        vm.deal(address(this), type(uint256).max);
        // Seed liquidity so DONATE / swaps can run (production Pool.donate invariant).
        weth.deposit{value: 200 ether}();
        weth.approve(address(liquidityRouter), type(uint256).max);
        liquidityRouter.modifyLiquidity{value: 200 ether}(
            poolKey, ModifyLiquidityParams(-887220, 887220, 200 ether, 0), bytes("")
        );
    }

    /// @notice Encode (bytes actions, bytes[] params) for router.unlock(unlockData).
    function _encodeUnlock(bytes memory actions, bytes[] memory params) internal pure returns (bytes memory) {
        return V4RouterEncoder.encodeUnlock(actions, params);
    }

    /// @notice DONATE(0, AMOUNT WETH) then WRAP(OPEN_DELTA): wrap msg.value ETH→WETH and settle WETH debt.
    function test_unlock_donateThenWrap() public {
        uint256 managerWethBefore = weth.balanceOf(address(manager));

        bytes memory actions = bytes(hex"0a15"); // DONATE, WRAP
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, uint256(0), AMOUNT, bytes(""));
        params[1] = V4RouterEncoder.encodeWrapParams(ActionConstants.OPEN_DELTA);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertEq(
            weth.balanceOf(address(manager)) - managerWethBefore,
            AMOUNT,
            "manager should receive donated WETH"
        );
    }

    /// @notice WRAP with explicit amount after DONATE creates matching WETH debt.
    function test_unlock_wrapExplicitAmount() public {
        uint256 managerWethBefore = weth.balanceOf(address(manager));

        bytes memory actions = bytes(hex"0a15");
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, uint256(0), AMOUNT, bytes(""));
        params[1] = V4RouterEncoder.encodeWrapParams(AMOUNT);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertEq(weth.balanceOf(address(manager)) - managerWethBefore, AMOUNT);
    }

    /// @notice UNWRAP: DONATE native creates ETH debt; router WETH is unwrapped and settled to PoolManager.
    /// @dev Mirrors PositionManager unwrap+settle: OPEN_DELTA maps to full native debt; _handleUnwrap settles ETH.
    function test_unlock_unwrap() public {
        weth.deposit{value: AMOUNT}();
        weth.transfer(address(router), AMOUNT);

        uint256 managerEthBefore = address(manager).balance;
        uint256 routerWethBefore = weth.balanceOf(address(router));

        // DONATE(native, AMOUNT, 0) → ETH debt; UNWRAP(OPEN_DELTA) → unwrap WETH and settle native.
        bytes memory actions = bytes(hex"0a16"); // DONATE, UNWRAP
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, AMOUNT, uint256(0), bytes(""));
        params[1] = V4RouterEncoder.encodeUnwrapParams(ActionConstants.OPEN_DELTA);

        router.unlock(_encodeUnlock(actions, params));

        assertEq(address(manager).balance - managerEthBefore, AMOUNT, "manager should receive donated ETH");
        assertEq(routerWethBefore - weth.balanceOf(address(router)), AMOUNT, "router WETH should be unwrapped");
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency0), 0);
    }

    /// @notice CLEAR_OR_TAKE clear path: swap leaves WETH credit; amountMax >= credit forfeits it (no take).
    function test_unlock_clearOrTake_clearsCredit() public {
        uint256 userWethBefore = weth.balanceOf(address(this));

        // SWAP_EXACT_IN_SINGLE (ETH→WETH) → SETTLE native debt → CLEAR_OR_TAKE WETH credit
        bytes memory actions = bytes(hex"060b13");
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: poolKey,
                zeroForOne: true,
                amountIn: uint128(AMOUNT),
                amountOutMinimum: 0,
                hookData: bytes("")
            })
        );
        params[1] = abi.encode(currency0, ActionConstants.OPEN_DELTA, true);
        params[2] = V4RouterEncoder.encodeClearOrTakeParams(currency1, type(uint256).max);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertEq(weth.balanceOf(address(this)), userWethBefore, "cleared credit must not be taken to user");
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency1), 0);
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency0), 0);
    }

    /// @notice CLEAR_OR_TAKE take path: credit > amountMax → take full credit to msgSender (locker).
    function test_unlock_clearOrTake_takesWhenAboveMax() public {
        uint256 userWethBefore = weth.balanceOf(address(this));

        bytes memory actions = bytes(hex"060b13");
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(
            IV4Router.ExactInputSingleParams({
                poolKey: poolKey,
                zeroForOne: true,
                amountIn: uint128(AMOUNT),
                amountOutMinimum: 0,
                hookData: bytes("")
            })
        );
        params[1] = abi.encode(currency0, ActionConstants.OPEN_DELTA, true);
        // amountMax = 0 → any positive credit is taken to the locker
        params[2] = V4RouterEncoder.encodeClearOrTakeParams(currency1, 0);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertGt(weth.balanceOf(address(this)), userWethBefore, "user should receive taken WETH");
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency1), 0);
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency0), 0);
    }

    /// @notice Encode helpers produce valid unlockData.
    function test_encodeUnlockWrap() public view {
        bytes memory data = V4RouterEncoder.encodeUnlockWrap(AMOUNT);
        (bytes memory actions, bytes[] memory params) = abi.decode(data, (bytes, bytes[]));
        assertEq(actions.length, 1);
        assertEq(uint8(actions[0]), Actions.WRAP);
        assertEq(params.length, 1);
        assertEq(abi.decode(params[0], (uint256)), AMOUNT);
    }

    function test_encodeUnlockUnwrap() public view {
        bytes memory data = V4RouterEncoder.encodeUnlockUnwrap(AMOUNT);
        (bytes memory actions, bytes[] memory params) = abi.decode(data, (bytes, bytes[]));
        assertEq(actions.length, 1);
        assertEq(uint8(actions[0]), Actions.UNWRAP);
        assertEq(abi.decode(params[0], (uint256)), AMOUNT);
    }

    function test_encodeUnlockClearOrTake() public view {
        bytes memory data = V4RouterEncoder.encodeUnlockClearOrTake(currency1, AMOUNT);
        (bytes memory actions, bytes[] memory params) = abi.decode(data, (bytes, bytes[]));
        assertEq(actions.length, 1);
        assertEq(uint8(actions[0]), Actions.CLEAR_OR_TAKE);
        (Currency c, uint256 max) = abi.decode(params[0], (Currency, uint256));
        assertEq(Currency.unwrap(c), address(weth));
        assertEq(max, AMOUNT);
    }
}
