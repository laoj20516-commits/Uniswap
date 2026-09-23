// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import {Test} from 'forge-std/Test.sol';
import {IPermit2} from 'permit2/src/interfaces/IPermit2.sol';
import {ERC20} from 'solmate/src/tokens/ERC20.sol';
import {IUniswapV3Factory} from '@laotl5342/v3-core/contracts/interfaces/IUniswapV3Factory.sol';
import {UniversalRouter} from '../../contracts/UniversalRouter.sol';
import {V3SwapRouter} from '../../contracts/modules/uniswap/v3/V3SwapRouter.sol';
import {ActionConstants} from '@uniswap/v4-periphery/src/libraries/ActionConstants.sol';
import {Commands} from '../../contracts/libraries/Commands.sol';
import {RouterParameters} from '../../contracts/types/RouterParameters.sol';
import {SameTxRouterHarness} from './SameTxRouterHarness.sol';

/// @notice Mainnet-fork integration tests for V3 exact-out + MaxInputAmount (EIP-1153) cleanup.
abstract contract UniswapV3Test is Test {
    address internal constant RECIPIENT = address(10);
    uint256 internal constant BALANCE = 100_000 ether;

    IUniswapV3Factory internal constant V3_FACTORY =
        IUniswapV3Factory(0x1F98431c8aD98523631AE4a59f267346ea31F984);
    bytes32 internal constant V3_POOL_INIT_CODE_HASH =
        0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54;

    IPermit2 internal constant PERMIT2 = IPermit2(0x000000000022D473030F116dDEE9F6B43aC78BA3);
    ERC20 internal constant WETH9 = ERC20(0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2);

    address internal constant FROM = address(1234);

    UniversalRouter internal router;
    SameTxRouterHarness internal harness;

    function tokenIn() internal pure virtual returns (address);
    function tokenOut() internal pure virtual returns (address);
    function v3Fee() internal pure virtual returns (uint24);

    function setUp() public virtual {
        string memory forkUrl = vm.envOr('FORK_URL', string(''));
        if (bytes(forkUrl).length > 0) {
            vm.createSelectFork(forkUrl, 24_661_102);
        } else {
            vm.createSelectFork(vm.rpcUrl('mainnet'), 24_661_102);
        }

        RouterParameters memory params = RouterParameters({
            permit2: address(PERMIT2),
            weth9: address(WETH9),
            v2Factory: address(0),
            v3Factory: address(V3_FACTORY),
            pairInitCodeHash: bytes32(0),
            poolInitCodeHash: V3_POOL_INIT_CODE_HASH,
            v4PoolManager: address(0),
            permissionsAdapterFactory: address(0),
            v3NFTPositionManager: address(0),
            v4PositionManager: address(0),
            spokePool: address(0)
        });
        router = new UniversalRouter(params);
        harness = new SameTxRouterHarness();

        vm.startPrank(FROM);
        deal(FROM, BALANCE);
        deal(tokenIn(), FROM, BALANCE);
        deal(tokenOut(), FROM, BALANCE);
        ERC20(tokenIn()).approve(address(PERMIT2), type(uint256).max);
        ERC20(tokenOut()).approve(address(PERMIT2), type(uint256).max);
        PERMIT2.approve(tokenIn(), address(router), type(uint160).max, type(uint48).max);
        PERMIT2.approve(tokenOut(), address(router), type(uint160).max, type(uint48).max);
        vm.stopPrank();

        // SameTxRouterHarness calls router.execute — so msgSender()/payer is the harness, not FROM.
        deal(tokenIn(), address(harness), BALANCE);
        deal(tokenOut(), address(harness), BALANCE);
        vm.startPrank(address(harness));
        ERC20(tokenIn()).approve(address(PERMIT2), type(uint256).max);
        ERC20(tokenOut()).approve(address(PERMIT2), type(uint256).max);
        PERMIT2.approve(tokenIn(), address(router), type(uint160).max, type(uint48).max);
        PERMIT2.approve(tokenOut(), address(router), type(uint160).max, type(uint48).max);
        vm.stopPrank();
    }

    function encodeV3Path(address tokenA, uint24 fee, address tokenB) internal pure returns (bytes memory) {
        return abi.encodePacked(tokenA, fee, tokenB);
    }

    /// @dev Exact-out path is reverse of token flow (matches `encodePathExactOutput` in TS tests).
    function pathExactOut() internal pure returns (bytes memory) {
        return encodeV3Path(tokenOut(), v3Fee(), tokenIn());
    }

    function pathExactIn() internal pure returns (bytes memory) {
        return encodeV3Path(tokenIn(), v3Fee(), tokenOut());
    }

    function _executeV3ExactOut(uint256 amountOut, uint256 amountInMax) internal {
        bytes memory commands = abi.encodePacked(bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(ActionConstants.MSG_SENDER, amountOut, amountInMax, pathExactOut(), true, new uint256[](0));
        vm.prank(FROM);
        router.execute(commands, inputs);
    }

    function _executeV3ExactIn(uint256 amountIn, uint256 amountOutMin) internal {
        bytes memory commands = abi.encodePacked(bytes1(uint8(Commands.V3_SWAP_EXACT_IN)));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(ActionConstants.MSG_SENDER, amountIn, amountOutMin, pathExactIn(), true, new uint256[](0));
        vm.prank(FROM);
        router.execute(commands, inputs);
    }

    /// @dev Top-level `EXECUTE_SUB_PLAN` input: `abi.encode(subCommands, subInputs)`.
    function _encodeExecuteSubPlan(bytes memory subCommands, bytes[] memory subInputs)
        internal
        pure
        returns (bytes memory topLevelInput)
    {
        topLevelInput = abi.encode(subCommands, subInputs);
    }

    function _executeSubPlan(bytes memory subCommands, bytes[] memory subInputs) internal {
        bytes memory commands = abi.encodePacked(bytes1(uint8(Commands.EXECUTE_SUB_PLAN)));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = _encodeExecuteSubPlan(subCommands, subInputs);
        vm.prank(FROM);
        router.execute(commands, inputs);
    }

    function test_v3ExactOut_succeedsAndReceivesTokenOut() public {
        uint256 amountOut = 1 ether;
        uint256 wethBefore = ERC20(tokenIn()).balanceOf(FROM);
        uint256 daiBefore = ERC20(tokenOut()).balanceOf(FROM);

        _executeV3ExactOut(amountOut, 5000 ether);

        assertGe(ERC20(tokenOut()).balanceOf(FROM), daiBefore + amountOut);
        assertLt(ERC20(tokenIn()).balanceOf(FROM), wethBefore);
    }

    function test_multiCommand_sameTx_exactOutThenExactIn() public {
        uint256 amountOut = 1 ether;
        uint256 amountIn = 0.5 ether;

        bytes memory commands = abi.encodePacked(
            bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)), bytes1(uint8(Commands.V3_SWAP_EXACT_IN))
        );
        bytes[] memory inputs = new bytes[](2);
        inputs[0] = abi.encode(ActionConstants.MSG_SENDER, amountOut, 5000 ether, pathExactOut(), true, new uint256[](0));
        inputs[1] = abi.encode(ActionConstants.MSG_SENDER, amountIn, 0, pathExactIn(), true, new uint256[](0));

        uint256 outBefore = ERC20(tokenOut()).balanceOf(FROM);
        vm.prank(FROM);
        router.execute(commands, inputs);

        // Net: +1 DAI from exact-out, then -0.5 WETH swapped via exact-in (DAI balance may dip but tx must succeed).
        assertGe(ERC20(tokenOut()).balanceOf(FROM), outBefore);
        assertLt(ERC20(tokenIn()).balanceOf(FROM), BALANCE);
    }

    /// @dev Mirrors UniswapMixed `Batch reverts` sub-plan shape: V3 trade to `ADDRESS_THIS`, then `SWEEP` to `MSG_SENDER`.
    /// Wrapped in `EXECUTE_SUB_PLAN` (nested `execute`) so MaxInputAmount transient cleanup runs through self-call.
    function test_executeSubPlan_v3ExactOutThenSweep() public {
        uint256 amountOut = 1 ether;

        bytes memory subCommands = abi.encodePacked(
            bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)), bytes1(uint8(Commands.SWEEP))
        );
        bytes[] memory subInputs = new bytes[](2);
        subInputs[0] = abi.encode(ActionConstants.ADDRESS_THIS, amountOut, 5000 ether, pathExactOut(), true, new uint256[](0));
        subInputs[1] = abi.encode(tokenOut(), ActionConstants.MSG_SENDER, amountOut);

        uint256 outBefore = ERC20(tokenOut()).balanceOf(FROM);
        uint256 wethBefore = ERC20(tokenIn()).balanceOf(FROM);

        _executeSubPlan(subCommands, subInputs);

        assertGe(ERC20(tokenOut()).balanceOf(FROM), outBefore + amountOut);
        assertLt(ERC20(tokenIn()).balanceOf(FROM), wethBefore);
        assertEq(ERC20(tokenOut()).balanceOf(address(router)), 0);
    }

    /// @dev First `execute` reverts (max input too low → `V3TooMuchRequested`); second succeeds in the same tx.
    function test_sameTx_failedExactOutThenSuccessfulExactOut_clearsStaleMaxInput() public {
        uint256 amountOut = 1 ether;

        bytes memory failCommands = abi.encodePacked(bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)));
        bytes[] memory failInputs = new bytes[](1);
        failInputs[0] = abi.encode(ActionConstants.MSG_SENDER, amountOut, 1, pathExactOut(), true, new uint256[](0));

        bytes memory okCommands = abi.encodePacked(bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)));
        bytes[] memory okInputs = new bytes[](1);
        okInputs[0] = abi.encode(ActionConstants.MSG_SENDER, amountOut, 5000 ether, pathExactOut(), true, new uint256[](0));

        uint256 outBefore = ERC20(tokenOut()).balanceOf(address(harness));
        // Harness is msg.sender to router (and thus the Permit2 payer); no need to prank FROM.
        harness.executeTwice(router, failCommands, failInputs, okCommands, okInputs);

        assertGe(ERC20(tokenOut()).balanceOf(address(harness)), outBefore + amountOut);
    }

    function test_sameTx_revertsWhenExactOutExceedsMaxInputInSameExecute() public {
        bytes memory commands = abi.encodePacked(bytes1(uint8(Commands.V3_SWAP_EXACT_OUT)));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(ActionConstants.MSG_SENDER, 1 ether, 1, pathExactOut(), true, new uint256[](0));

        vm.prank(FROM);
        vm.expectRevert(V3SwapRouter.V3TooMuchRequested.selector);
        router.execute(commands, inputs);
    }
}
