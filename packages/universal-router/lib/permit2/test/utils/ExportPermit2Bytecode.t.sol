// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import {DeployPermit2Test} from "./DeployPermit2.t.sol";
import {Permit2} from "../../src/Permit2.sol";

/// @dev Used by scripts/sync-deploy-permit2-bytecode.js after compiler/lib changes.
/// Must mirror DeployPermit2Test deployment order so immutables match testDeployPermit2().
contract ExportPermit2Bytecode is DeployPermit2Test {
    function testExportPermit2Bytecode() public {
        Permit2 deployed = new Permit2();
        vm.writeFile(".permit2-deployed-bytecode.hex", _toHex(address(deployed).code));
    }

    function _toHex(bytes memory data) private pure returns (string memory result) {
        bytes memory alphabet = "0123456789abcdef";
        result = new string(2 + data.length * 2);
        bytes memory resultBytes = bytes(result);
        resultBytes[0] = "0";
        resultBytes[1] = "x";
        for (uint256 i = 0; i < data.length; i++) {
            resultBytes[2 + i * 2] = alphabet[uint8(data[i] >> 4)];
            resultBytes[3 + i * 2] = alphabet[uint8(data[i] & 0x0f)];
        }
    }
}
