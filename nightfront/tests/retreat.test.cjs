"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
const frontline = sim.LINES[0];
const local = (side,x) => side ? sim.WIDTH-x : x;
const army = (s,side) => s.units.filter(u=>u.side===side && sim.catalog[u.id].speed);
const order = (s,side,type,extra={}) => assert.equal(sim.command(s,side,{type,...extra}),"");
const match = () => {
  const s = sim.create({ai:false,seed:84});
  for (const team of s.teams) team.gold = 10000;
  s.supplyPlan.nextAt = 999;
  return s;
};
function recruit(s,side,id) {
  const first = s.nextUid;
  order(s,side,"buy",{id});
  sim.step(s,sim.catalog[id].time);
  const group = s.units.filter(u=>u.side===side && u.uid>=first && u.id===id);
  assert.equal(group.length,sim.catalog[id].squad || 1);
  return group;
}
function breach(s,side,line) {
  for (const u of s.units) if (u.side===side && u.line===line) u.hp=0;
  sim.step(s,1/30);
  assert.equal(s.teams[side].line,line+1);
}

for (const side of [0,1]) {
  test("retreat both orders and guards on side "+side+" without moving buildings or granting energy", () => {
    const s = match();
    const [tank,rifle] = army(s,side);
    const [tower] = recruit(s,side,"tower");
    recruit(s,side,"heli");
    recruit(s,side,"fortress");
    recruit(s,side,"sapper");
    recruit(s,side,"ram");
    order(s,side,"attack");
    order(s,side,"charge");
    const troops = army(s,side);
    const start=frontline+540;
    for (const u of troops) u.x = local(side,start);
    order(s,side,"move",{ids:[tank.uid],position:start+700});
    rifle.guard = true;
    const energy = s.teams[side].energy, x = tower.x;
    const other = structuredClone(army(s,1-side));
    order(s,side,"retreat");
    assert.deepEqual(army(s,1-side),other);
    assert.equal(s.teams[side].energy,energy);
    assert(troops.every(u=>u.retreating && !u.post && !u.guard && local(side,u.destination)<sim.LINES[0]));
    const view = JSON.parse(JSON.stringify(sim.playerView(s,side)));
    assert.deepEqual(army(view,side).map(u=>u.destination),troops.map(u=>u.destination));
    assert.equal(sim.chargeCount(view,side),2);
    sim.step(s,1);
    assert(troops.every(u=>local(side,u.x)<start));
    sim.step(s,25);
    assert(troops.every(u=>!u.retreating && u.guard && !u.moving && u.destination===undefined));
    assert.equal(tower.x,x);
    assert(!tower.retreating);
    const before = s.teams[side].energy;
    order(s,side,"attack");
    assert(troops.filter(u=>sim.catalog[u.id].suicide).every(u=>u.guard));
    order(s,side,"charge");
    assert(troops.every(u=>!u.guard && !u.retreatLine));
    assert.equal(s.teams[side].energy,before);
  });

  test("side "+side+" redirects at a fallen line in motion or on guard, including the last stand", () => {
    const s=match();
    order(s,side,"attack");
    const [tank,rifle] = army(s,side);
    const rally=frontline-660;
    for (const u of army(s,side)) u.x=local(side,frontline+440);
    order(s,side,"retreat");
    order(s,side,"move",{ids:[rifle.uid],position:rally});
    breach(s,side,1);
    assert.equal(tank.retreatLine,2);
    assert(local(side,tank.destination)<sim.LINES[1]);
    assert.equal(local(side,rifle.destination),rally);
    sim.step(s,42);
    assert(tank.guard && !tank.retreating);
    breach(s,side,2);
    assert(tank.retreating && local(side,tank.destination)<sim.LINES[2]);
    assert.equal(local(side,rifle.x),rally);
    breach(s,side,3);
    assert.equal(tank.retreatLine,4);
    assert(local(side,tank.destination)<=345);
    sim.step(s,Math.ceil(sim.LINES[1]/sim.catalog[tank.id].speed));
    assert(tank.guard && !tank.retreating && local(side,tank.x)<345);
  });

  test("side "+side+" withdraws at normal speed through an unexplored gap under fire", () => {
    const s=match();
    const tank=army(s,side)[0], enemy=army(s,1-side)[1];
    breach(s,1-side,1);
    order(s,side,"attack",{ids:[tank.uid]});
    const start = sim.GAPS[0].mark+90;
    tank.x=local(side,start);
    enemy.x=local(side,start+90);
    enemy.holding=false;
    enemy.guard=true;
    enemy.cooldown=0;
    Object.assign(tank,{intercept:enemy.x,counterUid:enemy.uid,focusUid:enemy.uid,returnX:tank.x});
    order(s,side,"retreat");
    sim.step(s,1);
    assert(tank.hp < tank.maxHp);
    assert(Math.abs(local(side,tank.x) - (start-sim.catalog.tank.speed))<1e-7);
    assert(!tank.focusUid && !tank.counterUid && !tank.intercept && !tank.returnX);
    assert.equal(s.teams[side].scouting[0],0);
    order(s,side,"attack");
    assert(!tank.retreating && !tank.destination && !tank.retreatLine);
  });
}

