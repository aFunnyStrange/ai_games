"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim} = globalThis;
const tick=1/30, center=Sim.WIDTH/2, card=Sim.catalog.carrier;
const local=(side,x)=>side ? Sim.WIDTH-x : x;
const view=(s,side)=>JSON.parse(JSON.stringify(Sim.playerView(s,side)));
const order=(s,side,action)=>assert.equal(Sim.command(s,side,action),"");

// Train both sides normally, then put them at a chosen range across a
// neutral sector boundary. Leave the real fog, map and combat passes on.
function matchup(side,enemy="wall",distance=390) {
  const s=Sim.create({ai:false,seed:477});
  s.supplyPlan.nextAt=999;
  s.units=s.units.filter(u=>u.line);
  for(const team of s.teams) team.gold=10000;
  order(s,side,{type:"buy",id:"carrier"});
  order(s,1-side,{type:"buy",id:enemy,position:330});
  Sim.step(s,Math.max(card.time,Sim.catalog[enemy].time)+.5);
  const ship=s.units.find(u=>u.side===side && !u.line);
  const target=s.units.find(u=>u.side!==side && !u.line);
  const x=7*Sim.SCREEN-160;
  for(const u of [ship,target]) {
    u.x=local(side,x+(u===target ? distance : 0));
    if(u.slot!==undefined) u.slot=local(u.side,u.x);
    delete u.post;
    u.holding=false;
    u.moving=false;
    u.guard=true;
    u.cooldown=0;
  }
  Sim.updateVision(s);
  return {s,ship,target};
}

test("the carrier spots farther than it can launch and leaves the yard fully stocked",()=>{
  const {s,ship,target}=matchup(0,"wall",520);
  for(const d of Object.values(Sim.catalog)) if(d.speed)
    assert.equal(d.slots??1,d.id==="carrier" ? 3 : 1,d.name);
  assert.deepEqual([card.sight,card.range,card.damage,card.reload,card.droneCap,card.droneBuild],
    [520,405,55,1.2,4,5]);
  assert.deepEqual([ship.drones,ship.inFlight],[4,0]);
  assert(Sim.visible(s,0,target));
  target.x++;
  Sim.updateVision(s);
  assert(!Sim.visible(s,0,target));
  target.x=ship.x+406;
  Sim.step(s,1);
  assert.equal(s.wings.length,0);
  target.x--;
  Sim.step(s,tick);
  assert.deepEqual([ship.drones,ship.inFlight],[3,1]);
});

