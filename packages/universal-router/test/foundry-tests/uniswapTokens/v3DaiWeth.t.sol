// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import {ERC20} from 'solmate/src/tokens/ERC20.sol';
import {UniswapV3Test} from '../UniswapV3.t.sol';

/// @notice WETH → DAI on mainnet V3 0.3% pool (fork).
contract V3DaiWeth is UniswapV3Test {
    ERC20 internal constant DAI = ERC20(0x6B175474E89094C44Da98b954EedeAC495271d0F);

    function tokenIn() internal pure override returns (address) {
        return address(WETH9);
    }

    function tokenOut() internal pure override returns (address) {
        return address(DAI);
    }

    function v3Fee() internal pure override returns (uint24) {
        return 3000;
    }
}
