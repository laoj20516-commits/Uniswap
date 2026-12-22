import {
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  isHex,
  toHex,
  type Address,
  type GetCodeParameters,
  type GetCodeReturnType,
  type Hex,
  type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { ERC2612_PERMIT_TYPEHASH, erc2612Abi } from "../src/onboarding/erc2612.js";

/** Read from Sepolia USDC (FiatTokenV2_2) with `cast call`. */
export const SEPOLIA_USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as const;
export const SEPOLIA_USDC_DOMAIN_SEPARATOR = "0xb90e5057db141a932946e64d09ccb7ffc9b00bd79fec26f698d29af0c83320a6" as const;

/**
 * Code of an EOA carrying an EIP-7702 delegation (`0xef0100 || delegate`), written out rather than
 * built with `delegationDesignator` so a regression there cannot hide one in the code check.
 */
export const EIP7702_DELEGATED_CODE: Hex = "0xef01000000000000000000000000000000000000001234";

const ethCallParams = z.tuple([z.object({ data: z.string() })]).rest(z.unknown());

function answerUsdcCall(data: Hex): Hex {
  const { functionName } = decodeFunctionData({ abi: erc2612Abi, data });
  switch (functionName) {
    case "DOMAIN_SEPARATOR":
      return encodeFunctionResult({ abi: erc2612Abi, functionName, result: SEPOLIA_USDC_DOMAIN_SEPARATOR });
    case "nonces":
      return encodeFunctionResult({ abi: erc2612Abi, functionName, result: 0n });
    case "PERMIT_TYPEHASH":
      return encodeFunctionResult({ abi: erc2612Abi, functionName, result: ERC2612_PERMIT_TYPEHASH });
    case "name":
      return encodeFunctionResult({ abi: erc2612Abi, functionName, result: "USDC" });
    case "version":
      return encodeFunctionResult({ abi: erc2612Abi, functionName, result: "2" });
    default:
      throw new Error(`execution reverted: USDC has no ${functionName}`);
  }
}

/**
 * Sepolia USDC's EIP-2612 surface behind a real viem client. The owner's code can change between
 * reads, like an EOA that signs an EIP-7702 authorization after the approval plan was built.
 */
export function fakeUsdcChain(initialOwnerCode?: Hex) {
  let ownerCode = initialOwnerCode;
  const getCodeCalls: Address[] = [];
  const client: PublicClient = createPublicClient({
    chain: sepolia,
    transport: custom(
      {
        async request({ method, params }: { method: string; params?: unknown }) {
          if (method === "eth_chainId") return toHex(sepolia.id);
          if (method === "eth_call") {
            const [{ data }] = ethCallParams.parse(params);
            if (!isHex(data)) throw new Error("eth_call data must be hex");
            return answerUsdcCall(data);
          }
          throw new Error(`unexpected RPC ${method}`);
        },
      },
      { retryCount: 0 },
    ),
  }).extend(() => ({
    async getCode({ address }: GetCodeParameters): Promise<GetCodeReturnType> {
      getCodeCalls.push(address);
      return ownerCode;
    },
  }));

  return {
    client,
    getCodeCalls,
    setOwnerCode(code: Hex | undefined) {
      ownerCode = code;
    },
  };
}
