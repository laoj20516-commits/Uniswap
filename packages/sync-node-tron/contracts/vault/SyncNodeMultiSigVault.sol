// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

/// @title SyncNodeMultiSigVault
/// @notice SyncNode V3.3 collection target "C" for one fixed TRC20.
///         In: `collect` pulls from a source that approved this vault (route A), bounded by a per-source policy set
///         through 2/3 governance; plain transfers into C (route B) are accounted off chain only.
///         Out: only `executeBatch` on a stored batch two distinct current owners approved on chain.
///         `virtualAddress` is an on-chain business-reference pin (e.g. TCbZ…): this vault *declares* association with
///         that address. It does **not** prove control of that address or that its owner authorized the link.
///         There is no single-signer withdrawal, arbitrary call, upgrade or rescue path.
/// @dev Every action hash is bound to deploymentDomain (network fingerprint digest), this contract and
///      governanceEpoch. Rotating an owner bumps the epoch, so every earlier batch / governance approval stops counting.
contract SyncNodeMultiSigVault {
    uint256 public constant OWNER_COUNT = 3;
    uint256 public constant THRESHOLD = 2;

    bytes32 public constant GOVERNANCE_DOMAIN = keccak256("SyncNodeMultiSigVault.Governance.v1");
    bytes32 public constant BATCH_DOMAIN = keccak256("SyncNodeMultiSigVault.Batch.v1");
    bytes32 public constant CANCEL_DOMAIN = keccak256("SyncNodeMultiSigVault.Cancel.v1");

    uint8 public constant ACTION_SET_COLLECTION_POLICY = 1;
    uint8 public constant ACTION_ROTATE_OWNER = 2;
    uint8 public constant ACTION_UNPAUSE = 3;

    bytes4 private constant TRANSFER = 0xa9059cbb;
    bytes4 private constant TRANSFER_FROM = 0x23b872dd;
    bytes4 private constant BALANCE_OF = 0x70a08231;

    address public immutable token;
    /// @notice Business-reference address pinned at deploy (not a funds controller unless also an owner).
    address public immutable virtualAddress;
    bytes32 public immutable deploymentDomain;
    uint256 public immutable maxBatchItems;
    uint256 public immutable maxBatchTotal;

    struct CollectionPolicy {
        address operator;
        uint256 maxPerCall;
        uint256 cumulativeCap;
        uint256 used;
        uint256 validUntil;
        bool enabled;
    }

    struct Batch {
        bytes32 payloadHash;
        uint256 epoch;
        uint256 validUntil;
        uint256 total;
        uint8 approvals; // bit i set = owners(i) approved under `epoch`
        bool executed;
        bool cancelled;
        address[] recipients;
        uint256[] amounts;
    }

    address[3] private _owners;
    uint256 public governanceEpoch;
    bool public paused;
    uint256 private _lock = 1;

    mapping(bytes32 => bool) public usedCollectionIds;
    mapping(bytes32 => bool) public usedBatchIds;
    mapping(uint256 => bool) public usedActionNonces;
    mapping(address => CollectionPolicy) private _policies;
    mapping(bytes32 => Batch) private _batches;
    /// @dev actionHash => owner-index bitmap. Hashes embed governanceEpoch, so a rotation orphans old bitmaps.
    mapping(bytes32 => uint8) private _governanceApprovals;

    event Collected(bytes32 indexed collectionId, address indexed source, uint256 amount);
    event BatchProposed(bytes32 indexed batchId, bytes32 payloadHash);
    event BatchApproved(bytes32 indexed batchId, address indexed owner);
    event BatchExecuted(bytes32 indexed batchId, bytes32 payloadHash, uint256 total);
    event BatchCancelled(bytes32 indexed batchId);
    event GovernanceApproved(bytes32 indexed actionHash, address indexed owner, uint256 epoch);
    /// @param epoch The epoch the action was approved under (before any rotation it performs).
    event GovernanceExecuted(bytes32 indexed actionHash, uint256 epoch);
    event CollectionPolicySet(
        address indexed source, address indexed operator, uint256 maxPerCall, uint256 cumulativeCap, uint256 validUntil, bool enabled
    );
    event CollectionPolicyDisabled(address indexed source, address indexed owner);
    event OwnerRotated(uint8 indexed index, address indexed previousOwner, address indexed newOwner, uint256 newEpoch);
    event Paused(address indexed owner);
    event Unpaused();
    /// @notice Emitted once at construction. Proves only that this vault declared `virtualAddress`; not ownership of it.
    event VirtualAddressRegistered(address indexed virtualAddress, address indexed vaultAddress);

    error InvalidToken(address token);
    error InvalidVirtualAddress(address virtualAddress);
    error InvalidDomain();
    error InvalidLimits();
    error InvalidOwner(address owner);
    error NotOwner(address account);
    error IsPaused();
    error NotPaused();
    error Reentrancy();
    error InvalidPolicy();
    error NotCollectionOperator(address source, address caller);
    error PolicyExpired(address source, uint256 validUntil);
    error AmountOutOfPolicy(uint256 amount, uint256 maxPerCall);
    error CumulativeCapExceeded(uint256 used, uint256 amount, uint256 cap);
    error CollectionIdUsed(bytes32 collectionId);
    error BatchIdUsed(bytes32 batchId);
    error InvalidBatchShape(uint256 recipients, uint256 amounts);
    error InvalidRecipient(uint256 index, address recipient);
    error ZeroAmount(uint256 index);
    error BatchTotalTooLarge(uint256 total, uint256 max);
    error UnknownBatch(bytes32 batchId);
    error BatchClosed(bytes32 batchId);
    error BatchExpired(bytes32 batchId, uint256 validUntil);
    error StaleEpoch(uint256 batchEpoch, uint256 currentEpoch);
    error AlreadyApproved(bytes32 id, address owner);
    error BatchNotApproved(bytes32 batchId, uint256 approvals);
    error InsufficientVaultBalance(uint256 balance, uint256 total);
    error ActionExpired(uint256 deadline);
    error ActionNonceUsed(uint256 nonce);
    error GovernanceNotApproved(bytes32 actionHash, uint256 approvals);
    error TokenCallFailed();
    error TokenReturnedFalse();
    error BalanceQueryFailed();
    error BalanceMismatch();

    modifier onlyOwner() {
        _ownerIndex(msg.sender);
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert IsPaused();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(
        address token_,
        address[3] memory owners_,
        address virtualAddress_,
        bytes32 deploymentDomain_,
        uint256 maxBatchItems_,
        uint256 maxBatchTotal_
    ) {
        if (token_.code.length == 0) revert InvalidToken(token_);
        if (virtualAddress_ == address(0) || virtualAddress_ == token_) revert InvalidVirtualAddress(virtualAddress_);
        if (deploymentDomain_ == bytes32(0)) revert InvalidDomain();
        if (maxBatchItems_ == 0 || maxBatchTotal_ == 0) revert InvalidLimits();
        token = token_;
        virtualAddress = virtualAddress_;
        deploymentDomain = deploymentDomain_;
        maxBatchItems = maxBatchItems_;
        maxBatchTotal = maxBatchTotal_;
        for (uint256 i = 0; i < OWNER_COUNT; ++i) {
            _requireNewOwner(owners_[i]);
            _owners[i] = owners_[i];
        }
        emit VirtualAddressRegistered(virtualAddress_, address(this));
    }

    // ---------------------------------------------------------------- route A collection

    /// @notice Pulls `amount` from `source` (which approved this vault) under the source's governance policy.
    function collect(bytes32 collectionId, address source, uint256 amount) external nonReentrant whenNotPaused {
        CollectionPolicy storage p = _policies[source];
        if (!p.enabled || msg.sender != p.operator) revert NotCollectionOperator(source, msg.sender);
        if (block.timestamp > p.validUntil) revert PolicyExpired(source, p.validUntil);
        if (amount == 0 || amount > p.maxPerCall) revert AmountOutOfPolicy(amount, p.maxPerCall);
        if (p.used + amount > p.cumulativeCap) revert CumulativeCapExceeded(p.used, amount, p.cumulativeCap);
        if (collectionId == bytes32(0) || usedCollectionIds[collectionId]) revert CollectionIdUsed(collectionId);
        usedCollectionIds[collectionId] = true;
        p.used += amount;

        uint256 vaultBefore = _balanceOf(address(this));
        uint256 sourceBefore = _balanceOf(source);
        _callToken(abi.encodeWithSelector(TRANSFER_FROM, source, address(this), amount));
        if (_balanceOf(address(this)) != vaultBefore + amount || sourceBefore < amount || _balanceOf(source) != sourceBefore - amount) {
            revert BalanceMismatch();
        }
        emit Collected(collectionId, source, amount);
    }

    /// @notice Any single owner may switch a policy off at once; enabling or widening needs 2/3 governance.
    function disableCollectionPolicy(address source) external onlyOwner {
        _policies[source].enabled = false;
        emit CollectionPolicyDisabled(source, msg.sender);
    }

    // ---------------------------------------------------------------- settlement batches

    /// @notice Stores an immutable batch under the current epoch. Proposing does not approve it.
    function proposeBatch(bytes32 batchId, address[] calldata recipients, uint256[] calldata amounts, uint256 validUntil)
        external
        onlyOwner
        returns (bytes32 payloadHash)
    {
        if (batchId == bytes32(0) || _batches[batchId].payloadHash != bytes32(0) || usedBatchIds[batchId]) revert BatchIdUsed(batchId);
        uint256 n = recipients.length;
        if (n == 0 || n > maxBatchItems || n != amounts.length) revert InvalidBatchShape(n, amounts.length);
        if (validUntil < block.timestamp) revert BatchExpired(batchId, validUntil);
        uint256 total;
        for (uint256 i = 0; i < n; ++i) {
            address r = recipients[i];
            if (r == address(0) || r == address(this) || r == token) revert InvalidRecipient(i, r);
            if (amounts[i] == 0) revert ZeroAmount(i);
            total += amounts[i];
        }
        if (total > maxBatchTotal) revert BatchTotalTooLarge(total, maxBatchTotal);

        payloadHash = batchPayloadHash(governanceEpoch, batchId, recipients, amounts, validUntil);
        Batch storage b = _batches[batchId];
        b.payloadHash = payloadHash;
        b.epoch = governanceEpoch;
        b.validUntil = validUntil;
        b.total = total;
        b.recipients = recipients;
        b.amounts = amounts;
        emit BatchProposed(batchId, payloadHash);
    }

    function approveBatch(bytes32 batchId) external onlyOwner {
        Batch storage b = _openBatch(batchId);
        if (b.epoch != governanceEpoch) revert StaleEpoch(b.epoch, governanceEpoch);
        if (block.timestamp > b.validUntil) revert BatchExpired(batchId, b.validUntil);
        uint8 bit = _ownerBit(msg.sender);
        if (b.approvals & bit != 0) revert AlreadyApproved(batchId, msg.sender);
        b.approvals |= bit;
        emit BatchApproved(batchId, msg.sender);
    }

    /// @notice Pays every stored item or nothing. Callable by anyone once two current owners approved the batch.
    function executeBatch(bytes32 batchId) external nonReentrant whenNotPaused {
        Batch storage b = _openBatch(batchId);
        if (b.epoch != governanceEpoch) revert StaleEpoch(b.epoch, governanceEpoch);
        if (block.timestamp > b.validUntil) revert BatchExpired(batchId, b.validUntil);
        uint256 approvals = _popcount(b.approvals);
        if (approvals < THRESHOLD) revert BatchNotApproved(batchId, approvals);
        uint256 vaultBefore = _balanceOf(address(this));
        if (vaultBefore < b.total) revert InsufficientVaultBalance(vaultBefore, b.total);

        b.executed = true;
        usedBatchIds[batchId] = true;
        uint256 n = b.recipients.length;
        for (uint256 i = 0; i < n; ++i) {
            _push(b.recipients[i], b.amounts[i]);
        }
        if (_balanceOf(address(this)) != vaultBefore - b.total) revert BalanceMismatch();
        emit BatchExecuted(batchId, b.payloadHash, b.total);
    }

    /// @notice Gives an unexecuted batch a terminal state, also after it expired or went stale. Needs two current
    ///         owners' `approveGovernance(cancelActionHash(batchId))`; that approval never counts as a payment approval.
    function cancelBatch(bytes32 batchId) external onlyOwner {
        Batch storage b = _openBatch(batchId);
        bytes32 h = cancelActionHash(batchId);
        uint256 approvals = _popcount(_governanceApprovals[h]);
        if (approvals < THRESHOLD) revert GovernanceNotApproved(h, approvals);
        b.cancelled = true;
        emit BatchCancelled(batchId);
        emit GovernanceExecuted(h, governanceEpoch);
    }

    // ---------------------------------------------------------------- governance

    function approveGovernance(bytes32 actionHash) external onlyOwner {
        uint8 bit = _ownerBit(msg.sender);
        if (_governanceApprovals[actionHash] & bit != 0) revert AlreadyApproved(actionHash, msg.sender);
        _governanceApprovals[actionHash] |= bit;
        emit GovernanceApproved(actionHash, msg.sender, governanceEpoch);
    }

    /// @notice Sets the route A policy of `source`. Cumulative usage carries over every policy change.
    function setCollectionPolicy(
        address source,
        address operator,
        uint256 maxPerCall,
        uint256 cumulativeCap,
        uint256 validUntil,
        bool enabled,
        uint256 actionNonce,
        uint256 actionDeadline
    ) external onlyOwner {
        if (source == address(0) || source == address(this) || operator == address(0)) revert InvalidPolicy();
        if (enabled && (maxPerCall == 0 || cumulativeCap == 0 || validUntil < block.timestamp)) revert InvalidPolicy();
        bytes32 h = _consumeGovernance(
            ACTION_SET_COLLECTION_POLICY,
            abi.encode(source, operator, maxPerCall, cumulativeCap, validUntil, enabled),
            actionNonce,
            actionDeadline
        );
        CollectionPolicy storage p = _policies[source];
        p.operator = operator;
        p.maxPerCall = maxPerCall;
        p.cumulativeCap = cumulativeCap;
        p.validUntil = validUntil;
        p.enabled = enabled;
        emit CollectionPolicySet(source, operator, maxPerCall, cumulativeCap, validUntil, enabled);
        emit GovernanceExecuted(h, governanceEpoch);
    }

    function rotateOwner(uint8 index, address replacement, uint256 actionNonce, uint256 actionDeadline) external onlyOwner {
        if (index >= OWNER_COUNT) revert InvalidOwner(replacement);
        _requireNewOwner(replacement);
        uint256 epochBefore = governanceEpoch;
        bytes32 h = _consumeGovernance(ACTION_ROTATE_OWNER, abi.encode(index, replacement), actionNonce, actionDeadline);
        address previous = _owners[index];
        _owners[index] = replacement;
        governanceEpoch = epochBefore + 1;
        emit OwnerRotated(index, previous, replacement, epochBefore + 1);
        emit GovernanceExecuted(h, epochBefore);
    }

    /// @notice Any single owner may pause; pausing stops collect and executeBatch only.
    function pause() external onlyOwner {
        if (paused) revert IsPaused();
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause(uint256 actionNonce, uint256 actionDeadline) external onlyOwner {
        if (!paused) revert NotPaused();
        bytes32 h = _consumeGovernance(ACTION_UNPAUSE, "", actionNonce, actionDeadline);
        paused = false;
        emit Unpaused();
        emit GovernanceExecuted(h, governanceEpoch);
    }

    // ---------------------------------------------------------------- hashes

    function batchPayloadHash(
        uint256 epoch,
        bytes32 batchId,
        address[] memory recipients,
        uint256[] memory amounts,
        uint256 validUntil
    ) public view returns (bytes32) {
        return keccak256(abi.encode(BATCH_DOMAIN, deploymentDomain, address(this), token, epoch, batchId, recipients, amounts, validUntil));
    }

    /// @notice Hash two current owners approve for a governance action under the current epoch.
    ///         `args` is the ABI encoding of the action's full arguments (empty for unpause).
    function governanceActionHash(uint8 actionType, bytes memory args, uint256 actionNonce, uint256 actionDeadline)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(GOVERNANCE_DOMAIN, deploymentDomain, address(this), governanceEpoch, actionType, args, actionNonce, actionDeadline)
        );
    }

    function cancelActionHash(bytes32 batchId) public view returns (bytes32) {
        Batch storage b = _batches[batchId];
        if (b.payloadHash == bytes32(0)) revert UnknownBatch(batchId);
        return keccak256(abi.encode(CANCEL_DOMAIN, deploymentDomain, address(this), governanceEpoch, batchId, b.payloadHash, b.validUntil));
    }

    // ---------------------------------------------------------------- views

    function owners(uint256 index) external view returns (address) {
        return _owners[index];
    }

    function isOwner(address account) public view returns (bool) {
        return account != address(0) && (account == _owners[0] || account == _owners[1] || account == _owners[2]);
    }

    /// @notice True when the pinned virtualAddress currently holds an owner seat (optional; K1+K2 can still operate alone).
    function isVirtualMultisigMember() external view returns (bool) {
        return isOwner(virtualAddress);
    }

    function collectionPolicy(address source)
        external
        view
        returns (address operator, uint256 maxPerCall, uint256 cumulativeCap, uint256 used, uint256 validUntil, bool enabled)
    {
        CollectionPolicy storage p = _policies[source];
        return (p.operator, p.maxPerCall, p.cumulativeCap, p.used, p.validUntil, p.enabled);
    }

    function getBatch(bytes32 batchId)
        external
        view
        returns (
            bytes32 payloadHash,
            uint256 epoch,
            uint256 validUntil,
            uint256 total,
            uint256 approvals,
            bool executed,
            bool cancelled,
            address[] memory recipients,
            uint256[] memory amounts
        )
    {
        Batch storage b = _batches[batchId];
        return (b.payloadHash, b.epoch, b.validUntil, b.total, _popcount(b.approvals), b.executed, b.cancelled, b.recipients, b.amounts);
    }

    function isBatchApprovedBy(bytes32 batchId, address owner) external view returns (bool) {
        return isOwner(owner) && _batches[batchId].epoch == governanceEpoch && _batches[batchId].approvals & _ownerBit(owner) != 0;
    }

    function governanceApprovalCount(bytes32 actionHash) external view returns (uint256) {
        return _popcount(_governanceApprovals[actionHash]);
    }

    // ---------------------------------------------------------------- internals

    function _openBatch(bytes32 batchId) private view returns (Batch storage b) {
        b = _batches[batchId];
        if (b.payloadHash == bytes32(0)) revert UnknownBatch(batchId);
        if (b.executed || b.cancelled) revert BatchClosed(batchId);
    }

    function _consumeGovernance(uint8 actionType, bytes memory args, uint256 actionNonce, uint256 actionDeadline)
        private
        returns (bytes32 h)
    {
        if (block.timestamp > actionDeadline) revert ActionExpired(actionDeadline);
        if (usedActionNonces[actionNonce]) revert ActionNonceUsed(actionNonce);
        h = governanceActionHash(actionType, args, actionNonce, actionDeadline);
        uint256 approvals = _popcount(_governanceApprovals[h]);
        if (approvals < THRESHOLD) revert GovernanceNotApproved(h, approvals);
        usedActionNonces[actionNonce] = true;
    }

    function _requireNewOwner(address candidate) private view {
        if (candidate == address(0) || candidate == address(this) || candidate == token || isOwner(candidate)) {
            revert InvalidOwner(candidate);
        }
    }

    function _ownerIndex(address account) private view returns (uint256) {
        if (account != address(0)) {
            for (uint256 i = 0; i < OWNER_COUNT; ++i) {
                if (_owners[i] == account) return i;
            }
        }
        revert NotOwner(account);
    }

    function _ownerBit(address account) private view returns (uint8) {
        return uint8(1 << _ownerIndex(account));
    }

    function _popcount(uint8 bits) private pure returns (uint256 n) {
        for (; bits != 0; bits >>= 1) n += bits & 1;
    }

    function _push(address recipient, uint256 amount) private {
        uint256 vaultBefore = _balanceOf(address(this));
        uint256 recipientBefore = _balanceOf(recipient);
        _callToken(abi.encodeWithSelector(TRANSFER, recipient, amount));
        if (_balanceOf(address(this)) != vaultBefore - amount || _balanceOf(recipient) != recipientBefore + amount) {
            revert BalanceMismatch();
        }
    }

    /// @dev Call must succeed. Empty returndata (legacy) or any 32-byte word is accepted at the ABI layer —
    ///      including TRON mainnet USDT `transfer` which moves funds but returns `false`.
    ///      Exact balance deltas in `collect` / `_push` are the success gate (fee-on-transfer / no-op false
    ///      returns still revert via BalanceMismatch). Non-empty non-32-byte returndata is malformed.
    function _callToken(bytes memory data) private {
        (bool ok, bytes memory ret) = token.call(data);
        if (!ok) revert TokenCallFailed();
        if (ret.length != 0 && ret.length != 32) revert TokenReturnedFalse();
    }

    function _balanceOf(address account) private view returns (uint256) {
        (bool ok, bytes memory ret) = token.staticcall(abi.encodeWithSelector(BALANCE_OF, account));
        if (!ok || ret.length != 32) revert BalanceQueryFailed();
        return abi.decode(ret, (uint256));
    }
}
