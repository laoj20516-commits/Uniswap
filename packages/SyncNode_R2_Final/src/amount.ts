export const UINT48_MAX = (1n << 48n) - 1n;
export const UINT160_MAX = (1n << 160n) - 1n;
export const UINT256_MAX = (1n << 256n) - 1n;

export class NumericBoundsError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = "NumericBoundsError";
  }
}

export function uint48(value: bigint, name = "value"): bigint {
  if (value < 0n || value > UINT48_MAX) {
    throw new NumericBoundsError(`${name} must fit uint48`);
  }
  return value;
}

export function uint160(value: bigint, name = "value"): bigint {
  if (value < 0n || value > UINT160_MAX) {
    throw new NumericBoundsError(`${name} must fit uint160`);
  }
  return value;
}

export function positiveUint160(value: bigint, name = "amount"): bigint {
  uint160(value, name);
  if (value === 0n) throw new NumericBoundsError(`${name} must be greater than zero`);
  return value;
}

/** Permit2 / policy amounts must be finite — uint160.max is rejected as an implicit “unlimited”. */
export function finitePositiveUint160(value: bigint, name = "amount"): bigint {
  positiveUint160(value, name);
  if (value === UINT160_MAX) {
    throw new NumericBoundsError(`${name} must be a finite permit amount (uint160.max rejected)`);
  }
  return value;
}

export function uint256(value: bigint, name = "value"): bigint {
  if (value < 0n || value > UINT256_MAX) {
    throw new NumericBoundsError(`${name} must fit uint256`);
  }
  return value;
}
