export interface Report {
  scope: 'LAB_ONLY'
  id: string
  stage: string
  balance: number
  active: boolean
  auditValid: boolean
  realBlockchain: false
  history: {stage:string; at:number}[]
}
export function createRun(now?:()=>number, ttl?:number): {
  report(): Report
  act(action:string, expected:string): Report
  close():void
}
export function compatibility():Promise<{rc3:string;rc31:{total:number};rc42:string;transport:string}>
