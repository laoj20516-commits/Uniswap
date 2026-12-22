// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// Pull OZ TimelockController into the compilation unit so its artifact/typings are
// generated for tests and deployment scripts. Not inherited anywhere.
// solhint-disable-next-line no-unused-import
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
