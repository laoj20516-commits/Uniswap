// SPDX-License-Identifier: UNLICENSED
pragma solidity =0.7.6;

import '../libraries/UniswapV2Library.sol';

contract UniswapV2LibraryTest {
    function pairFor(
        address factory,
        address tokenA,
        address tokenB
    ) external pure returns (address) {
        return UniswapV2Library.pairFor(factory, tokenA, tokenB);
    }
}
