import 'hardhat/types/config';

/**
 * Local HardhatUserConfig patches for this package.
 *
 * The monorepo root also installs `hardhat` / `@typechain/hardhat`. The IDE can
 * typecheck these configs against a HardhatUserConfig that was never merged with
 * the package-local plugin augmentations, which surfaces as TS2353 on `typechain`.
 * Declaring the fields here keeps the language service and `tsc` aligned.
 */
declare module 'hardhat/types/config' {
  interface HardhatUserConfig {
    typechain?: {
      outDir?: string;
      target?: string;
      alwaysGenerateOverloads?: boolean;
      discriminateTypes?: boolean;
      tsNocheck?: boolean;
      externalArtifacts?: string[];
      dontOverrideCompile?: boolean;
      node16Modules?: boolean;
    };
    etherscan?: {
      apiKey?: string | Record<string, string>;
      customChains?: Array<{
        network: string;
        chainId: number;
        urls: { apiURL: string; browserURL: string };
      }>;
    };
  }
}

export {};
