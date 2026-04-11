import { Interface, LogDescription } from '@ethersproject/abi';
import { TransactionReceipt } from '@ethersproject/abstract-provider';

declare const V2_EVENTS: Interface;
declare const V3_EVENTS: Interface;
declare function parseEvents(iface: Interface, receipt: TransactionReceipt): (LogDescription | undefined)[];
declare function findCustomErrorSelector(iface: any, name: string): string | undefined;

export { V2_EVENTS, V3_EVENTS, findCustomErrorSelector, parseEvents };
