export const validAmount=(n:number,balance:number)=>Number.isSafeInteger(n)&&n>0&&n<=balance;