test("a fresh reserve earns its deployment bonus only once, including reissued mid-retreat charges",()=>{
  const s = match();
  const squad = recruit(s,0,"sapper");
  const before = s.teams[0].energy;
  for (let i=0;i<4;i++) {
    order(s,0,"retreat");
    order(s,0,"retreat");
    assert.equal(sim.chargeCount(s,0),1);
    assert(squad.every(u=>u.retreating && !u.followUid));
    order(s,0,"attack");
    assert(squad.every(u=>!u.retreating && u.followUid && (u.holding || u.guard)));
    assert.equal(sim.chargeCount(s,0),1);
    assert.equal(s.teams[0].energy,before+(i===0?21:28));
    order(s,0,"charge");
    assert(squad.every(u=>!u.retreating && !u.destination && !u.followUid && u.followX===undefined));
    assert.equal(s.teams[0].energy,before+28);
  }
});

test("flybys turn back in the air and wait at headquarters with no recall healing or bonus exploit",()=>{
  const s=match(), side=1;
  const [fighter] = recruit(s,side,"fighter");
  const [bomber] = recruit(s,side,"bomber");
  order(s,side,"attack");
  fighter.hp-=70;
  bomber.hp-=80;
  const start=frontline+sim.SCREEN;
  for (const u of [fighter,bomber]) u.x=local(side,start);
  order(s,side,"retreat");
  sim.step(s,.5);
  assert([fighter,bomber].every(u=>local(side,u.x)<start && !u.returning));
  order(s,side,"attack",{ids:[fighter.uid]});
  const x = fighter.x;
  sim.step(s,.25);
  assert(fighter.x<x && bomber.retreating);
  order(s,side,"retreat");
  sim.step(s,5);
  assert([fighter,bomber].every(u=>u.returning));
  const until = bomber.returnAt;
  order(s,side,"retreat");
  assert.equal(until,bomber.returnAt);
  sim.step(s,6);
  assert([fighter,bomber].every(u=>u.holding && !u.retreating && !u.returning &&
    local(side,u.x)<sim.SCREEN));
  assert.notEqual(fighter.x,bomber.x);
  assert.equal(fighter.hp,fighter.maxHp-70);
  assert.equal(bomber.hp,bomber.maxHp-80);
  const energy=s.teams[side].energy;
  order(s,side,"attack");
  assert.equal(s.teams[side].energy,energy);
});

for (const side of [0,1]) test("side "+side+" cancels the rest of a bomb run and parks until ordered",()=>{
  const s=match();
  const [jet]=recruit(s,side,"bomber");
  const start=frontline+sim.SCREEN;
  jet.x=local(side,start);
  const target=army(s,1-side)[0];
  Object.assign(target,{x:local(side,start+160),holding:false,guard:true,cooldown:999});
  order(s,side,"attack",{ids:[jet.uid]});
  sim.step(s,1/30);
  assert.equal(jet.dropped,1);
  const before=target.hp;
  order(s,side,"retreat");
  sim.step(s,.8);
  assert.equal(jet.dropped,1);
  assert(target.hp<before,"the bomb already in flight still lands");
  assert(local(side,jet.x)<start);
  sim.step(s,22);
  assert(jet.holding && !jet.returning && local(side,jet.x)<sim.SCREEN);
  const parked=jet.x;
  sim.step(s,5);
  assert.equal(jet.x,parked);
  order(s,side,"attack");
  sim.step(s,.5);
  assert(!jet.holding && local(side,jet.x)>local(side,parked));
});

