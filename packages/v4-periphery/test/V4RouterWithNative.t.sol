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
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Constants} from "@uniswap/v4-core/test/utils/Constants.sol";
import {TransientStateLibrary} from "@uniswap/v4-core/src/libraries/TransientStateLibrary.sol";

import {WETH} from "solmate/src/tokens/WETH.sol";
import {IWETH9} from "../src/interfaces/external/IWETH9.sol";

import {V4RouterWithNative} from "../src/V4RouterWithNative.sol";
import {V4RouterEncoder} from "../src/libraries/V4RouterEncoder.sol";
import {Actions} from "../src/libraries/Actions.sol";
import {ActionConstants} from "../src/libraries/ActionConstants.sol";

/// @notice Tests for V4RouterWithNative: unlock(unlockData) with WRAP, UNWRAP, CLEAR_OR_TAKE.
contract V4RouterWithNativeTest is Test {
    using LPFeeLibrary for uint24;

    IPoolManager manager;
    WETH weth;
    V4RouterWithNative router;

    Currency currency0;
    Currency currency1;
    PoolKey poolKey;
    PoolId poolId;

    uint160 constant SQRT_PRICE_1_1 = Constants.SQRT_PRICE_1_1;
    uint256 constant AMOUNT = 1e18;

    function setUp() public {
        manager = new PoolManager(address(this));
        weth = new WETH();
        router = new V4RouterWithNative(manager, IWETH9(address(weth)));

        currency0 = CurrencyLibrary.ADDRESS_ZERO;
        currency1 = Currency.wrap(address(weth));

        poolKey = PoolKey({
            currency0: currency0,
            currency1: currency1,
            fee: 3000,
            tickSpacing: int24(3000 / 100 * 2),
            hooks: IHooks(address(0))
        });
        poolId = poolKey.toId();
        manager.initialize(poolKey, SQRT_PRICE_1_1);

        vm.deal(address(this), type(uint256).max);
    }

    /// @notice Encode (bytes actions, bytes[] params) for router.unlock(unlockData).
    function _encodeUnlock(bytes memory actions, bytes[] memory params) internal pure returns (bytes memory) {
        return V4RouterEncoder.encodeUnlock(actions, params);
    }

    /// @notice DONATE(0, 1e18 WETH) then WRAP(OPEN_DELTA): router pays WETH from balance, then wraps ETH and settles.
    function test_unlock_donateThenWrap() public {
        weth.deposit{value: AMOUNT}();
        weth.transfer(address(router), AMOUNT);

        bytes memory actions = bytes(hex"0a15"); // DONATE, WRAP
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, uint256(0), AMOUNT, bytes(""));
        params[1] = V4RouterEncoder.encodeWrapParams(ActionConstants.OPEN_DELTA);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertEq(weth.balanceOf(address(manager)), AMOUNT, "manager should hold donated WETH");
    }

    /// @notice Single WRAP with explicit amount: only works if router has WETH debt; here we create debt via DONATE first.
    function test_unlock_wrapExplicitAmount() public {
        weth.deposit{value: AMOUNT}();
        weth.transfer(address(router), AMOUNT);

        bytes memory actions = bytes(hex"0a15");
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, uint256(0), AMOUNT, bytes(""));
        params[1] = V4RouterEncoder.encodeWrapParams(AMOUNT);

        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));

        assertEq(weth.balanceOf(address(manager)), AMOUNT);
    }

    /// @notice UNWRAP: router must have WETH and a native debt; we create debt via DONATE then TAKE to this, then UNWRAP.
    function test_unlock_unwrap() public {
        weth.deposit{value: AMOUNT}();
        weth.transfer(address(router), AMOUNT);

        // DONATE(native, 1e18, 0) -> router pays 1e18 native to pool; TAKE(native, this, 1e18) -> pool sends 1e18 to this; UNWRAP(OPEN_DELTA) -> router settles native debt.
        bytes memory actions = bytes(hex"0a0e16"); // DONATE, TAKE, UNWRAP
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(poolKey, AMOUNT, uint256(0), bytes(""));
        params[1] = abi.encode(currency0, address(this), AMOUNT);
        params[2] = V4RouterEncoder.encodeUnwrapParams(ActionConstants.OPEN_DELTA);

        uint256 balBefore = address(this).balance;
        router.unlock{value: AMOUNT}(_encodeUnlock(actions, params));
        assertEq(address(this).balance - balBefore, AMOUNT, "caller should receive unwrapped ETH");
    }

    /// @notice CLEAR_OR_TAKE: donate WETH to pool, then TAKE to router (creates credit), then CLEAR_OR_TAKE clears it.
    function test_unlock_clearOrTake() public {
        weth.deposit{value: AMOUNT}();
        weth.transfer(address(router), AMOUNT);

        // First unlock: DONATE so pool has WETH.
        router.unlock(_encodeUnlock(bytes(hex"0a"), _toParams(abi.encode(poolKey, uint256(0), AMOUNT, bytes("")))));

        // Second unlock: TAKE(WETH, router, AMOUNT) then CLEAR_OR_TAKE(WETH, AMOUNT).
        bytes memory actions = bytes(hex"0e13");
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(currency1, address(router), AMOUNT);
        params[1] = V4RouterEncoder.encodeClearOrTakeParams(currency1, AMOUNT);

        router.unlock(_encodeUnlock(actions, params));

        assertEq(weth.balanceOf(address(router)), AMOUNT, "router should have received WETH");
        assertEq(TransientStateLibrary.currencyDelta(manager, address(router), currency1), 0, "delta should be cleared");
    }

    function _toParams(bytes memory p) internal pure returns (bytes[] memory) {
        bytes[] memory params = new bytes[](1);
        params[0] = p;
        return params;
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
        assertEq(uint8(actions[0]), Actions.UNWRAP);
        assertEq(abi.decode(params[0], (uint256)), AMOUNT);
    }

    function test_encodeUnlockClearOrTake() public view {
        bytes memory data = V4RouterEncoder.encodeUnlockClearOrTake(currency1, AMOUNT);
        (bytes memory actions, bytes[] memory params) = abi.decode(data, (bytes, bytes[]));
        assertEq(uint8(actions[0]), Actions.CLEAR_OR_TAKE);
        (Currency c, uint256 max) = abi.decode(params[0], (Currency, uint256));
        assertEq(Currency.unwrap(c), address(weth));
        assertEq(max, AMOUNT);
    }
}
