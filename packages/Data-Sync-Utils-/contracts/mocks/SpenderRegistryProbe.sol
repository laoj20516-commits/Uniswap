// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

interface ISpenderRegistryView {
    function isRegistered(address spender) external view returns (bool);
    function proxyToOps(address spender) external view returns (address);
}

/// @dev Test-only node template that records the factory registry as seen from inside its
///      initializer, or fails initialization when constructed with revertOnInit = true.
contract SpenderRegistryProbe is Initializable, UUPSUpgradeable {
    bool private immutable REVERT_ON_INIT;

    address public factory;
    bool public registeredDuringInit;
    address public opsDuringInit;

    constructor(bool revertOnInit) {
        REVERT_ON_INIT = revertOnInit;
        _disableInitializers();
    }

    function initialize(address, address factory_) external initializer {
        require(!REVERT_ON_INIT, "Probe init failed");
        factory = factory_;
        registeredDuringInit = ISpenderRegistryView(factory_).isRegistered(address(this));
        opsDuringInit = ISpenderRegistryView(factory_).proxyToOps(address(this));
    }

    function _authorizeUpgrade(address) internal view override {
        require(msg.sender == factory, "not factory");
    }
}
