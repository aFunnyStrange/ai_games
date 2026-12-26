"use strict";
// Short field exercise. Uses normal player income, commands and fog. Reads
// simulator telemetry only after each decision to measure actual utilization.
const assert=require("node:assert/strict");
const {createPlayer}=require("./ai-benchmark.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const seed=2654435769;
function exercise(difficulty,plan){
  const s=Sim.create({difficulty,seed}),player=createPlayer(Sim,plan,seed);
  let next=55;
  const spotted=new Set();
  while(s.winner===null && s.time<300){
    const view=Sim.playerView(s,0),t=view.teams[0];
    let action;
    if(view.time>=next && t.queue.length<2){
      const edge=t.buildEdge;
      for(const id of ["scrambler","landmine"]){
        const x=id==="landmine"?edge:Math.min(edge,Sim.defensePoint(t)??edge)+40;
        if(view.units.some(u=>u.side===0 && u.id===id && Math.abs(u.x-x)<450))continue;
        const position=Sim.previewSite(view,0,id,x);
        if(position==null || Math.abs(position-x)>150 || Sim.reason(view,0,id,position))continue;
        action={type:"buy",id,position};
        next=view.time+20;
        break;
      }
    }
    action??=player.decide(view);
    if(action)assert.equal(Sim.command(s,0,action),"");
    Sim.step(s,1);
    for(const key of ["minefield","interference"])if(s.ai.intel?.[key]>0)spotted.add(key);
  }
  const sites=s.teams.map(({stats})=>({mines:stats.orders.landmine||0,jammers:stats.orders.scrambler||0,
    damage:stats.byUnit.landmine||0}));
  return {difficulty,plan,time:s.time,sites,spotted:[...spotted],lines:s.teams.map(t=>t.line)};
}
for(let i=0;i<5;i++)for(const plan of ["assault","combined"])console.log(JSON.stringify(exercise(i,plan)));
