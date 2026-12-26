"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const {catalog,step,WIDTH,SCREEN}=Sim;
const tick=1/30, card=catalog.kamikaze;
const local=(side,x)=>side ? WIDTH-x : x;
const fly=(s,distance)=>step(s,Math.ceil(distance/(card.speed*tick))*tick);
const order=(s,side,action)=>assert.equal(Sim.command(s,side,action),"");
const view=(s,side)=>JSON.parse(JSON.stringify(Sim.playerView(s,side)));

function match() {
  const s=Sim.create({ai:false,seed:9717});
  for(const t of s.teams)t.gold=10000;
  s.supplyPlan.nextAt=999;
  return s;
}

function recruit(s,side,id) {
  const uid=s.nextUid;
  order(s,side,{type:"buy",id});
  step(s,catalog[id].time);
  return s.units.find(u=>u.uid===uid);
}

// Use a real aircraft from the queue. The targets are stationary so no
// incidental damage can hide a missed collision or a projected explosion.
function range(side) {
  const s=match(), jet=recruit(s,side,"kamikaze");
  jet.x=WIDTH/2;
  jet.cooldown=0;
  const target=(id,dx)=>{
    const d=catalog[id], x=local(side,WIDTH/2+dx);
    const u={uid:s.nextUid++,id,x,y:d.altitude,side:1-side,hp:1000,maxHp:1000,cooldown:99,guard:true};
    if(!d.speed)u.slot=local(u.side,x);
    s.units.push(u);
    Sim.updateVision(s);
    return u;
  };
  return {s,jet,target};
}

function shootDown(s,jet) {
  s.shots.push({side:1-jet.side,id:"sam",uid:jet.uid,air:true,due:s.time+tick,
    x:jet.x,y:jet.y,power:jet.maxHp*2});
  step(s,tick);
}

test("the last aviation card shares the fighter gun but carries a separate explosive charge",()=>{
  assert.equal(Object.values(catalog).filter(c=>c.group==="air").at(-1),card);
  assert.equal(card.name,"神风突击机");
  assert(card.rammer && card.suicide && !card.flyby);
  assert.ok(card.speed < catalog.bomber.speed && catalog.bomber.speed < catalog.fighter.speed);
  assert.deepEqual([card.ramPower,card.ramShotFactor,card.ramRadius],[220,.5,95]);
  for(const key of ["range","damage","reload","automatic","air","airSplash","build"])
    assert.equal(card[key],catalog.fighter[key],key);
  // Only standard fighters received the ground strafing buffs.
  assert.deepEqual([card.armor,catalog.fighter.armor],[.22,.30]);
  assert.deepEqual([card.inf,catalog.fighter.inf],[.35,1]);
});

