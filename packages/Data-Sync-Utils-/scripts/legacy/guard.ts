import { assertHardhatLocalWriteOnly } from '../safety/hardhat-write-policy';

export async function assertLegacyExecutionAllowed(
  action: string
): Promise<void> {
  if (process.env.ALLOW_LEGACY_SCRIPTS !== '1') {
    throw new Error(
      `${action} is quarantined; set ALLOW_LEGACY_SCRIPTS=1 only for an intentional local parity check`
    );
  }
  await assertHardhatLocalWriteOnly(action);
}
