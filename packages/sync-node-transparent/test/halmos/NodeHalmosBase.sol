// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SymTest} from "halmos-cheatcodes/SymTest.sol";

import {NodeFixture} from "../shared/NodeFixture.sol";

/// @notice Halmos proofs share the Foundry tests' deployment (test/shared/NodeFixture.sol) and add
///         the `svm` symbolic cheatcodes.
abstract contract NodeHalmosBase is SymTest, NodeFixture {}