for(const side of [0,1]) {
  test("side "+side+" sends a physical wing out and back without adding an order, territory or army slot",()=>{
    const {s,ship,target}=matchup(side);
    const team=s.teams[side], edge=team.buildEdge;
    Sim.step(s,tick);
    const [wing]=s.wings;
    assert.deepEqual([wing.id,wing.motherUid,wing.side,wing.back,wing.dir],
      ["drone",ship.uid,side,false,side ? -1 : 1]);
    assert(wing.hp===wing.maxHp && wing.hp>0 && wing.y>0);
    assert(!s.units.includes(wing));
    assert.deepEqual(Sim.groupIds(s,side,[wing.uid]),[]);
    assert(Sim.command(s,side,{type:"attack",ids:[wing.uid]}));
    assert.equal(Sim.armyCount(s,side),3);
    assert.deepEqual([ship.drones,ship.inFlight],[3,1]);
    const start=local(side,wing.x);
    Sim.step(s,.6);
    assert(local(side,wing.x)>start);
    assert.equal(target.hp,target.maxHp);
    assert.equal(Sim.sectorStatus(s,side,7).kind,"empty");
    assert.equal(team.buildEdge,edge);
    assert.equal(team.queue.length,0);
    Sim.step(s,.2+tick);
    assert.equal(target.hp,target.maxHp-55);
    assert.equal(team.stats.byUnit.carrier,55);
    assert(wing.back);
    assert.equal(wing.dir,side ? 1 : -1);
    const far=local(side,wing.x);
    ship.cooldown=10;
    Sim.step(s,.4);
    assert(local(side,wing.x)<far);
    assert.deepEqual([ship.drones,ship.inFlight],[3,1]);
    wing.hp=1;
    Sim.step(s,.9);
    assert.deepEqual([ship.drones,ship.inFlight],[4,0]);
    assert.equal(s.wings.length,0);
    assert.equal(target.hp,target.maxHp-55);
    assert.equal(team.stats.spent,card.cost);
    assert.equal(team.stats.trained,1);
    ship.cooldown=0;
    Sim.step(s,tick);
    assert.equal(s.wings[0].hp,wing.maxHp,"redecked aircraft launch at full strength");
  });

  test("side "+side+" can hit an airborne target, overlap sorties and stop launching while withdrawing",()=>{
    const {s,ship,target}=matchup(side,"airship");
    Sim.step(s,tick);
    assert.equal(s.wings.length,1);
    Sim.step(s,card.reload-tick);
    assert(target.hp<target.maxHp);
    assert.equal(s.wings.length,1);
    Sim.step(s,tick);
    assert.deepEqual([ship.drones,ship.inFlight],[2,2]);
    assert.equal(new Set(s.wings.map(w=>w.uid)).size,2);
    order(s,side,{type:"retreat"});
    const sent=new Set(s.wings.map(w=>w.uid));
    for(let i=0;i<90;i++) {
      Sim.step(s,tick);
      assert(ship.retreating);
      assert(s.wings.every(w=>sent.has(w.uid)));
    }
    assert.deepEqual([ship.drones,ship.inFlight],[4,0]);
  });

  test("side "+side+" synchronizes visible wings and own stock without exposing hidden enemy flights",()=>{
    const {s,ship}=matchup(side);
    Sim.step(s,.4);
    const [wing]=s.wings;
    const own=view(s,side);
    assert.equal(own.wings[0].uid,wing.uid);
    assert.equal(own.wings[0].x,wing.x);
    assert.equal(own.wings[0].side,side);
    assert.equal(Sim.armyCount(own,side),3);
    const mother=own.units.find(u=>u.uid===ship.uid);
    assert.deepEqual([mother.drones,mother.inFlight],[3,1]);
    const other=s.teams[1-side];
    other.sightBands=[];
    assert.equal(view(s,1-side).wings.length,0);
    const position=local(1-side,wing.x);
    other.sightBands=[{left:position-2,right:position+2}];
    const seen=view(s,1-side);
    assert.deepEqual(seen.wings.map(w=>w.uid),[wing.uid]);
    assert(!seen.units.some(u=>u.uid===ship.uid));
  });

  test("side "+side+" loses two flights to real flak and rebuilds their slots one at a time",()=>{
    // At 390 the 340-range battery can only target the wings. Its splash
    // can still clip the hull just after launch.
    const {s,ship,target}=matchup(side,"flakTower");
    const enemy=s.teams[1-side], own=s.teams[side];
    const start=Math.floor(s.time), gold=enemy.gold, energy=enemy.energy;
    const intercepted=new Set();
    let firstLoss;
    for(let frame=0;frame<75;frame++) {
      Sim.step(s,tick);
      for(const shot of s.shots) if(shot.id==="flakTower") {
        assert.notEqual(shot.uid,ship.uid);
        if(s.wings.some(w=>w.uid===shot.uid)) intercepted.add(shot.uid);
      }
      if(!firstLoss && ship.drones+ship.inFlight===3) firstLoss=s.tick;
      if(ship.drones+ship.inFlight===2) break;
    }
    assert.equal(intercepted.size,2);
    assert.equal(target.hp,target.maxHp,"interception stops the pending strike");
    assert.deepEqual([ship.drones,ship.inFlight],[2,0]);
    assert.equal(s.wings.length,0);
    assert.equal(own.stats.losses,0);
    assert.equal(enemy.kills,0);
    assert.equal(enemy.gold,gold+(Math.floor(s.time)-start)*enemy.income);
    assert.equal(enemy.energy,energy+Math.floor(s.time)-start);
    ship.cooldown=20;
    Sim.step(s,card.droneBuild-(s.tick-firstLoss+1)*tick);
    assert.equal(ship.drones,2);
    Sim.step(s,tick);
    assert.equal(ship.drones,3);
    Sim.step(s,card.droneBuild-tick);
    assert.equal(ship.drones,3);
    Sim.step(s,tick);
    assert.equal(ship.drones,4);
    assert.equal(own.stats.spent,card.cost);
    assert.equal(own.queue.length,0);
  });
}

