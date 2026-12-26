"use strict";
// Single-worker mirror trials. Replace damage dealers instead of adding free guards.
const fs=require("node:fs"),os=require("node:os"),assert=require("node:assert/strict");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const row=(id,x,count=1)=>({id,x,count});
const rows=[];
for(const rear of ["volley","howitzer","breaker"])for(const n of [0,1,2,3])
for(const front of [80,150,280])for(const depth of [65,145])for(const side of [0,1]){
  const team=[row("maus",front,3),row("breaker",front+60,2),row("lancer",front+85,5-n)];
  if(n)team.push(row("aegis",front+90,n));
  const other=[row("maus",front,3),row(rear,front+depth,Math.round(1900/Sim.catalog[rear].cost))];
  const cost=Sim.rangeCost(team).cost,enemyCost=Sim.rangeCost(other).cost;
  assert(Math.abs(cost-enemyCost)/enemyCost<.06);
  const s=Sim.training(side?[other,team]:[team,other],60);
  const guards=s.units.filter(u=>u.id==="aegis");
  const targets=s.units.filter(u=>u.side!==side&&u.id===rear);
  const tanks=s.units.filter(u=>u.side===side&&u.id==="maus");
  let shots=0,seq=0;
  while(s.winner===null){
    Sim.step(s,.25);
    for(const e of s.events)if(e.seq>seq && e.type==="shot"&&e.side!==side&&e.id===rear)shots++;
    seq=s.seq;
  }
  const blocks=guards.reduce((v,u)=>v+(u.blocks||0),0);
  assert(blocks<=shots&&((n && rear!=="breaker")||!blocks));
  rows.push({rear,n,front,depth,side,cost,enemyCost,shots,blocks,
    result:s.winner===side?"win":s.winner===2?"draw":"loss",
    damage:s.teams[1-side].stats.byUnit[rear]||0,tankHp:tanks.reduce((v,u)=>v+u.hp,0),
    dead:targets.filter(u=>u.hp<=0).length,seconds:s.time});
}
for(const rear of ["volley","howitzer","breaker"])for(const n of [0,1,2,3]){
  const group=rows.filter(r=>r.rear===rear&&r.n===n);
  const sum=key=>group.reduce((v,r)=>v+r[key],0);
  console.log(rear,n,group.filter(r=>r.result==="win").length,"wins",group.filter(r=>r.result==="draw").length,"draws",
    sum("blocks")+"/"+sum("shots"),"blocked",Math.round(sum("damage")/group.length),"rear damage");
}
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(rows));
