"use strict";
// Deterministic tactical range. Each cell plays both sides, no AI or supply rolls.
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const row=(id,x,count)=>({id,x,count});
const air=process.argv.includes("--air");
const rows=[],arms=["old","priority","cruise","both","guard","emp"];
function play(arm,id,rear,n,distance,depth,side){
  Sim.catalog[id].counterBattery=arm!=="old" && arm!=="cruise";
  const count=Math.round(n*Sim.catalog[id].cost/Sim.catalog[rear].cost);
  const teams=[[row("maus",distance/2,Math.round(n/2.5)),row(id,distance/2+65,n)],
    [row("maus",distance/2,Math.round(n/2.5)),row(rear,distance/2+depth,count)]];
  if(air)for(const team of teams)team.push(row("carrier",distance/2+175,1),row("bastion",distance/2+110,1),row("fighter",distance/2+200,1));
  const [cost,enemyCost]=teams.map(r=>Sim.rangeCost(r).cost);
  if(Math.abs(cost-enemyCost)/cost>.061)throw Error("Cost mismatch");
  const s=Sim.training(side?teams.reverse():teams,60);
  const targets=s.units.filter(u=>u.id===rear);
  const team=s.teams[side];
  let fired=false,guarded=false;
  // One cast only. Wait until artillery engages and is visible to our side.
  const cast=(i,skill,pos)=>{
    s.teams[i].energy=80;
    return !Sim.command(s,i,{type:"skill",id:skill,position:pos});
  };
  while(s.winner===null){
    if(!fired && arm!=="old" && arm!=="priority" && s.tick%6===0){
      const seen=targets.filter(u=>u.hp>0&&u.firedUntil>s.time&&Sim.visible(s,side,u));
      if(seen.length){
        const x=seen.reduce((a,u)=>a+u.x,0)/seen.length;
        fired=cast(side,arm==="emp"?"emp":"cruise",side?Sim.WIDTH-x:x);
      }
    }
    if(arm==="guard"&&!guarded&&s.cruises?.[0]?.start+.5<=s.time){
      const x=s.cruises[0].x;
      guarded=cast(1-side,"shield",side?x:Sim.WIDTH-x);
    }
    Sim.step(s,.2);
  }
  assert.equal(fired,!["old","priority"].includes(arm));
  assert.equal(guarded,arm==="guard");
  rows.push({air,arm,id,rear,n,count,cost,enemyCost,distance,depth,side,fired,guarded,
    result:s.winner===side?"win":s.winner===2?"draw":"loss",seconds:s.time,
    airAlive:s.units.filter(u=>u.side===side&&["fighter","bastion","carrier"].includes(u.id)&&u.hp>0).length,
    dead:targets.filter(u=>u.hp<=0).length,damage:team.stats.byUnit.cruise||0});
}
for(const id of ["lancer","missile"])for(const rear of ["volley","howitzer","breaker"])
for(const n of [5,8])for(const distance of [140,260,560])for(const depth of [55,150])
for(const side of [0,1])for(const arm of arms)play(arm,id,rear,n,distance,depth,side);
assert.equal(rows.length,864);
console.log("Wins/draws out of 24, then mean % of enemy rear destroyed:",arms.join(" "));
for(const id of ["lancer","missile"])for(const rear of ["volley","howitzer","breaker"]){
 const sets=arms.map(arm=>rows.filter(r=>r.arm===arm&&r.id===id&&r.rear===rear));
 console.log(id,rear,sets.map(g=>g.filter(r=>r.result==="win").length+"/"+g.filter(r=>r.result==="draw").length).join(" "),
 "kills%",sets.map(g=>Math.round(100*g.reduce((s,r)=>s+r.dead/r.count,0)/g.length)).join(" "));
}
const out=process.argv.slice(2).find(x=>x!=="--air");
if(out)fs.writeFileSync(out,JSON.stringify(rows));