test("destroying the mother ship cancels its flight and pending damage",()=>{
  const {s,ship,target}=matchup(0);
  Sim.step(s,.3);
  assert.equal(s.wings.length,1);
  ship.hp=0;
  Sim.step(s,tick);
  assert.equal(s.wings.length,0);
  Sim.step(s,3);
  assert.equal(target.hp,target.maxHp);
  assert.equal(s.teams[1].kills,1);
  assert.equal(s.teams[0].stats.losses,1);
});

test("an earlier lethal missile cancels the strike, while simultaneous hits land together in either queue order",()=>{
  for(const early of [0,.001]) for(const first of [true,false]) {
    const {s,ship,target}=matchup(0);
    Sim.step(s,tick);
    const strike=s.shots.find(p=>p.wingUid===s.wings[0].uid);
    const missile={id:"sam",uid:ship.uid,side:1,x:ship.x,y:ship.y,air:true,
      power:ship.maxHp+1,due:strike.due-early};
    if(first) s.shots.unshift(missile);
    else s.shots.push(missile);
    Sim.step(s,.8+tick);
    assert.equal(ship.hp,0);
    assert.equal(s.wings.length,0);
    assert.equal(target.maxHp-target.hp,early ? 0 : card.damage,
      "lethal missile leads by "+early+" seconds, inserted first "+first);
  }
});

test("an empty deck waits for a replacement and cannot fire a fifth shot on normal reload",()=>{
  const {s,ship,target}=matchup(0,"flakTower");
  const launched=new Set();
  let firstLoss;
  for(let n=0;n<150;n++) {
    Sim.step(s,tick);
    for(const w of s.wings) launched.add(w.uid);
    if(!firstLoss && ship.drones+ship.inFlight<4) firstLoss=s.tick;
    assert(ship.drones>=0);
  }
  assert.equal(launched.size,4);
  assert.equal(target.hp,target.maxHp);
  assert.deepEqual([ship.drones,ship.inFlight],[0,0]);
  Sim.step(s,card.droneBuild-(s.tick-firstLoss+1)*tick);
  assert.equal(s.wings.length,0);
  Sim.step(s,tick);
  assert.deepEqual([ship.drones,ship.inFlight],[0,1]);
  assert(!launched.has(s.wings[0].uid));
});

test("flak can bring a returning wing down without undoing its completed strike",()=>{
  const {s,ship,target}=matchup(1,"flakTower");
  target.cooldown=1;
  Sim.step(s,.95);
  assert(s.wings[0].back);
  ship.cooldown=10;
  Sim.step(s,1.3);
  assert.equal(target.hp,target.maxHp-55);
  assert.deepEqual([ship.drones,ship.inFlight],[3,0]);
  assert.equal(s.teams[0].kills,0);
});

test("a surviving carrier keeps its own flight when a neighboring carrier is destroyed",()=>{
  const {s,ship,target}=matchup(0);
  const twin={...ship,uid:s.nextUid++,x:ship.x+30};
  s.units.push(twin);
  Sim.step(s,.3);
  assert.equal(s.wings.length,2);
  ship.hp=0;
  Sim.step(s,tick);
  assert.deepEqual(s.wings.map(w=>w.motherUid),[twin.uid]);
  twin.cooldown=10;
  Sim.step(s,2);
  assert.equal(target.hp,target.maxHp-55);
  assert.deepEqual([twin.drones,twin.inFlight],[4,0]);
  assert.equal(Sim.armyCount(s,0),3);
});