for(const side of [0,1]) {
  test("side "+side+" keeps the rammer out of the ground escort and both normal aviation orders",()=>{
    const s=match(), jet=recruit(s,side,"kamikaze"), fighter=recruit(s,side,"fighter");
    const pos=jet.x;
    order(s,side,{type:"attack",wave:"main"});
    assert.deepEqual(Sim.chargeStatus(s,side),{following:0,count:1,canJoin:false});
    const ram=recruit(s,side,"ram");
    order(s,side,{type:"attack"});
    assert(!fighter.holding && ram.followUid);
    assert.deepEqual(Sim.chargeStatus(s,side),{following:1,count:2,canJoin:false});
    assert.equal(Sim.command(s,side,{type:"attack",wave:"raid"}),"没有待命的掠袭机");
    step(s,.2);
    assert.equal(jet.x,pos);
    assert(jet.holding && !jet.followUid && !jet.ramming);
    const energy=s.teams[side].energy;
    order(s,side,{type:"charge"});
    assert(jet.ramming && !jet.holding && !ram.holding && !ram.followUid);
    assert.equal(s.teams[side].energy,energy+14);
    assert.equal(Sim.chargeCount(s,side),0);
    assert(Sim.command(s,side,{type:"charge"}));
    assert.equal(s.teams[side].energy,energy+14);
  });

  for(const hit of [true,false]) test("side "+side+" "+(hit?"hits for 220":"is shot down for 110")+" in the air at the actual blast center",()=>{
    const {s,jet,target}=range(side);
    const near=target("airship",10), far=target("airship",120), ground=target("tank",0);
    const start=jet.x;
    step(s,.25);
    assert.equal(jet.x,start);
    assert.equal(near.hp,near.maxHp,"an idle aircraft cannot attack a nearby enemy");
    if(hit) {
      order(s,side,{type:"charge"});
      step(s,tick);
    } else shootDown(s,jet);
    assert(!s.units.includes(jet));
    assert.equal(near.maxHp-near.hp,hit?220:110);
    assert.equal(far.hp,far.maxHp);
    assert.equal(ground.hp,ground.maxHp);
    const e=s.events.find(e=>e.type==="death" && e.uid===jet.uid);
    assert(e.ram && e.x===jet.x && e.y===jet.y);
    assert.equal(e.charge,hit?"contact":"shot");
    assert.equal(e.actualDamage,hit?220:110);
    assert.equal(e.targets,1);
    assert.equal(s.teams[1-side].kills,hit?0:1);
    assert.equal(Sim.report(s).teams[side].byUnit.kamikaze,e.actualDamage);
    assert.equal(Sim.report(s).teams[side].lossesByUnit.kamikaze,1);
    const remote=view(s,side).events.find(v=>v.seq===e.seq);
    assert(remote.ram && remote.actualDamage===undefined && remote.targets===undefined);
  });

  test("side "+side+" tracks a forward aircraft over nearer armor and continues strafing while moving",()=>{
    const {s,jet,target}=range(side);
    const rear=target("airship",-140), tank=target("tank",100), ahead=target("airship",360);
    order(s,side,{type:"charge"});
    step(s,.6);
    assert.equal(jet.ramUid,ahead.uid);
    assert(local(side,jet.x)>=WIDTH/2+card.speed*.6-.1);
    const guns=s.events.filter(e=>e.type==="shot" && e.id==="kamikaze");
    assert(guns.length>=5 && guns.every(e=>e.automatic && Number.isFinite(e.diveAngle)));
    assert(local(side,guns.at(-1).platformX)>local(side,guns[0].platformX));
    assert.equal(tank.hp,tank.maxHp);
    assert.equal(rear.hp,rear.maxHp);
    assert(ahead.hp<ahead.maxHp);
    fly(s,360-card.speed*.6);
    assert.equal(jet.detonated.charge,"contact");
    assert.equal(jet.detonated.actualDamage,card.ramPower);
  });

  test("side "+side+" dives on the selected ground target, exposes the angle and can abort without more fire",()=>{
    const {s,jet,target}=range(side);
    const tank=target("tank",200), plane=target("airship",365);
    order(s,side,{type:"attack",ids:[jet.uid],target:tank.uid});
    step(s,.3);
    assert(jet.ramming && jet.diveAngle>0 && jet.y<card.altitude && jet.y>0);
    assert.equal(jet.ramUid,tank.uid);
    const guest=view(s,1-side).units.find(u=>u.uid===jet.uid);
    assert(guest.ramming && guest.diveAngle===jet.diveAngle && guest.y===jet.y);
    assert.equal(guest.ramUid,undefined);
    assert.equal(Sim.sectorStatus(s,side,7).owner,1-side);
    const at=s.time, x=jet.x;
    order(s,side,{type:"retreat"});
    step(s,.6);
    assert(!jet.ramming && !jet.ramUid && jet.retreating && jet.y===card.altitude);
    assert(local(side,jet.x)<local(side,x));
    assert(!s.events.some(e=>e.type==="shot" && e.id===jet.id && e.time>at));
    assert.equal(plane.hp,plane.maxHp);
    const energy=s.teams[side].energy;
    order(s,side,{type:"charge"});
    assert.equal(s.teams[side].energy,energy);
  });

  test("side "+side+" can actually hit an armored column with area damage and no friendly fire",()=>{
    const {s,jet,target}=range(side);
    const lead=target("tank",365), second=target("tank",393), far=target("tank",520);
    const ally=s.units.find(u=>u.id==="tank" && u.side===side);
    ally.x=lead.x;
    ally.cooldown=99;
    order(s,side,{type:"charge"});
    fly(s,470);
    assert(jet.detonated && jet.detonated.charge==="contact");
    assert(jet.y>0 && jet.y<45 && Math.abs(jet.x-lead.x)<30);
    assert.equal(jet.detonated.targets,2);
    assert(lead.maxHp-lead.hp>=220);
    assert(second.hp<second.maxHp && second.hp>lead.hp);
    assert.equal(far.hp,far.maxHp);
    assert.equal(ally.hp,ally.maxHp);
  });

  test("side "+side+" finishes a dive as a fast ground target passes under the nose",()=>{
    const {s,jet,target}=range(side);
    // The runner takes its next movement step between contact and blast
    // resolution. The aircraft already made direct contact at that point.
    const v=target("sapper",168);
    delete v.guard;
    v.destination=local(side,WIDTH/2-750);
    order(s,side,{type:"charge"});
    fly(s,280);
    assert.equal(jet.detonated.charge,"contact");
    assert.equal(jet.detonated.actualDamage,220);
  });

  test("side "+side+" can strafe passing fighters and bombers without locking on or crashing into them",()=>{
    for(const id of ["fighter","bomber"]) {
      const {s,jet,target}=range(side);
      const pass=target(id,320);
      delete pass.guard;
      order(s,side,{type:"charge"});
      step(s,.25);
      assert.equal(jet.ramUid,undefined);
      assert.equal(jet.diveAngle,0);
      assert(pass.hp<pass.maxHp);
      assert(s.shots.some(p=>p.id===jet.id && p.uid===pass.uid));
      step(s,.5);
      assert(local(side,jet.x)>local(side,pass.x));
      assert(!jet.detonated && !jet.ramUid && jet.ramming);
    }
  });

  test("side "+side+" fires at a passing fighter while diving on a ground target",()=>{
    const {s,jet,target}=range(side);
    const pass=target("fighter",280), tank=target("tank",210);
    delete pass.guard;
    order(s,side,{type:"charge"});
    step(s,.2);
    assert.equal(jet.ramUid,tank.uid);
    assert(jet.diveAngle>0 && jet.y<card.altitude);
    assert(pass.hp<pass.maxHp);
    assert.equal(tank.hp,tank.maxHp);
    fly(s,270-card.speed*.2);
    assert.equal(jet.detonated.charge,"contact");
    assert.equal(jet.detonated.actualDamage,220);
    assert(tank.maxHp-tank.hp>=220);
  });

  test("side "+side+" rejects a manual flyby collision and lets other selected units focus fire",()=>{
    const {s,jet,target}=range(side);
    const ally=s.units.find(u=>u.id==="rifle" && u.side===side);
    const pass=target("bomber",120);
    pass.holding=true;
    const attack={type:"attack",target:pass.uid,ids:[jet.uid]};
    const before=structuredClone(jet), energy=s.teams[side].energy;
    assert.equal(Sim.command(s,side,attack),"神风突击机无法锁定掠袭机");
    assert.deepEqual(jet,before);
    assert.equal(s.teams[side].energy,energy);
    order(s,side,{...attack,ids:[jet.uid,ally.uid]});
    assert.equal(ally.focusUid,pass.uid);
    assert.deepEqual(jet,before);
    assert.equal(s.teams[side].energy,energy+7);
    order(s,side,{type:"charge"});
    step(s,.5);
    assert(!jet.detonated && !jet.ramUid && jet.ramming);
    assert(pass.hp<pass.maxHp);
  });

  test("side "+side+" contact and interception blasts spare all flybys but still hit another rammer",()=>{
    for(const hit of [true,false]) {
      const {s,jet,target}=range(side);
      const other=target("kamikaze",15);
      const immune=[target("fighter",5),target("bomber",3),target("fighter",10)];
      immune[0].holding=true;
      delete immune[1].guard;
      Object.assign(immune[2],{returning:true,returnAt:s.time+2});
      jet.cooldown=5;
      if(hit) {
        order(s,side,{type:"charge"});
        step(s,tick);
      } else shootDown(s,jet);
      assert.equal(other.maxHp-other.hp,hit?220:110);
      assert(immune.every(u=>u.hp===u.maxHp));
      assert.equal(jet.detonated.targets,1);
    }
  });

  test("side "+side+" neither locks through fog nor projects an early interception onto its destination",()=>{
    const {s,jet,target}=range(side);
    const tank=target("tank",520);
    jet.cooldown=5; // Isolate the blast from bullets already in flight.
    assert(!Sim.visible(s,side,tank));
    assert(Sim.command(s,side,{type:"attack",ids:[jet.uid],target:tank.uid}));
    order(s,side,{type:"charge"});
    fly(s,75);
    assert.equal(jet.ramUid,undefined);
    assert(!view(s,1-side).units.some(u=>u.uid===jet.uid));
    fly(s,80);
    assert.equal(jet.ramUid,tank.uid);
    shootDown(s,jet);
    assert.equal(jet.detonated.charge,"shot");
    assert.equal(jet.detonated.actualDamage,0);
    assert.equal(tank.hp,tank.maxHp);
  });

  test("side "+side+" cannot dive through a protected HQ, but can strike an exposed first line",()=>{
    const {s,jet}=range(side);
    const enemy=s.teams[1-side];
    const guns=s.units.filter(u=>u.side!==side && u.line);
    for(const u of guns)u.cooldown=99;
    enemy.cooldown=99;
    jet.x=local(side,WIDTH-275);
    order(s,side,{type:"charge"});
    step(s,.9);
    assert(!jet.detonated && !jet.ramUid);
    assert.equal(enemy.hp,enemy.maxHp);
    assert(local(side,jet.x)<=WIDTH);
    const {s:front,jet:attacker}=range(side);
    const fixed=front.units.filter(u=>u.side!==side && u.line===1);
    for(const u of fixed)u.cooldown=99;
    front.units=front.units.filter(u=>u.side===side || u.line);
    attacker.x=local(side,WIDTH-Sim.LINES[0]-285);
    order(front,side,{type:"charge"});
    fly(front,415);
    assert.equal(attacker.detonated.charge,"contact");
    assert(attacker.detonated.actualDamage>0);
    assert(fixed.some(u=>u.hp<u.maxHp));
  });
}

test("a hard commander with air cover produces and independently launches a rammer against a visible fleet",()=>{
  const s=match();
  s.difficulty=2;
  recruit(s,1,"flak");
  recruit(s,1,"mine");
  const enemy=recruit(s,0,"fortress");
  delete enemy.post;
  Object.assign(enemy,{x:WIDTH-Sim.LINES[0]-160,hp:90000,maxHp:90000,guard:true,cooldown:90});
  s.tick=90*30;
  s.ai={buyAt:0,waveAt:999,recruited:1,builds:2};
  step(s,tick);
  assert.equal(s.teams[1].queue[0].id,"kamikaze");
  step(s,5);
  const jet=s.units.find(u=>u.side===1 && u.id==="kamikaze");
  assert(jet.ramming && jet.moving && !jet.followUid && !jet.holding);
});
