"use strict";
// Local parameter sweep. Don't mutate the game files or the other Tesla weapons.
const path=require("node:path");
const {experiments,run,pairStats}=require("./roster-mixed.cjs");
const assets=path.resolve(__dirname,"../app/src/main/assets");
const {args}=experiments({assets,ids:["storm"],vs:["infantry","spear","combined","fleet","rush"],distances:[240,600],seconds:24});
args.tasks=args.tasks.filter(([id])=>id.endsWith("-storm"));
const {Sim}=globalThis;
function trial(id,count,gap,side,ships=1){
  const rows=[[{id:"storm",x:gap/2,count:ships}],[{id,x:gap/2,count}]];
  const s=Sim.training(side?rows.reverse():rows,30);
  Sim.step(s,30);
  return {win:+(s.winner===side),loss:+(s.winner===1-side),damage:s.teams[side].stats.byUnit.storm||0,seconds:s.time};
}
function duel(id,count,ships=1){
  const trials=(ships>1?[240,1100]:[240,600]).flatMap(gap=>[0,1].map(side=>trial(id,count,gap,side,ships)));
  const sum=k=>trials.reduce((a,r)=>a+r[k],0);
  return {id,count,ships,wins:sum("win"),losses:sum("loss"),damage:sum("damage")/4,seconds:+(sum("seconds")/4).toFixed(2)};
}
const storm=Sim.catalog.storm,original={...storm};
try {
  for(const [damage,chainFactor,chargeSeconds] of [[59,.75,0],[62,.75,0],[59,.82,0],[81,.75,3.9]]){
    Object.assign(storm,{damage,chainFactor,chargeSeconds});
    const pairs=run(args);
    const stats=id=>pairStats(pairs.filter(p=>p.a.startsWith(id)).flatMap(p=>p.rows));
    const duels=[["tank",1],["maus",1],["rifle",3],["rifle",6],["rocket",2],["heavy",2],["flak",1],["flak",2],["lancer",1],["fighter",1],["bastion",1],["fortress",1],["sam",1],["flakTower",1]].map(([id,n])=>duel(id,n));
    const groups=[["sam",4],["flakTower",4],["bastion",3],["fighter",5],["flak",5],["rifle",18]].map(([id,n])=>duel(id,n,3));
    console.log(JSON.stringify({damage,chainFactor,chargeSeconds,groups,foot:stats("foot"),armor:stats("armor"),duels}));
  }
}finally{Object.assign(storm,original)}
