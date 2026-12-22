// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

/// @dev ERC20 that optionally reenters a target during transfer/transferFrom.
contract ReentrantToken is ERC20 {
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackBlocked;

    constructor() ERC20("Reentrant", "REENT") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target, bytes calldata data) external {
        callbackTarget = target;
        callbackData = data;
        callbackBlocked = false;
    }

    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        _maybeCallback();
        return super.transferFrom(from, to, amount);
    }

    function transfer(address to, uint256 amount) public override returns (bool) {
        _maybeCallback();
        return super.transfer(to, amount);
    }

    function _maybeCallback() private {
        if (callbackTarget == address(0)) return;
        address target = callbackTarget;
        bytes memory data = callbackData;
        callbackTarget = address(0);
        delete callbackData;
        (bool ok, ) = target.call(data);
        callbackBlocked = !ok;
    }
}

/// @dev UUPS target that reenters the factory during upgradeToAndCall data.
contract ReentrantUpgradeMock is UUPSUpgradeable {
    address private _ops;
    uint256 private _maxBatchSize;
    address private _factory;

    function succeed() external {}

    function reenter(address target, bytes calldata data) external {
        (bool ok, ) = target.call(data);
        require(!ok, "reentrancy guard should block");
    }

    function _authorizeUpgrade(address) internal view override {
        require(msg.sender == _factory, "not factory");
    }
}

/// @dev UUPS impl that tries to reenter createSpender from initialize.
contract ReentrantInitLogic is Initializable, UUPSUpgradeable, OwnableUpgradeable {
    address public ops;
    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    address public immutable permit2 = address(0);
    uint256 public maxBatchSize;
    address public factory;

    function initialize(address owner_, address factory_) public initializer {
        require(factory_ != address(0), "Factory=0");
        __Ownable_init(owner_);
        ops = owner_;
        maxBatchSize = 50;
        factory = factory_;
        (bool ok, ) = factory_.call(
            abi.encodeWithSignature("createSpender(address)", owner_)
        );
        require(!ok, "createSpender reentrancy should fail");
    }

    function _authorizeUpgrade(address) internal view override {
        require(msg.sender == factory, "not factory");
    }

    receive() external payable {}
}
