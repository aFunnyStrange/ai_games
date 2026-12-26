"use strict";
// Run each revision in its own process with NF_ASSETS pointing at its assets.
const path=require("node:path");
const {experiments,run,pairStats}=require("./roster-mixed.cjs");
const assets=path.resolve(process.env.NF_ASSETS||path.join(__dirname,"../app/src/main/assets"));
const ids=["airship","fortress"];
const {args}=experiments({assets,ids,vs:["infantry","spear","combined","fleet","rush"],distances:[240,600],seconds:24});
args.tasks=args.tasks.filter(([id])=>ids.some(ship=>id.endsWith("-"+ship)));
const pairs=run(args);
for(const ship of ids){
  const mixed=pairStats(pairs.filter(p=>p.a.endsWith("-"+ship)).flatMap(p=>p.rows));
  const damage={};
  for(const id of ["tank","maus","fighter","bastion","sam","flakTower","heli"]){
    let total=0;
    for(const x of [120,300])for(const side of [0,1]){
      const rows=[[{id:ship,x,count:1}],[{id,x,count:1}]];
      const s=Sim.training(side?rows.reverse():rows,30);
      Sim.step(s,30);
      total+=s.teams[side].stats.byUnit[ship]||0;
    }
    damage[id]=Math.round(total/4);
  }
  // Same treasury and preparation window. A factory-free queue can build
  // five airships or four fortresses. Combat lasts 12 seconds from deployment.
  const budget=1900,card=Sim.catalog[ship],count=Math.floor(budget/card.cost);
  const ready=card.time+(count-1)*Math.max(card.time,card.cooldown);
  const ground={};
  for(const id of ["maus","lancer","flak","sam","rocket"]){
    let output=0,hp=0;
    for(const x of [120,300])for(const side of [0,1]){
      const rows=[[{id:ship,x,count}],[{id,x,count:id==="maus"?5:8}]];
      const s=Sim.training(side?rows.reverse():rows,30);
      Sim.step(s,12);
      output+=s.teams[side].stats.byUnit[ship]||0;
      hp+=s.units.filter(u=>u.side===side && u.hp>0).reduce((n,u)=>n+u.hp,0);
    }
    ground[id]=[Math.round(output/4),Math.round(hp/4)];
  }
  console.log({ship,cost:card.cost,count,ready,ground,mixed,damage});
}
