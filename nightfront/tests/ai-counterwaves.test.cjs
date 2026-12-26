"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim:sim }=globalThis;
const tick=1/30;

function nightmare() {
  const s=sim.create({ai:true,difficulty:4,seed:84});
  // Let the real queues and battlefield run, but ask for each purchase
  // explicitly so opening investments don't mask the counter decision.
  s.ai.buyAt=s.ai.waveAt=Infinity;
  s.teams[1].gold=2000;
  for (const u of s.units) u.cooldown=100;
  return s;
}

function decide(s) {
  sim.updateVision(s);
  s.ai.buyAt=0;
  sim.step(s,tick);
  s.ai.buyAt=Infinity;
  return s.teams[1].queue.at(-1);
}

function contact(s,id,distance=225) {
  const d=sim.catalog[id];
  const u={id,uid:s.nextUid++,side:0,hp:d.hp,maxHp:d.hp,y:d.altitude,
    x:sim.WIDTH-sim.defensePoint(s.teams[1])-distance,holding:true,moving:false,cooldown:100};
  s.units.push(u);
  sim.updateVision(s);
  return u;
}

function battery(s,preferred=sim.LINES[0]+90) {
  const position=sim.previewSite(s,1,"sam",preferred);
  assert.notEqual(position,null);
  assert.equal(sim.command(s,1,{type:"buy",id:"sam",position}),"");
  sim.step(s,sim.catalog.sam.cooldown);
  const sam=s.units.find(u=>u.side===1 && !u.line && u.id==="sam" && u.slot===position);
  assert.ok(sam);
  sam.cooldown=100;
  return sam;
}

function destroy(s,unit) {
  unit.hp=0;
  sim.step(s,tick);
  assert.ok(!s.units.includes(unit));
}

test("Nightmare adds a net beside a SAM only after two distinct visible Kamikaze Fighter dives",()=>{
  const s=nightmare(), sam=battery(s);
  const first=contact(s,"kamikaze",305), hidden=contact(s,"kamikaze",2800);
  assert.equal(sim.command(s,0,{type:"charge"}),"");
  const reserve=contact(s,"kamikaze",205);
  assert.ok(first.ramming && hidden.ramming && reserve.holding && !reserve.ramming);
  assert.ok(sim.visible(s,1,first) && sim.visible(s,1,reserve) && !sim.visible(s,1,hidden));
  for (let i=0;i<4;i++) {
    decide(s);
    assert.deepEqual(Object.keys(s.ai.raids),[String(first.uid)]);
  }
  assert.equal(s.teams[1].stats.orders.harpoon,undefined);
  // A remembered dive and a later one count even without simultaneous contact.
  first.x=500;
  sim.step(s,s.teams[1].queue[0]?.left||0);
  assert.equal(sim.command(s,0,{type:"charge"}),"");
  sim.updateVision(s);
  assert.ok(!sim.visible(s,1,first) && !sim.visible(s,1,hidden) && sim.visible(s,1,reserve));
  const order=decide(s);
  assert.deepEqual(Object.keys(s.ai.raids),[String(first.uid),String(reserve.uid)]);
  assert.equal(order.id,"harpoon");
  assert.ok(Math.abs(order.position-sam.slot)<=240);
});

test("Nightmare follows the first mobile counter to two Bomb Cars with a pulse tower",()=>{
  const s=nightmare();
  const cars=[contact(s,"ram",215),contact(s,"ram",290)];
  assert.equal(sim.command(s,0,{type:"charge"}),"");
  assert.ok(cars.every(u=>sim.visible(s,1,u)));
  assert.equal(decide(s).id,"hunter");
  sim.step(s,sim.catalog.hunter.time);
  assert.equal(decide(s).id,"jammer");
});

function losePair(s,wait=0,secondSite) {
  const first=battery(s);
  destroy(s,first);
  assert.equal(s.ai.exposedAA,undefined);
  sim.step(s,wait);
  const second=battery(s,secondSite??first.slot);
  destroy(s,second);
  return second.slot;
}

