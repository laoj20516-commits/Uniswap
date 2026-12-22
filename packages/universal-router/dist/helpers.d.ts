import { BigNumber } from 'ethers';

declare function expandTo18DecimalsBN(n: number): BigNumber;
declare function expandTo6DecimalsBN(n: number): BigNumber;

export { expandTo18DecimalsBN, expandTo6DecimalsBN };
