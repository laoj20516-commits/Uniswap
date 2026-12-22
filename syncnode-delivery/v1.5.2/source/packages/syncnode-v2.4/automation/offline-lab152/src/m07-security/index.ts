export const validChallenge=(expected:string,actual:string,until:number,now=Date.now())=>expected!==''&&expected===actual&&now<until;
