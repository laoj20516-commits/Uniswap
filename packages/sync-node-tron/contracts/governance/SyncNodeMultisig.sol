// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

/// @title SyncNodeMultisig
/// @notice M-of-N multisig where every step (submit, confirm, revoke, execute) is an ordinary contract call
///         sent from a signer's own account. Wallets show a plain TriggerSmartContract; no account permission
///         update is ever needed. Intended as the Timelock proposer/executor/canceller.
/// @dev Owner-set or threshold changes go through the multisig itself (self-call) and start a new epoch:
///      confirmations given under an earlier epoch no longer count, so pending proposals must be re-confirmed
///      by the current owners.
contract SyncNodeMultisig {
    uint256 public constant MAX_OWNERS = 10;

    struct Proposal {
        address target;
        uint256 value;
        bytes data;
        bool executed;
    }

    address[] private _owners;
    mapping(address => bool) public isOwner;
    uint256 public threshold;
    uint256 public epoch;

    Proposal[] private _proposals;
    /// @dev proposal id => owner => epoch + 1 at confirmation time (0 = not confirmed).
    mapping(uint256 => mapping(address => uint256)) private _confirmedAt;

    event Submitted(uint256 indexed id, address indexed proposer, address indexed target, uint256 value, bytes data);
    event Confirmed(uint256 indexed id, address indexed owner);
    event Revoked(uint256 indexed id, address indexed owner);
    event Executed(uint256 indexed id, address indexed executor);
    event OwnerAdded(address indexed owner);
    event OwnerRemoved(address indexed owner);
    event ThresholdChanged(uint256 threshold);
    event Deposit(address indexed sender, uint256 value);

    error NotOwner(address account);
    error OnlySelf();
    error InvalidOwner(address owner);
    error DuplicateOwner(address owner);
    error InvalidThreshold(uint256 threshold, uint256 owners);
    error TooManyOwners(uint256 owners);
    error UnknownProposal(uint256 id);
    error AlreadyExecuted(uint256 id);
    error AlreadyConfirmed(uint256 id, address owner);
    error NotConfirmed(uint256 id, address owner);
    error InsufficientConfirmations(uint256 id, uint256 confirmations, uint256 threshold);
    error InvalidTarget(address target);

    modifier onlyOwner() {
        if (!isOwner[msg.sender]) revert NotOwner(msg.sender);
        _;
    }

    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelf();
        _;
    }

    modifier pending(uint256 id) {
        if (id >= _proposals.length) revert UnknownProposal(id);
        if (_proposals[id].executed) revert AlreadyExecuted(id);
        _;
    }

    constructor(address[] memory owners_, uint256 threshold_) {
        if (owners_.length > MAX_OWNERS) revert TooManyOwners(owners_.length);
        for (uint256 i = 0; i < owners_.length; ++i) {
            _addOwner(owners_[i]);
        }
        _setThreshold(threshold_);
    }

    receive() external payable {
        emit Deposit(msg.sender, msg.value);
    }

    // ---------------------------------------------------------------- proposals

    /// @notice Proposes a call and confirms it for the sender.
    function submit(address target, uint256 value, bytes calldata data) external onlyOwner returns (uint256 id) {
        if (target == address(0)) revert InvalidTarget(target);
        id = _proposals.length;
        _proposals.push(Proposal({target: target, value: value, data: data, executed: false}));
        emit Submitted(id, msg.sender, target, value, data);
        _confirm(id);
    }

    function confirm(uint256 id) external onlyOwner pending(id) {
        _confirm(id);
    }

    function revoke(uint256 id) external onlyOwner pending(id) {
        if (_confirmedAt[id][msg.sender] != epoch + 1) revert NotConfirmed(id, msg.sender);
        delete _confirmedAt[id][msg.sender];
        emit Revoked(id, msg.sender);
    }

    /// @notice Executes a proposal once current owners' confirmations reach the threshold.
    ///         A failing call reverts the whole transaction, so the proposal stays executable for a later retry.
    function execute(uint256 id) external onlyOwner pending(id) {
        uint256 count = confirmations(id);
        if (count < threshold) revert InsufficientConfirmations(id, count, threshold);
        Proposal storage p = _proposals[id];
        p.executed = true;
        (bool ok, bytes memory ret) = p.target.call{value: p.value}(p.data);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(ret, 0x20), mload(ret))
            }
        }
        emit Executed(id, msg.sender);
    }

    // ---------------------------------------------------------------- owner management (self-call only)

    function addOwner(address owner) external onlySelf {
        if (_owners.length >= MAX_OWNERS) revert TooManyOwners(_owners.length + 1);
        _addOwner(owner);
        _newEpoch();
    }

    function removeOwner(address owner) external onlySelf {
        if (!isOwner[owner]) revert InvalidOwner(owner);
        if (_owners.length - 1 < threshold) revert InvalidThreshold(threshold, _owners.length - 1);
        _removeOwner(owner);
        _newEpoch();
    }

    function replaceOwner(address oldOwner, address newOwner) external onlySelf {
        if (!isOwner[oldOwner]) revert InvalidOwner(oldOwner);
        _removeOwner(oldOwner);
        _addOwner(newOwner);
        _newEpoch();
    }

    function changeThreshold(uint256 threshold_) external onlySelf {
        _setThreshold(threshold_);
        _newEpoch();
    }

    // ---------------------------------------------------------------- views

    function getOwners() external view returns (address[] memory) {
        return _owners;
    }

    function proposalCount() external view returns (uint256) {
        return _proposals.length;
    }

    function getProposal(uint256 id)
        external
        view
        returns (address target, uint256 value, bytes memory data, bool executed, uint256 confirmationCount)
    {
        if (id >= _proposals.length) revert UnknownProposal(id);
        Proposal storage p = _proposals[id];
        return (p.target, p.value, p.data, p.executed, confirmations(id));
    }

    function isConfirmedBy(uint256 id, address owner) public view returns (bool) {
        return isOwner[owner] && _confirmedAt[id][owner] == epoch + 1;
    }

    /// @notice Confirmations from current owners given in the current epoch.
    function confirmations(uint256 id) public view returns (uint256 count) {
        for (uint256 i = 0; i < _owners.length; ++i) {
            if (_confirmedAt[id][_owners[i]] == epoch + 1) ++count;
        }
    }

    // ---------------------------------------------------------------- internals

    function _confirm(uint256 id) private {
        if (_confirmedAt[id][msg.sender] == epoch + 1) revert AlreadyConfirmed(id, msg.sender);
        _confirmedAt[id][msg.sender] = epoch + 1;
        emit Confirmed(id, msg.sender);
    }

    function _addOwner(address owner) private {
        if (owner == address(0) || owner == address(this)) revert InvalidOwner(owner);
        if (isOwner[owner]) revert DuplicateOwner(owner);
        isOwner[owner] = true;
        _owners.push(owner);
        emit OwnerAdded(owner);
    }

    function _removeOwner(address owner) private {
        isOwner[owner] = false;
        uint256 last = _owners.length - 1;
        for (uint256 i = 0; i <= last; ++i) {
            if (_owners[i] == owner) {
                _owners[i] = _owners[last];
                _owners.pop();
                break;
            }
        }
        emit OwnerRemoved(owner);
    }

    function _setThreshold(uint256 threshold_) private {
        if (threshold_ == 0 || threshold_ > _owners.length) revert InvalidThreshold(threshold_, _owners.length);
        threshold = threshold_;
        emit ThresholdChanged(threshold_);
    }

    function _newEpoch() private {
        if (threshold > _owners.length) revert InvalidThreshold(threshold, _owners.length);
        ++epoch;
    }
}
