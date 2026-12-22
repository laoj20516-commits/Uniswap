// Resolves the bare 'ethers' import of the delivered wallet-client.mjs to the vendored UMD build
// (ethers 6.17.0, loaded before any module script), so the browser runs that file unchanged.
const { AbiCoder, keccak256, TypedDataEncoder } = globalThis.ethers;
export { AbiCoder, keccak256, TypedDataEncoder };