function airResponse(s) {
  const aircraft=contact(s,"fighter");
  assert.ok(sim.visible(s,1,aircraft));
  assert.equal(sim.buyCooldown(s,1,"sam"),0);
  return decide(s);
}

test("two recent losses on the same SAM site prompt mobile AA for 24 seconds",()=>{
  for (const wait of [0,23,24]) {
    const s=nightmare(), slot=losePair(s);
    assert.equal(s.ai.exposedAA.slot,slot);
    sim.step(s,wait);
    assert.equal(airResponse(s).id,wait<24?"flak":"sam");
  }
});

test("SAM exposure stays local after the front retreats to the next line",()=>{
  const s=nightmare();
  losePair(s);
  for (const u of s.units) if (u.side===1 && u.line===1) u.hp=0;
  sim.step(s,tick);
  assert.equal(s.teams[1].line,2);
  assert.ok(s.ai.exposedAA.until>s.time);
  const order=airResponse(s);
  assert.equal(order.id,"sam");
  assert.ok(Math.abs(order.position-sim.LINES[1])<550);
});

test("the SAM loss window ends at 22 seconds and ignores distant losses",()=>{
  const boundary=22-sim.catalog.sam.cooldown-tick;
  for (const [wait,position,expected] of [[boundary-tick,undefined,"flak"],[boundary,undefined,"sam"],[0,sim.LINES[0]-800,"sam"]]) {
    const s=nightmare();
    losePair(s,wait,position);
    assert.equal(airResponse(s).id,expected);
  }
});

test("a destroyed preset SAM does not count as a player-built SAM loss",()=>{
  const s=nightmare();
  const initial=s.units.find(u=>u.side===1 && u.line===1 && u.id==="sam");
  destroy(s,initial);
  assert.equal(s.ai.lastSamLoss,undefined);
  destroy(s,battery(s,initial.slot));
  assert.equal(s.ai.exposedAA,undefined);
  assert.equal(airResponse(s).id,"sam");
});

test("Nightmare only counters a scouted Maus and sniper screen, respecting mobile AA",()=>{
  for(const aa of [false,true]){
    const s=nightmare();
    contact(s,"maus",180);
    contact(s,"sniper",300);
    if(aa)contact(s,"flak",260);
    assert.equal(decide(s).id,"behemoth");
    sim.step(s,6.2);
    assert.equal(decide(s).id,aa?"volley":"bomber");
  }
  const s=nightmare();
  contact(s,"maus",180);
  contact(s,"sniper",1400);
  decide(s);
  assert.equal(s.ai.intel.screened,undefined);
  assert.equal(s.ai.breakScreenAt,undefined);
});

test("Nightmare siege pairs a Maus with two sniper squads, including queued orders",()=>{
  const s=nightmare();
  Object.assign(s.ai,{plan:"siege",reviewAt:999,builds:2});
  s.teams[1].gold=5000;
  const bought=[];
  for(let i=0;i<14;i++){
    const q=decide(s);
    if(!q)break;
    bought.push(q.id);
    sim.step(s,q.left+.1);
    if(bought.filter(id=>id==="sniper").length===2)break;
  }
  assert.ok(bought.includes("maus") && bought.indexOf("maus")<bought.indexOf("sniper"),bought);
  assert.equal(bought.filter(id=>id==="sniper").length,2,bought);
});

test("Nightmare moves faster sniper squads behind a marching Maus",()=>{
  const s=nightmare();
  s.teams[1].gold=0;
  const x=sim.WIDTH-sim.LINES[0]-150;
  const tank={...contact(s,"maus"),x,side:1,holding:false};
  s.units.pop();
  const marksman={...contact(s,"sniper"),x:x+180,side:1};
  s.units.pop();
  s.units.push(tank,marksman);
  s.ai.buyAt=0;
  for(let i=0;i<15;i++){
    sim.step(s,1);
    assert.ok(marksman.x-tank.x>55 && marksman.x-tank.x<240,marksman.x-tank.x);
  }
  assert.ok(tank.x<x-350 && marksman.x<x-200);
});
