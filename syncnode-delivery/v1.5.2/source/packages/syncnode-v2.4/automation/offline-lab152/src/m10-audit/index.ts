import {createHash} from 'node:crypto';
export const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export function verifyRows(rows:{seq:number,body:string,digest:string}[]){let previous='GENESIS';let valid=true;for(const [i,r] of rows.entries()){try{valid=valid&&r.seq===i+1&&JSON.parse(r.body).previous===previous&&hash(r.body)===r.digest;}catch{valid=false;}previous=r.digest;}return valid;}
