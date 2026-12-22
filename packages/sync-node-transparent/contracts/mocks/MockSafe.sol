// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/**
 * @title MockSafe
 * @notice Minimal M-of-N multisig used ONLY in tests to stand in for a Gnosis Safe 2/3.
 *
 * It is intentionally tiny: owners `approve` a (to, value, data, nonce) call; once the
 * confirmation count reaches `threshold` the call is executed atomically and the inner
 * revert reason (e.g. TimelockController errors) bubbles up unchanged.
 *
 * Not for production. Real deployments use an audited Gnosis Safe.
 */
contract MockSafe {
    address[] public owners;
    uint256 public immutable threshold;

    mapping(address => bool) public isOwner;
    mapping(bytes32 => mapping(address => bool)) public confirmedBy;
    mapping(bytes32 => uint256) public confirmations;
    mapping(bytes32 => bool) public executed;

    error NotOwner();
    error AlreadyExecuted();
    error InvalidThreshold();

    event Executed(bytes32 indexed txHash, address indexed to, bytes data);

    constructor(address[] memory initialOwners, uint256 initialThreshold) {
        if (initialThreshold == 0 || initialThreshold > initialOwners.length) {
            revert InvalidThreshold();
        }
        for (uint256 i = 0; i < initialOwners.length; i++) {
            address o = initialOwners[i];
            require(o != address(0) && !isOwner[o], "bad owner");
            isOwner[o] = true;
            owners.push(o);
        }
        threshold = initialThreshold;
    }

    receive() external payable {}

    function txHashOf(address to, uint256 value, bytes calldata data, uint256 nonce) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), to, value, keccak256(data), nonce));
    }

    /**
     * @notice Confirm a call as an owner. When confirmations reach `threshold`, execute it.
     * @return didExecute true if this confirmation triggered execution.
     */
    function approve(
        address to,
        uint256 value,
        bytes calldata data,
        uint256 nonce
    ) external returns (bool didExecute) {
        if (!isOwner[msg.sender]) revert NotOwner();

        bytes32 h = txHashOf(to, value, data, nonce);
        if (executed[h]) revert AlreadyExecuted();

        if (!confirmedBy[h][msg.sender]) {
            confirmedBy[h][msg.sender] = true;
            confirmations[h] += 1;
        }

        if (confirmations[h] >= threshold) {
            executed[h] = true;
            (bool ok, bytes memory ret) = to.call{value: value}(data);
            if (!ok) {
                assembly {
                    revert(add(ret, 0x20), mload(ret))
                }
            }
            emit Executed(h, to, data);
            return true;
        }
        return false;
    }

    function ownerCount() external view returns (uint256) {
        return owners.length;
    }
}
