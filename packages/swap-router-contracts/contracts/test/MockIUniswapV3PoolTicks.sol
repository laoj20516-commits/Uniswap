// SPDX-License-Identifier: GPL-2.0-or-later
pragma solidity =0.7.6;

/// @dev Minimal pool double for PoolTicksCounter tests (replaces ethereum-waffle mock).
contract MockIUniswapV3PoolTicks {
    int24 public tickSpacing;

    mapping(int16 => uint256) private tickBitmap_;

    function setTickSpacing(int24 _tickSpacing) external {
        tickSpacing = _tickSpacing;
    }

    function setTickBitmap(int16 word, uint256 value) external {
        tickBitmap_[word] = value;
    }

    function tickBitmap(int16 word) external view returns (uint256) {
        return tickBitmap_[word];
    }
}
