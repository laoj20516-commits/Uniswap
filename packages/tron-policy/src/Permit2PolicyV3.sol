// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

interface IPolicyTokenV3 {
    function allowance(address, address) external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}
interface IPolicyPermit2V3 {
    struct PermitDetails { address token; uint160 amount; uint48 expiration; uint48 nonce; }
    struct PermitSingle { PermitDetails details; address spender; uint256 sigDeadline; }
    function permit(address owner, PermitSingle calldata p, bytes calldata signature) external;
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
    function allowance(address owner, address token, address spender) external view returns (uint160, uint48, uint48);
    function transferFrom(address from, address to, uint160 amount, address token) external;
}

/// @notice V3 keeps the V2 Policy rules. Its factory deploys with CREATE2 (salt = policyHash), so the
/// Spender address is known before it exists and the owner can sign the Permit2 message first; then one
/// owner transaction creates the Spender, applies the permit and activates, or reverts entirely.
/// @dev A prior token.approve(permit2, >= lifetimeBudget) transaction is still required: TRON USDT has no permit.
contract Permit2PolicySpenderV3 {
    struct Policy {
        address owner;
        address token;
        address treasury;
        address operator;
        uint160 maxPerOperation;
        uint160 maxPerDay;
        uint160 lifetimeBudget;
        uint48 validAfter;
        uint48 expiration;
        uint48 activationDeadline;
        bytes32 policyId;
    }
    uint256 public constant VERSION = 3;
    Policy public policy;
    IPolicyPermit2V3 public immutable permit2;
    address public immutable factory;
    bytes32 public immutable networkId;
    bytes32 public immutable policyHash;
    bytes32 public immutable expectedPermit2CodeHash;
    enum State { WAITING, ACTIVE, REVOKED }
    State public state;
    bool public paused;
    bool private entered;
    uint256 public totalSpent;
    mapping(uint256 => uint256) public spentPerDay;
    event Activated(bytes32 indexed policyHash, address indexed owner);
    event Executed(bytes32 indexed policyHash, uint160 amount, uint256 totalSpent);
    event Paused(bool value);
    event Revoked();

    constructor(Policy memory p, address authorization, bytes32 network, bytes32 codeHash) {
        require(p.owner != address(0) && p.token.code.length > 0, "owner/token");
        require(p.treasury != address(0) && p.treasury != p.owner && p.operator != address(0), "recipient/operator");
        require(p.maxPerOperation > 0 && p.maxPerOperation <= p.maxPerDay && p.maxPerDay <= p.lifetimeBudget, "limits");
        require(p.lifetimeBudget < type(uint160).max, "finite budget");
        require(p.validAfter < p.expiration && p.expiration > block.timestamp, "period");
        require(p.activationDeadline >= block.timestamp && p.activationDeadline < p.expiration, "deadline");
        require(network != 0 && p.policyId != 0 && codeHash != 0, "domain/id/hash");
        require(authorization.code.length > 0 && authorization.codehash == codeHash, "permit2 code");
        policy = p; permit2 = IPolicyPermit2V3(authorization); factory = msg.sender;
        networkId = network; expectedPermit2CodeHash = codeHash;
        policyHash = keccak256(abi.encode(network, msg.sender, VERSION, authorization, codeHash, p));
    }
    modifier onlyOwner() { require(msg.sender == policy.owner, "owner only"); _; }
    modifier lock() { require(!entered, "reentry"); entered = true; _; entered = false; }
    function _waiting(bytes32 h) private view {
        require(h == policyHash, "policy hash");
        require(state == State.WAITING && !paused, "not waiting");
        require(block.timestamp <= policy.activationDeadline && block.timestamp < policy.expiration, "late");
        require(address(permit2).codehash == expectedPermit2CodeHash, "permit2 changed");
    }
    function _activate() private {
        Policy memory p = policy;
        require(IPolicyTokenV3(p.token).allowance(p.owner, address(permit2)) >= p.lifetimeBudget, "base allowance");
        (uint160 amount, uint48 expiration,) = permit2.allowance(p.owner, p.token, address(this));
        require(amount == p.lifetimeBudget && expiration == p.expiration, "scoped allowance");
        state = State.ACTIVE;
        emit Activated(policyHash, p.owner);
    }
    function _permitAndActivate(IPolicyPermit2V3.PermitSingle calldata p, bytes calldata signature) private {
        require(p.spender == address(this) && p.details.token == policy.token, "permit target");
        require(p.details.amount == policy.lifetimeBudget && p.details.expiration == policy.expiration, "permit scope");
        require(p.sigDeadline <= policy.activationDeadline && block.timestamp <= p.sigDeadline, "signature deadline");
        (uint160 amount, uint48 expiration,) = permit2.allowance(policy.owner, policy.token, address(this));
        // Anyone may submit a valid signature to Permit2 first; the owner's transaction still activates.
        if (amount != policy.lifetimeBudget || expiration != policy.expiration) permit2.permit(policy.owner, p, signature);
        _activate(); // Any failure rolls back the Permit2 nonce and allowance update too.
    }
    /// @notice Owner transaction on an already created Spender: permit + explicit Policy consent.
    function permitAndActivate(bytes32 h, IPolicyPermit2V3.PermitSingle calldata p, bytes calldata signature) external onlyOwner lock {
        _waiting(h);
        _permitAndActivate(p, signature);
    }
    /// @notice Reached only through Permit2PolicyFactoryV3.createAndActivate, which requires msg.sender == owner.
    function activateFromFactory(IPolicyPermit2V3.PermitSingle calldata p, bytes calldata signature) external lock {
        require(msg.sender == factory, "factory only");
        _waiting(policyHash);
        _permitAndActivate(p, signature);
    }
    /// @notice Also supports previously submitted valid permits. Never public activation.
    function activateByOwner(bytes32 h) external onlyOwner lock { _waiting(h); _activate(); }
    function setPaused(bool value) external onlyOwner {
        require(state != State.REVOKED, "revoked"); paused = value; emit Paused(value);
    }
    function revoke() external onlyOwner {
        require(state != State.REVOKED, "revoked"); state = State.REVOKED; emit Revoked();
    }
    function execute(uint160 amount) external lock {
        Policy memory p = policy;
        require(msg.sender == p.operator, "operator only");
        require(state == State.ACTIVE && !paused, "inactive");
        require(block.timestamp >= p.validAfter && block.timestamp < p.expiration, "period");
        require(address(permit2).codehash == expectedPermit2CodeHash, "permit2 changed");
        require(amount > 0 && amount <= p.maxPerOperation, "operation limit");
        uint256 day = block.timestamp / 1 days;
        require(amount <= p.maxPerDay - spentPerDay[day], "day limit");
        require(amount <= p.lifetimeBudget - totalSpent, "lifetime limit");
        require(IPolicyTokenV3(p.token).allowance(p.owner, address(permit2)) >= amount, "base allowance");
        (uint160 available, uint48 expiry,) = permit2.allowance(p.owner, p.token, address(this));
        require(available >= amount && block.timestamp <= expiry, "scoped allowance");
        uint256 beforeBalance = IPolicyTokenV3(p.token).balanceOf(p.treasury);
        spentPerDay[day] += amount; totalSpent += amount;
        permit2.transferFrom(p.owner, p.treasury, amount, p.token);
        require(IPolicyTokenV3(p.token).balanceOf(p.treasury) == beforeBalance + amount, "receipt mismatch");
        emit Executed(policyHash, amount, totalSpent);
    }
}

