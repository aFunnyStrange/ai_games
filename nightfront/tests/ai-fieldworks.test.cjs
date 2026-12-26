"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const anchor=Sim.LINES[0], tick=1/30;
function add(s,id,side,offset){
  const d=Sim.catalog[id];
  const u={id,side,uid:s.nextUid++,hp:d.hp,maxHp:d.hp,y:d.altitude,x:Sim.WIDTH-anchor-offset,
    cooldown:100,holding:false,moving:false};
  if(!d.speed)u.slot=side?anchor+offset:u.x;
  s.units.push(u);
  return u;
}
// Isolate one purchase after the opening, with normal costs, sight and placement.
function ready(level){
  const s=Sim.create({difficulty:level,seed:84});
  s.time=120;s.tick=3600;
  for(const u of s.units)u.cooldown=100;
  s.teams[1].gold=500;
  Object.assign(s.ai,{buyAt:0,waveAt:Infinity,fortAt:Infinity,siteAt:Infinity,line:1,chargeAt:Infinity});
  for(const [i,id] of ["mine","factory","radar","tower"].entries()){
    const u=add(s,id,1,-410+i*55);
    if(i<2)u.stacks=24;
  }
  return s;
}
function decide(s){
  Sim.updateVision(s);
  Sim.step(s,tick);
  return s.teams[1].queue.at(-1);
}
for(let level=0;level<5;level++){
  test("visible utility sites call for artillery, hidden ones stay unknown "+level,()=>{
    for(const [id,gun] of [["landmine","howitzer"],["scrambler","volley"]]){
      const s=ready(level),hidden=ready(level);
      add(s,id,0,240);
      add(hidden,id,0,2400);
      assert.equal(decide(s)?.id,gun,id);
      decide(hidden);
      assert.equal(hidden.ai.intel.minefield,undefined);
      assert.equal(hidden.ai.intel.interference,undefined);
    }
  });
  test("garrison places live mines and avoids duplicate jammer coverage "+level,()=>{
    const s=ready(level);
    s.ai.siteAt=0;
    add(s,"tank",0,350);
    const order=decide(s);
    assert.equal(order?.id,"landmine");
    assert.ok(order.position>anchor && order.position<=s.teams[1].buildEdge);
    const t=ready(level);
    t.ai.siteAt=0;
    const jammer=decide(t);
    assert.equal(jammer?.id,"scrambler");
    assert.ok(Math.abs(jammer.position-anchor)<=200);
    const repeat=ready(level);
    add(repeat,"scrambler",1,-90);
    repeat.ai.siteAt=0;
    assert.notEqual(decide(repeat)?.id,"scrambler");
  });
  test("counter a column with shock and dense infantry with frost or strafing "+level,()=>{
    const s=ready(level);
    add(s,"tank",0,270);add(s,"behemoth",0,290);
    assert.equal(decide(s)?.id,"coil");
    for(const extra of [[],["cryo"],["cryo","flak"]]){
      const t=ready(level);
      for(let i=0;i<7;i++)add(t,"rifle",0,270+i*8);
      if(extra.includes("cryo"))add(t,"cryo",1,-200);
      if(extra.includes("flak"))add(t,"flak",0,230);
      const choice=decide(t)?.id;
      if(extra.length===2)assert.notEqual(choice,"fighter");
      else assert.equal(choice,extra.length?"fighter":"cryo");
    }
  });
  test("artillery focuses a visible trap ahead of lower-priority targets "+level,()=>{
    const s=ready(level),gun=add(s,"howitzer",1,-35);
    add(s,"wall",0,140);
    const trap=add(s,"landmine",0,230);
    gun.cooldown=0;
    decide(s);
    assert.equal(gun.focusUid,trap.uid);
    s.ai.buyAt=Infinity;
    Sim.step(s,1.4);
    assert.equal(trap.hp,0);
  });
}