for(const side of [0,1]) test("side "+side+" reserves three slots for a carrier from payment to destruction",()=>{
  for(const count of [117,118]) {
    const s=Sim.create({ai:false,sandbox:true});
    const team=s.teams[side], tank=s.units.find(u=>u.side===side && u.id==="tank");
    team.gold=10000;
    for(let n=3;n<count;n++) s.units.push({...tank,uid:s.nextUid++});
    assert.equal(Sim.armyCount(s,side),count);
    const buy={type:"buy",id:"carrier"};
    if(count===118) {
      assert.match(Sim.reason(s,side,buy.id),/兵力/);
      assert.match(Sim.command(s,side,buy),/兵力/);
      assert.equal(team.gold,10000);
      assert.deepEqual(team.queue,[]);
      order(s,side,{type:"buy",id:"drone"});
      order(s,side,{type:"buy",id:"rocket"});
      assert.equal(Sim.armyCount(s,side),120);
      Sim.step(s,Sim.catalog.drone.time+Sim.catalog.rocket.time);
      assert.equal(Sim.armyCount(s,side),120);
      continue;
    }
    order(s,side,buy);
    assert.equal(Sim.armyCount(s,side),120);
    assert.equal(Sim.armyCount(view(s,side),side),120);
    assert.match(Sim.reason(s,side,"rifle"),/兵力/);
    assert.equal(team.stats.peakArmy,120);
    Sim.step(s,card.time);
    assert.equal(team.queue.length,0);
    assert.equal(Sim.armyCount(s,side),120);
    assert.equal(Sim.report(s).teams[side].army,120);
    s.units.find(u=>u.id==="carrier").hp=0;
    Sim.step(s,tick);
    assert.equal(Sim.armyCount(s,side),117);
  }
});

test("both players at the carrier cap can sustain simultaneous sorties within LAN frame limits",()=>{
  const s=Sim.create({ai:false,sandbox:true,seed:77});
  s.units=[];
  for(const team of s.teams) team.gold=100000;
  const ships=Sim.MAX_ARMY/3;
  // Accelerate training only, preserving payment, cap enforcement and spawn state.
  for(let n=0;n<ships;n++) {
    for(const team of s.teams) {
      delete team.buyReady.carrier;
      order(s,team.side,{type:"buy",id:"carrier"});
      team.queue[0].left=tick;
    }
    Sim.step(s,tick);
  }
  assert.equal(s.units.length,ships*2);
  for(const u of s.units) {
    delete u.post;
    Object.assign(u,{hp:1e6,maxHp:1e6,x:local(u.side,center-190),holding:false,guard:true,cooldown:0});
  }
  let peak=0;
  for(let frame=0;frame<150;frame++) {
    Sim.step(s,tick);
    peak=Math.max(peak,s.wings.length);
    const flights=new Map();
    for(const w of s.wings) {
      assert(Number.isFinite(w.x) && Number.isFinite(w.y) && w.hp>0);
      flights.set(w.motherUid,(flights.get(w.motherUid)||0)+1);
    }
    for(const ship of s.units) {
      assert.equal(ship.inFlight,flights.get(ship.uid)||0);
      assert(ship.drones>=0 && ship.drones+ship.inFlight<=card.droneCap);
    }
    if(frame%6) continue;
    for(const team of s.teams) {
      const state=Sim.playerView(s,team.side);
      assert.equal(state.wings.length,s.wings.length);
      assert.equal(Sim.armyCount(state,team.side),Sim.MAX_ARMY);
      assert.equal(team.queue.length,0);
      assert(Buffer.byteLength(JSON.stringify({type:"state",s:state}))<=512*1024);
    }
  }
  assert(peak>=ships*4,"each carrier should have two simultaneous sorties");
});
