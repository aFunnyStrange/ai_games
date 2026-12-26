"use strict";
const path=require("node:path");
const assets=path.resolve(process.env.NF_ASSETS||path.join(__dirname,"../app/src/main/assets"));
require(path.join(assets,"tactics.js"));
require(path.join(assets,"sim.js"));
const pilots=["heli","gunship"];
for(const ship of pilots){
  const records={};
  for(const id of ["tank","maus","rifle","rocket","heavy","flak","lancer","fighter","bastion","sam","gunship"]){
    if(ship===id)continue;
    let win=0,loss=0,output=0;
    for(const x of [110,300])for(const side of [0,1]){
      const rows=[[{id:ship,x,count:1}],[{id,x,count:1}]];
      const s=Sim.training(side?rows.reverse():rows,30);
      Sim.step(s,30);
      win+=+(s.winner===side);
      loss+=+(s.winner===1-side);
      output+=s.teams[side].stats.byUnit[ship]||0;
    }
    records[id]=[win,loss,Math.round(output/4)];
  }
  // A distant, unarmed obstacle gives the tank a ground objective.
  // Measure damage before the target leaves the aircraft's firing arc.
  const passing=[];
  for(const x of [110,300])for(const side of [0,1]){
    const rows=[[{id:ship,x,count:1},{id:"wall",x:1200,count:1}],[{id:"tank",x,count:1}]];
    const s=Sim.training(side?rows.reverse():rows,30);
    const tank=s.units.find(u=>u.id==="tank");
    Sim.step(s,12);
    passing.push(tank.maxHp-Math.max(0,tank.hp));
  }
  console.log(ship,JSON.stringify(records),"passing",passing);
}
if(process.argv.includes("--mixed")){
  const {experiments,run,pairStats}=require("./roster-mixed.cjs");
  const {args}=experiments({assets,ids:pilots,vs:["infantry","spear","combined","fleet","rush"],distances:[240,600],seconds:24});
  args.tasks=args.tasks.filter(([id])=>pilots.some(ship=>id.endsWith("-"+ship)));
  const pairs=run(args);
  for(const id of pilots)console.log(id,pairStats(pairs.filter(p=>p.a.endsWith("-"+id)).flatMap(p=>p.rows)));
}