test("an existing turnaround keeps its remaining time, applies ordinary repair once and then parks",()=>{
  const s=match();
  const [jet]=recruit(s,0,"fighter");
  order(s,0,"attack",{ids:[jet.uid]});
  Object.assign(jet,{hp:100,returning:true,returnAt:s.time+2});
  order(s,0,"retreat");
  breach(s,0,1);
  sim.step(s,1);
  assert(jet.returning);
  sim.step(s,1);
  assert(jet.holding && !jet.returning && jet.x<sim.SCREEN);
  assert.equal(jet.hp,100+Math.round(jet.maxHp*.2));
});

test("malformed and empty retreat orders are rejected before changes",()=>{
  const s=match();
  const before=structuredClone(s);
  for (const extra of [{ids:[]},{target:1},{position:0},{id:"tank"}]) {
    assert(sim.command(s,0,{type:"retreat",...extra}));
    assert.deepEqual(s,before);
  }
  s.units=s.units.filter(u=>u.side || u.line);
  assert(sim.command(s,0,{type:"retreat"}));
});

for (const side of [0,1]) {
  test("side "+side+" spends one shared screen of exposure even after reversing a flyby",()=>{
    const s=match();
    const [jet]=recruit(s,side,side ? "bomber":"fighter");
    const enemy=army(s,1-side)[1];
    const start=sim.WIDTH/2-sim.SCREEN/4;
    jet.x=local(side,start);
    enemy.x=local(side,start+120);
    enemy.holding=false;
    enemy.guard=true;
    enemy.cooldown=0;
    order(s,side,"attack",{ids:[jet.uid]});
    let distance=0;
    for (let i=0;i<120 && !jet.returning;i++) {
      if (i===15 || i===50) order(s,side,"retreat");
      if (i===35) order(s,side,"attack",{ids:[jet.uid]});
      const x=jet.x;
      sim.step(s,1/30);
      distance += Math.abs(jet.x-x);
      if (!i) assert.equal(jet.passEnd,start+sim.SCREEN,"first shot starts the window");
      if (i===15 || i===50) assert(local(side,jet.x)<local(side,x));
      if (i===35) assert(local(side,jet.x)>local(side,x));
      assert(distance <= sim.SCREEN + 1e-7);
    }
    assert(Math.abs(distance-sim.SCREEN)<1e-7);
    assert(jet.returning && jet.retreating && jet.x!==jet.destination);
    assert(!sim.playerView(s,1-side).units.some(u=>u.uid===jet.uid));
    assert(sim.playerView(s,side).units.some(u=>u.uid===jet.uid && u.returning));
    // An already launched missile that arrives after exit cannot inflict damage.
    const hp=jet.hp;
    s.shots.push({id:"rocket",side:1-side,uid:jet.uid,x:jet.x,y:jet.y,air:true,power:100,due:s.time});
    sim.step(s,.5);
    assert.equal(jet.hp,hp);
    sim.step(s,sim.catalog[jet.id].turnaround);
    assert(jet.holding && !jet.returning && !jet.retreating);
  });
}

test("paratroopers recall upon touchdown at the current line unless the player countermanded",()=>{
  for (const reverse of [false,true]) {
    const s=match(), team=s.teams[1];
    team.energy=100;
    order(s,1,"skill",{id:"drop"});
    const {landAt,units}=team.drop;
    const key=units[0].squadId;
    order(s,1,"retreat");
    assert.equal(team.retreatDropId,key);
    assert(!("retreatDropId" in sim.playerView(s,0).teams[1]));
    assert(units.every(u=>!u.retreating && !u.destination));
    if (reverse) order(s,1,"attack");
    breach(s,1,1);
    sim.step(s,landAt-s.time);
    assert.equal(team.drop,null);
    assert.equal(team.retreatDropId,undefined);
    const landed=army(s,1).filter(u=>u.squadId===key);
    assert.equal(landed.length,units.length);
    if (reverse) assert(landed.every(u=>!u.retreating && !u.destination));
    else assert(landed.every(u=>u.retreating && u.retreatLine===2 && local(1,u.destination)<sim.LINES[1]));
  }
});
