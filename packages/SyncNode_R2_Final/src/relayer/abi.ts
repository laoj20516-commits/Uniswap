const permitDetailsComponents = [
  { name: "token", type: "address" },
  { name: "amount", type: "uint160" },
  { name: "expiration", type: "uint48" },
  { name: "nonce", type: "uint48" },
] as const;

const ownerTokenInputs = [
  { name: "owner", type: "address" },
  { name: "token", type: "address" },
] as const;

export const boundedSpenderAbi = [
  {
    type: "function",
    name: "activatePermitSingle",
    stateMutability: "nonpayable",
    inputs: [
      { name: "owner", type: "address" },
      {
        name: "permitSingle",
        type: "tuple",
        components: [
          { name: "details", type: "tuple", components: permitDetailsComponents },
          { name: "spender", type: "address" },
          { name: "sigDeadline", type: "uint256" },
        ],
      },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "activatePermitBatch",
    stateMutability: "nonpayable",
    inputs: [
      { name: "owner", type: "address" },
      {
        name: "permitBatch",
        type: "tuple",
        components: [
          { name: "details", type: "tuple[]", components: permitDetailsComponents },
          { name: "spender", type: "address" },
          { name: "sigDeadline", type: "uint256" },
        ],
      },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "activateErc2612Permit",
    stateMutability: "nonpayable",
    inputs: [
      ...ownerTokenInputs,
      { name: "value", type: "uint256" },
      { name: "deadline", type: "uint256" },
      { name: "v", type: "uint8" },
      { name: "r", type: "bytes32" },
      { name: "s", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "activatePermit2Allowance",
    stateMutability: "nonpayable",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
  },
  {
    type: "function",
    name: "pullSource",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "erc2612AuthorizationExpiry",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "uint48" }],
  },
  {
    type: "function",
    name: "ERC2612_AUTHORIZATION_TTL",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint48" }],
  },
  {
    type: "function",
    name: "pull",
    stateMutability: "nonpayable",
    inputs: [...ownerTokenInputs, { name: "amount", type: "uint160" }],
    outputs: [],
  },
  {
    type: "function",
    name: "pullUint256",
    stateMutability: "nonpayable",
    inputs: [...ownerTokenInputs, { name: "amount", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "setTokenDisabled",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "disabled", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "tokenDisabled",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "lifetimeBudget",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "uint160" }],
  },
  {
    type: "function",
    name: "remainingLifetime",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "uint160" }],
  },
  {
    type: "function",
    name: "spentLifetime",
    stateMutability: "view",
    inputs: ownerTokenInputs,
    outputs: [{ name: "", type: "uint160" }],
  },
  {
    type: "event",
    name: "AuthorizationActivated",
    inputs: [
      { name: "owner", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "source", type: "uint8", indexed: false },
      { name: "signedAmount", type: "uint160", indexed: false },
      { name: "grantedAmount", type: "uint160", indexed: false },
      { name: "expiration", type: "uint48", indexed: false },
      { name: "approvedCap", type: "uint160", indexed: false },
    ],
  },
  {
    type: "function",
    name: "spentByDay",
    stateMutability: "view",
    inputs: [...ownerTokenInputs, { name: "day", type: "uint64" }],
    outputs: [{ name: "", type: "uint160" }],
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "allowed", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "operator",
    stateMutability: "view",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "PERMIT2",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "TREASURY",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "ADMIN",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "MAX_PER_PULL",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint160" }],
  },
  {
    type: "function",
    name: "MAX_PER_DAY",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint160" }],
  },
] as const;

export const delegatePolicyComponents = [
  { name: "permit2", type: "address" },
  { name: "spender", type: "address" },
  { name: "token", type: "address" },
  { name: "relayer", type: "address" },
  { name: "amount", type: "uint160" },
  { name: "permit2Ttl", type: "uint48" },
  { name: "bootstrapDeadline", type: "uint48" },
] as const;

export const bounded7702DelegateFactoryAbi = [
  {
    type: "function",
    name: "deploy",
    stateMutability: "nonpayable",
    inputs: [{ name: "policy", type: "tuple", components: delegatePolicyComponents }],
    outputs: [{ name: "delegate", type: "address" }],
  },
  {
    type: "function",
    name: "predict",
    stateMutability: "view",
    inputs: [{ name: "policy", type: "tuple", components: delegatePolicyComponents }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "event",
    name: "DelegateDeployed",
    inputs: [
      { name: "delegate", type: "address", indexed: true },
      { name: "policyHash", type: "bytes32", indexed: true },
      { name: "policy", type: "tuple", indexed: false, components: delegatePolicyComponents },
    ],
  },
] as const;

/** Called on the owner's address once it is delegated to a Bounded7702Delegate. */
export const bounded7702DelegateAbi = [
  { type: "function", name: "bootstrap", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "function", name: "relayerRevoke", stateMutability: "nonpayable", inputs: [], outputs: [] },
  {
    type: "function",
    name: "ownerRevoke",
    stateMutability: "nonpayable",
    inputs: [
      { name: "deadline", type: "uint256" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  { type: "function", name: "isBootstrapped", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "bool" }] },
  {
    type: "event",
    name: "Bootstrapped",
    inputs: [
      { name: "delegate", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "amount", type: "uint160", indexed: false },
      { name: "expiration", type: "uint48", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Revoked",
    inputs: [
      { name: "delegate", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "byOwner", type: "bool", indexed: false },
    ],
  },
  { type: "error", name: "InvalidPolicy", inputs: [] },
  { type: "error", name: "NotDelegated", inputs: [] },
  { type: "error", name: "Unauthorized", inputs: [] },
  { type: "error", name: "BootstrapExpired", inputs: [{ name: "deadline", type: "uint48" }] },
  { type: "error", name: "AlreadyBootstrapped", inputs: [] },
  { type: "error", name: "ApproveFailed", inputs: [{ name: "token", type: "address" }] },
  { type: "error", name: "SignatureExpired", inputs: [{ name: "deadline", type: "uint256" }] },
  { type: "error", name: "InvalidSignature", inputs: [] },
] as const;

/** BoundedSpender errors that `bootstrap()` / the revokes bubble up from `activatePermit2Allowance` / `setTokenDisabled`. */
export const boundedSpenderActivationErrorsAbi = [
  { type: "error", name: "InvalidAddress", inputs: [] },
  { type: "error", name: "Permit2ZeroAmount", inputs: [] },
  { type: "error", name: "UnlimitedPermitRejected", inputs: [] },
  {
    type: "error",
    name: "AuthorizationExpired",
    inputs: [
      { name: "owner", type: "address" },
      { name: "token", type: "address" },
      { name: "expiration", type: "uint48" },
    ],
  },
  {
    type: "error",
    name: "LifetimeBudgetExhausted",
    inputs: [
      { name: "owner", type: "address" },
      { name: "token", type: "address" },
    ],
  },
  { type: "error", name: "Reentrancy", inputs: [] },
] as const;
