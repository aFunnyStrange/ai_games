"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

// Keep a target in range and start off cooldown. Timings are deliberately
// checked against the expected 30 Hz shot trace, independently of the cards.
function trace(id, ticks, air=false, beforeTick) {
  const s = Sim.create({sandbox:true,ai:false,seed:444});
  s.units = [];
  function add(type,side,dx) {
    s.units.push({id:type,uid:s.nextUid++,side,x:Sim.WIDTH/2+dx,y:Sim.catalog[type].altitude,
      hp:100000,maxHp:100000,holding:false,moving:false,cooldown:side?10000:0,auxCooldown:side?10000:0});
  }
  add(id,0,0);
  add("wall",1,154);
  if (air) add("fortress",1,130);
  Sim.updateVision(s);
  const result = {air:[],ground:[],muzzles:[],barrels:[]};
  while (s.tick<ticks) {
    beforeTick?.(s.tick+1,s);
    const seq = s.seq;
    Sim.step(s,1/30);
    for (const e of s.events) if (e.seq>seq && e.type==="shot" && e.side===0) {
      result[e.ty>100?"air":"ground"].push(s.tick);
      result.muzzles.push(e.y);
      result.barrels.push(e.barrel);
    }
  }
  return result;
}

test("each superheavy barrel reloads from its own shot for three consecutive cycles",()=>{
  const gun=trace("apocalypse",160);
  assert.deepEqual(gun.ground,[1,6,75,80,148,153]);
  assert.deepEqual(gun.barrels,[0,1,0,1,0,1]);
  const [first,second]=gun.muzzles;
  assert.ok(first>second,"barrel 0 must fire above barrel 1 in world coordinates");
  assert.deepEqual(gun.muzzles,[first,second,first,second,first,second]);
});

test("independent reload clocks stay within one 30 Hz tick of the intended cadence for a minute",()=>{
  const gun=trace("apocalypse",1800);
  assert.equal(gun.ground.length,50);
  gun.ground.forEach((tick,i)=>{
    const scheduled=Math.floor(i/2)*2.45+(i%2)*.16;
    const error=(tick-1)/30-scheduled;
    assert.ok(error>=-1e-8 && error<1/30,`shot ${i+1} drifted by ${error}s`);
  });
});

test("when a target reappears the ready barrel fires immediately without resetting the other",()=>{
  const gun=trace("apocalypse",112,false,(tick,s)=>{
    const [tank,wall]=s.units;
    tank.guard=true;
    if (tick===2 || tick===31) {
      wall.x=tank.x+(tick===2?1400:154);
      Sim.updateVision(s);
    }
  });
  // Barrel B waited for a target after the five-tick stagger. Its reload
  // starts on tick 31, while A's next shot still falls on tick 75.
  assert.deepEqual(gun.ground,[1,31,75,105]);
  assert.deepEqual(gun.barrels,[0,1,0,1]);
  const [first,second]=gun.muzzles;
  assert.notEqual(first,second);
  assert.deepEqual(gun.muzzles,[first,second,first,second]);
});

test("the interceptor still reloads after the final missile in a three-shot burst",()=>{
  assert.deepEqual(trace("bastion",80,true).air,[1,5,9,51,55,59]);
});

test("mobile and fixed rocket salvos count their next cycle from the first launch",()=>{
  assert.deepEqual(trace("volley",130).ground,[1,3,6,8,11,118,120,123,125,128]);
  assert.deepEqual(trace("battery",130).ground,[1,3,6,8,11,108,110,113,115,118]);
});

test("six releases per bomber pass and independent automatic fire clocks",()=>{
  assert.deepEqual(trace("bomber",100).ground,[1,4,7,10,13,16]);
  assert.deepEqual(trace("tower",30).ground,[1,4,7,10,13,16,19,22,25,28]);
  const ship = trace("fortress",78,true);
  assert.deepEqual(ship.ground,[1,73]);
  assert.deepEqual(ship.air.slice(0,6),[1,5,9,13,17,21]);
});