contract Permit2PolicyFactoryV3 {
    bytes32 public immutable networkId;
    address public immutable token;
    address public immutable permit2;
    bytes32 public immutable permit2CodeHash;
    mapping(bytes32 => address) public spenderForHash;
    event Created(bytes32 indexed policyHash, address indexed spender, address indexed owner);
    constructor(bytes32 network, address tokenAddress, address authorization, bytes32 codeHash) {
        require(network != 0 && tokenAddress.code.length > 0, "domain/token");
        require(authorization.code.length > 0 && codeHash != 0 && authorization.codehash == codeHash, "permit2 code");
        networkId = network; token = tokenAddress; permit2 = authorization; permit2CodeHash = codeHash;
    }
    function policyHashOf(Permit2PolicySpenderV3.Policy calldata p) public view returns (bytes32) {
        return keccak256(abi.encode(networkId, address(this), uint256(3), permit2, permit2CodeHash, p));
    }
    /// @notice Anyone may create; the salt fixes the address, so an early create cannot redirect a signed permit.
    function create(Permit2PolicySpenderV3.Policy calldata p) public returns (address spender) {
        require(p.token == token, "token");
        bytes32 h = policyHashOf(p);
        require(spenderForHash[h] == address(0), "exists");
        spender = address(new Permit2PolicySpenderV3{salt: h}(p, permit2, networkId, permit2CodeHash));
        spenderForHash[h] = spender;
        emit Created(h, spender, p.owner);
    }
    /// @notice One owner transaction: create (or reuse the registered Spender), permit and activate atomically.
    function createAndActivate(
        Permit2PolicySpenderV3.Policy calldata p,
        IPolicyPermit2V3.PermitSingle calldata permitSingle,
        bytes calldata signature
    ) external returns (address spender) {
        require(msg.sender == p.owner, "owner only");
        spender = spenderForHash[policyHashOf(p)];
        if (spender == address(0)) spender = create(p);
        Permit2PolicySpenderV3(spender).activateFromFactory(permitSingle, signature);
    }
}
