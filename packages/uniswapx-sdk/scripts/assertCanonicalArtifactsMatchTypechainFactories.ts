/**
 * Ensures Typechain-generated `*__factory` bytecode + ABI match the canonical
 * `packages/uniswapx-sdk/abis/<Name>.abi.ts` emitted from `abis/<Name>.json`
 * (`yarn generate:abis`). Integration deploys use factories; this guards against
 * drift between JSON → abi.ts and JSON → typechain runs.
 */

import Permit2Artifact from "../abis/Permit2.abi.js";
import ExclusiveDutchOrderReactorArtifact from "../abis/ExclusiveDutchOrderReactor.abi.js";
import ExclusiveFillerValidationArtifact from "../abis/ExclusiveFillerValidation.abi.js";
import MockERC20Artifact from "../abis/MockERC20.abi.js";
import OrderQuoterArtifact from "../abis/OrderQuoter.abi.js";
import RelayOrderReactorArtifact from "../abis/RelayOrderReactor.abi.js";
import V2DutchOrderReactorArtifact from "../abis/V2DutchOrderReactor.abi.js";

import {
  ExclusiveDutchOrderReactor__factory,
  ExclusiveFillerValidation__factory,
  MockERC20__factory,
  OrderQuoter__factory,
  Permit2__factory,
  RelayOrderReactor__factory,
  V2DutchOrderReactor__factory,
} from "../src/contracts/index.js";

type FactoryStatics = {
  bytecode: string;
  abi: readonly unknown[];
};

type CanonicalJson = {
  abi?: unknown;
  bytecode?: unknown;
};

function assertCanonicalShape(
  contractName: string,
  canonical: CanonicalJson
): asserts canonical is { abi: unknown[]; bytecode: string } {
  if (typeof canonical.bytecode !== "string" || !canonical.bytecode.startsWith("0x")) {
    throw new Error(
      `[${contractName}] abis/${contractName}.abi.ts must export default.bytecode as a 0x-prefixed string`
    );
  }
  if (!Array.isArray(canonical.abi)) {
    throw new Error(
      `[${contractName}] abis/${contractName}.abi.ts must export default.abi as an array`
    );
  }
}

/**
 * Compare Typechain factory statics to canonical `abis/<name>.abi.ts` (from JSON).
 */
export function assertCanonicalArtifactsMatchTypechainFactories(): void {
  const pairs: Array<
    [string, FactoryStatics, CanonicalJson]
  > = [
    ["Permit2", Permit2__factory, Permit2Artifact],
    [
      "ExclusiveDutchOrderReactor",
      ExclusiveDutchOrderReactor__factory,
      ExclusiveDutchOrderReactorArtifact,
    ],
    [
      "ExclusiveFillerValidation",
      ExclusiveFillerValidation__factory,
      ExclusiveFillerValidationArtifact,
    ],
    ["MockERC20", MockERC20__factory, MockERC20Artifact],
    ["OrderQuoter", OrderQuoter__factory, OrderQuoterArtifact],
    ["RelayOrderReactor", RelayOrderReactor__factory, RelayOrderReactorArtifact],
    ["V2DutchOrderReactor", V2DutchOrderReactor__factory, V2DutchOrderReactorArtifact],
  ];

  for (const [name, Factory, raw] of pairs) {
    assertCanonicalShape(name, raw);
    const { abi, bytecode } = raw;

    if (Factory.bytecode !== bytecode) {
      throw new Error(
        `[${name}] Typechain ${name}__factory.bytecode !== abis/${name}.abi.ts default.bytecode. ` +
          "Regenerate: `yarn workspace @laotl5342/uniswapx-sdk typechain` after updating abis/*.json, " +
          "and/or `yarn workspace @laotl5342/uniswapx-sdk generate:abis`."
      );
    }

    if (JSON.stringify(Factory.abi) !== JSON.stringify(abi)) {
      throw new Error(
        `[${name}] Typechain ${name}__factory.abi !== abis/${name}.abi.ts default.abi. ` +
          "Regenerate typechain and/or `generate:abis` so JSON → typechain and JSON → abi.ts stay aligned."
      );
    }
  }
}
