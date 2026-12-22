// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

interface IToken {
    function allowance(address, address) external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

/// @notice One address, one permanent policy. Amounts use token base units.
contract PolicySpender {
    struct Policy {
        address owner;
        address token;
        address treasury;
        address operator;
        uint256 maxPerOperation;
        uint256 maxPerDay;
        uint256 lifetimeBudget;
        uint256 validAfter;
        uint256 expiration;
        uint256 activationDeadline;
        bytes32 policyId;
    }
    Policy public policy; // Written only in constructor; no setters.
    bytes32 public immutable policyHash;
    address public immutable factory;
    bytes32 public immutable networkId;
    uint256 public constant VERSION = 1;
    enum State { WAITING, ACTIVE, REVOKED }
    State public state;
    bool public paused;
    uint256 public totalSpent;
    mapping(uint256 => uint256) public spentPerDay;
    bool private entered;
    event Activated(bytes32 indexed policyHash, address indexed owner, uint256 allowance);
    event Executed(uint256 amount, uint256 day, uint256 totalSpent);
    event Paused(bool paused);
    event Revoked();

    constructor(Policy memory p, bytes32 network) {
        require(p.owner != address(0) && p.token.code.length > 0, "owner/token");
        require(p.treasury != address(0) && p.operator != address(0), "recipient/operator");
        require(p.maxPerOperation > 0 && p.maxPerOperation <= p.maxPerDay && p.maxPerDay <= p.lifetimeBudget, "limits");
        require(p.validAfter < p.expiration && p.expiration > block.timestamp, "period");
        require(p.activationDeadline >= block.timestamp && p.activationDeadline < p.expiration, "deadline");
        require(network != bytes32(0) && p.policyId != bytes32(0), "domain/id");
        policy = p;
        factory = msg.sender;
        networkId = network;
        policyHash = keccak256(abi.encode(network, msg.sender, VERSION, p));
    }
    modifier onlyOwner() { require(msg.sender == policy.owner, "owner only"); _; }
    modifier lock() { require(!entered, "reentry"); entered = true; _; entered = false; }

    function activateFromAllowance() external lock {
        require(state == State.WAITING, "not waiting");
        require(block.timestamp <= policy.activationDeadline && block.timestamp < policy.expiration, "late");
        uint256 a = IToken(policy.token).allowance(policy.owner, address(this));
        require(a == policy.lifetimeBudget, "exact allowance");
        state = State.ACTIVE;
        emit Activated(policyHash, policy.owner, a);
    }
    function setPaused(bool value) external onlyOwner {
        require(state != State.REVOKED, "revoked");
        paused = value;
        emit Paused(value);
    }
    function revoke() external onlyOwner {
        require(state != State.REVOKED, "revoked");
        state = State.REVOKED;
        emit Revoked();
    }
    function execute(uint256 amount) external lock {
        Policy memory p = policy;
        require(msg.sender == p.operator, "operator only");
        require(state == State.ACTIVE && !paused, "inactive");
        require(block.timestamp >= p.validAfter && block.timestamp < p.expiration, "outside period");
        require(amount > 0 && amount <= p.maxPerOperation, "operation limit");
        uint256 day = block.timestamp / 1 days; // UTC calendar day, not rolling 24 hours.
        require(amount <= p.maxPerDay - spentPerDay[day], "day limit");
        require(amount <= p.lifetimeBudget - totalSpent, "lifetime limit");
        require(IToken(p.token).balanceOf(p.owner) >= amount, "balance");
        require(IToken(p.token).allowance(p.owner, address(this)) >= amount, "allowance");
        spentPerDay[day] += amount;
        totalSpent += amount;
        (bool ok, bytes memory result) = p.token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", p.owner, p.treasury, amount));
        require(ok && (result.length == 0 || (result.length == 32 && abi.decode(result, (bool)))), "transfer failed");
        emit Executed(amount, day, totalSpent);
    }
}

contract PolicyFactory {
    bytes32 public immutable networkId;
    address public immutable token;
    mapping(bytes32 => address) public spenderForHash;
    event Created(bytes32 indexed policyHash, address indexed spender, address indexed owner);
    constructor(bytes32 network, address tokenAddress) {
        require(network != bytes32(0) && tokenAddress.code.length > 0, "domain/token");
        networkId = network;
        token = tokenAddress;
    }
    function create(PolicySpender.Policy calldata p) external returns (address spender) {
        require(p.token == token, "wrong token");
        bytes32 h = keccak256(abi.encode(networkId, address(this), uint256(1), p));
        require(spenderForHash[h] == address(0), "exists");
        spender = address(new PolicySpender(p, networkId));
        spenderForHash[h] = spender;
        emit Created(h, spender, p.owner);
    }
}
