// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {SyncNodeFactory} from "../../contracts/factory/SyncNodeFactory.sol";
import {SyncAccountFactory} from "../../contracts/account/SyncAccountFactory.sol";

interface Vm {
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function expectEmit(bool, bool, bool, bool) external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
    function signP256(uint256 privateKey, bytes32 digest) external pure returns (bytes32 r, bytes32 s);
    function publicKeyP256(uint256 privateKey) external pure returns (uint256 qx, uint256 qy);
    function getCode(string calldata) external returns (bytes memory);
    function load(address, bytes32) external view returns (bytes32);
    function deal(address, uint256) external;
    function etch(address, bytes calldata) external;
}

/// @dev Foundry executes EVM, whose CREATE2 hashes 0xff; TVM hashes 0x41 (TIP-26). This harness swaps
///      only the prefix so factory flows can run under Foundry. Production deployments use SyncNodeFactory.
contract EvmCreate2SyncNodeFactory is SyncNodeFactory {
    constructor(address impl, address admin, address upgrader) SyncNodeFactory(impl, admin, upgrader) {}

    function _computeSpenderAddress(bytes32 salt, bytes32 initCodeHash) internal view override returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initCodeHash)))));
    }
}

/// @dev Same 0xff CREATE2 prefix swap for SyncAccountFactory; production uses the TIP-26 0x41 factory.
contract EvmCreate2SyncAccountFactory is SyncAccountFactory {
    function _computeAddress(bytes32 salt, bytes32 initCodeHash) internal view override returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initCodeHash)))));
    }
}

contract MockTRC20 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function _move(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external virtual returns (bool) {
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external virtual returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        _move(from, to, amount);
        return true;
    }
}

/// @dev Models TRON USDT (TR7NHq…): transfer moves funds but returns false; transferFrom returns true.
contract TronUsdtLike is MockTRC20 {
    function transfer(address to, uint256 amount) external override returns (bool) {
        _move(msg.sender, to, amount);
        return false;
    }
}

/// @dev Returns false without moving funds on both transfer paths.
contract FalseToken is MockTRC20 {
    function transfer(address, uint256) external pure override returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure override returns (bool) {
        return false;
    }
}

abstract contract TestBase {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function assertTrue(bool ok, string memory reason) internal pure {
        require(ok, reason);
    }

    function assertEq(uint256 a, uint256 b, string memory reason) internal pure {
        require(a == b, reason);
    }

    function assertEq(address a, address b, string memory reason) internal pure {
        require(a == b, reason);
    }

    function assertEq(bytes32 a, bytes32 b, string memory reason) internal pure {
        require(a == b, reason);
    }

    function assertEq(string memory a, string memory b, string memory reason) internal pure {
        require(keccak256(bytes(a)) == keccak256(bytes(b)), reason);
    }

    function err(string memory reason) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("Error(string)", reason);
    }

    function deployPermit2() internal returns (address deployed) {
        bytes memory code = vm.getCode("test/fixtures/Permit2.evm.json");
        assembly {
            deployed := create(0, add(code, 32), mload(code))
        }
        require(deployed != address(0), "permit2 deploy");
    }
}
