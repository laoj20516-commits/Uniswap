// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";

import {EmptyLogic} from "../logic/EmptyLogic.sol";

/**
 * @title SyncNodeFactory
 * @notice OpenZeppelin 5.x TransparentUpgradeableProxy node factory.
 *
 * Factory responsibilities:
 * - create node proxies
 * - initialize node ownership
 * - maintain proxy registry
 * - governance-controlled node creation
 *
 * Factory deliberately does NOT:
 * - upgrade proxies
 * - own ProxyAdmin
 * - expose a second upgrade path
 * - process user assets
 *
 * IMPORTANT:
 * OZ 5.x TransparentUpgradeableProxy creates an associated ProxyAdmin during
 * construction. `proxyAdminOwner` is the initial OWNER of that ProxyAdmin,
 * NOT the ProxyAdmin contract address itself.
 */
contract SyncNodeFactory is AccessControl, ReentrancyGuard {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    address public immutable implementation;
    address public immutable proxyAdminOwner;

    address[] private _allSpenders;

    mapping(address => address) public userToSpender;
    mapping(address => bool) private _registeredSpender;

    event SpenderCreated(address indexed owner, address indexed spender, address indexed proxyAdminOwner);

    error InvalidImplementation();
    error InvalidOwner();
    error InvalidAdmin();
    error InvalidProxyAdminOwner();
    error UserAlreadyHasSpender();
    error InvalidRange();

    constructor(address initialImplementation, address initialAdmin, address initialProxyAdminOwner) {
        if (initialImplementation == address(0) || initialImplementation.code.length == 0) {
            revert InvalidImplementation();
        }

        if (initialAdmin == address(0)) {
            revert InvalidAdmin();
        }

        if (initialProxyAdminOwner == address(0)) {
            revert InvalidProxyAdminOwner();
        }

        implementation = initialImplementation;
        proxyAdminOwner = initialProxyAdminOwner;

        // Fresh state: _grantRole always returns true here.
        // aderyn-ignore-next-line(unchecked-return)
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        // aderyn-ignore-next-line(unchecked-return)
        _grantRole(ADMIN_ROLE, initialAdmin);
    }

    function createSpender() external nonReentrant returns (address proxy) {
        proxy = _createSpender(msg.sender);
    }

    function createSpenderFor(address nodeOwner) external nonReentrant onlyRole(ADMIN_ROLE) returns (address proxy) {
        proxy = _createSpender(nodeOwner);
    }

    function _createSpender(address nodeOwner) private returns (address proxy) {
        if (nodeOwner == address(0)) {
            revert InvalidOwner();
        }

        if (userToSpender[nodeOwner] != address(0)) {
            revert UserAlreadyHasSpender();
        }

        bytes memory initData = abi.encodeCall(EmptyLogic.initialize, (nodeOwner));

        TransparentUpgradeableProxy newProxy = new TransparentUpgradeableProxy(
            implementation,
            proxyAdminOwner,
            initData
        );

        proxy = address(newProxy);

        _allSpenders.push(proxy);
        userToSpender[nodeOwner] = proxy;
        _registeredSpender[proxy] = true;

        emit SpenderCreated(nodeOwner, proxy, proxyAdminOwner);
    }

    function getSpenderCount() external view returns (uint256) {
        return _allSpenders.length;
    }

    function getSpenderAt(uint256 index) external view returns (address) {
        return _allSpenders[index];
    }

    function getSpenders(uint256 offset, uint256 limit) external view returns (address[] memory result) {
        uint256 length = _allSpenders.length;

        if (offset > length) {
            revert InvalidRange();
        }

        if (limit == 0 || offset == length) {
            return new address[](0);
        }

        uint256 remaining = length - offset;
        uint256 size = limit < remaining ? limit : remaining;

        result = new address[](size);

        for (uint256 i = 0; i < size; ) {
            result[i] = _allSpenders[offset + i];

            unchecked {
                ++i;
            }
        }
    }

    function isRegisteredSpender(address proxy) external view returns (bool) {
        return _registeredSpender[proxy];
    }

    function getSpender(address nodeOwner) external view returns (address) {
        return userToSpender[nodeOwner];
    }
}
