/** Environment variables of removed features: no longer read, reported so deployments can drop them. */
const RETIRED: Readonly<Record<string, string>> = {
  EIP7702_DELEGATE_ADDRESS:
    "the two-signature EIP-7702 UserOperation path was removed; raw 7702 signers use DELEGATE_FACTORY_ADDRESS (delegate-plan)",
  PAYMASTER_URL:
    "Level 2 signs paymaster data itself (SPONSOR_PAYMASTER_ADDRESS + SPONSOR_PAYMASTER_SIGNER_KEY); no upstream paymaster is called",
  PAYMASTER_PROVIDER: "no upstream paymaster provider is called any more",
  PAYMASTER_POLICY_ID: "plans are issued under SPONSOR_POLICY_ID; no provider sponsorship policy is used",
  PAYMASTER_7702_DELEGATES:
    "wallet EIP-7702 accounts are no longer sponsored; ACCOUNT_BATCH runs on Controlled4337Account (CONTROLLED_ACCOUNT_FACTORY)",
  PAYMASTER_4337_IMPLEMENTATIONS:
    "third-party ERC-4337 wallets are no longer sponsored; ACCOUNT_BATCH runs on Controlled4337Account (CONTROLLED_ACCOUNT_FACTORY)",
  SPONSOR_EXPECTED_PAYMASTER: "replaced by SPONSOR_PAYMASTER_ADDRESS, which every Controlled4337Account pins",
};

export function retiredSettingWarnings(env: Readonly<Record<string, string | undefined>>): string[] {
  return Object.entries(RETIRED)
    .filter(([name]) => (env[name] ?? "").trim().length > 0)
    .map(([name, reason]) => `${name} is set but ignored: ${reason}. Remove it from the environment.`);
}
