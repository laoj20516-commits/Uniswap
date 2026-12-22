// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

// Pulls the unmodified OpenZeppelin TRON TimelockController into the Foundry and TVM builds.
// Proposer/executor is the TRON native 2/3 permission account; delays are seconds (block.timestamp).
import {TimelockController} from "@openzeppelin/tron-contracts/governance/TimelockController.sol";
