/**
 * EIP-1193 `request` shapes used in Cypress wallet E2E (aligns with `window.ethereum` / MetaMask).
 * @see https://eips.ethereum.org/EIPS/eip-1193
 */
export type EthereumProviderRequestArgs = {
  readonly method: string
  readonly params?: unknown[]
}

export type EthereumRequestFn = (args: EthereumProviderRequestArgs) => Promise<unknown>

export type EthereumRequestStubImplementation = (
  args: EthereumProviderRequestArgs,
  callOriginal: EthereumRequestFn,
) => unknown

/**
 * Stubs `ethereum.request` with a Cypress alias for `cy.get('@alias')` assertions.
 *
 * **Call `.as()` before `.callsFake()`** — `callsFake` returns plain `SinonStub` and drops
 * {@link Cypress.Agent}, which breaks `.as` in typings.
 *
 * @overload
 * @param alias - Cypress alias (e.g. `'walletRequest'`)
 *
 * @overload
 * @param implementationOnly - When no alias is needed for assertions.
 *
 * @see https://docs.cypress.io/api/commands/stub
 */
export function stubEthereumRequest(
  ethereum: Cypress.ApplicationWindow['ethereum'],
  alias: string,
  implementation: EthereumRequestStubImplementation,
): void
export function stubEthereumRequest(
  ethereum: Cypress.ApplicationWindow['ethereum'],
  implementation: EthereumRequestStubImplementation,
): void
export function stubEthereumRequest(
  ethereum: Cypress.ApplicationWindow['ethereum'],
  aliasOrImplementation: string | EthereumRequestStubImplementation,
  implementation?: EthereumRequestStubImplementation,
): void {
  const callOriginal: EthereumRequestFn = ethereum.request.bind(ethereum)

  if (typeof aliasOrImplementation === 'string' && implementation !== undefined) {
    cy.stub(ethereum, 'request')
      .as(aliasOrImplementation)
      .callsFake((args: EthereumProviderRequestArgs) => implementation(args, callOriginal))
    return
  }

  if (typeof aliasOrImplementation === 'function') {
    cy.stub(ethereum, 'request').callsFake((args: EthereumProviderRequestArgs) =>
      aliasOrImplementation(args, callOriginal),
    )
    return
  }

  throw new TypeError('stubEthereumRequest: invalid arguments')
}
