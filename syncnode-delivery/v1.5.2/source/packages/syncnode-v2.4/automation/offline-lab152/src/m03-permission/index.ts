export const isActive=(active:boolean,until:number,now=Date.now())=>active&&now<until;
