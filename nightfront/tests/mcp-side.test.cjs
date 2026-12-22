"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {Player}=require("../mcp/player.cjs");
const {Sim}=globalThis;

const world=(side,x)=>side?Sim.WIDTH-x:x;
function seat(side) {
  const p=new Player();
  p.side=side;
  return p;
}

test("each seat's readiness reflects only its own button",()=>{
  for(const side of [0,1]) {
    const p=seat(side);
    for(const ready of [[true,false],[false,true]]) {
      p.lobby=ready;
      const lobby=p.observe();
      assert.equal(lobby.youReady,ready[side]);
      assert.equal(lobby.hostReady,ready[0]);
      if(side===0)assert.equal(lobby.guestReady,ready[1]);
    }
  }
});

test("mirrored formations have identical MCP screens, sight, skill ranges and public refs",()=>{
  const s=Sim.create({ai:false,seed:412});
  const host=seat(0),guest=seat(1);
  host.setView(s);
  guest.setView(Sim.playerView(s,1));
  for(const center of [undefined,0,3500,5900,7800,10000,Sim.WIDTH])
    assert.deepEqual(host.observe(center),guest.observe(center));
  for(const p of [host,guest]){
    assert.ok(p.view.units.every(u=>u.side===p.side));
    assert.ok(!("stats" in p.view.teams[p.side] || "seed" in p.view));
    assert.deepEqual(p.observe(Sim.WIDTH).units,[]);
    assert.deepEqual(p.observe().skillRange,[5540,6580]);
  }
});

test("public economics, occupation, supply and private orders follow the seated player",()=>{
  const s=Sim.create({ai:false,seed:29});
  assert.equal(Sim.command(s,0,{type:"buy",id:"rifle"}),"");
  assert.equal(Sim.command(s,1,{type:"buy",id:"mine"}),"");
  s.teams[0].energy=80;
  s.control[6]=5; // Side zero has a qualifying outpost.
  s.supply={kind:"guard",side:1,x:6800,progress:.4,expiresAt:20};
  for(const side of [0,1]) {
    const p=seat(side);
    p.setView(s);
    const obs=p.observe();
    assert.equal(obs.economy.gold,s.teams[side].gold);
    assert.equal(obs.enemyEconomy.gold,s.teams[1-side].gold);
    assert.equal(obs.energy,s.teams[side].energy);
    assert.equal(obs.skills.shield==="ready",side===0);
    assert.equal(obs.sectors[side?Sim.SECTORS-7:6],side?"enemy outpost":"own outpost");
    assert.equal(obs.supply.x,world(side,s.supply.x));
    assert.equal(obs.supply.claimedBy,side?"you":"enemy");
    assert.deepEqual(obs.queue.map(q=>q.id),[side?"mine":"rifle"]);
    assert.deepEqual(Object.keys(obs.cooldowns),[side?"mine":"rifle"]);
    assert.deepEqual(p.view.teams[1-side].queue,[]);
  }
});

for(const side of [0,1]) {
  test("side "+side+" can build, cast and direct only its own squad in local coordinates",()=>{
    const s=Sim.create({ai:false,seed:113}),p=seat(side);
    s.teams[side].energy=100;
    p.setView(s);
    const frame=p.observe();
    const tank=frame.units.find(u=>u.own && u.id==="tank");
    const own=s.units.find(u=>u.side===side && u.id==="tank");
    const other=s.units.find(u=>u.side!==side && u.id==="tank");
    assert.throws(()=>p.order({op:"skill",id:"shield",x:frame.skillRange[1]+1}),/前线/);
    const issue=a=>assert.equal(Sim.command(s,side,p.order(a)),"");
    issue({op:"buy",id:"tower",x:800});
    issue({op:"skill",id:"shield",x:tank.x});
    assert.equal(s.teams[side].energy,35);
    issue({op:"move",units:[tank.ref],x:5200});
    assert.equal(s.teams[side].queue[0].position,800);
    assert.ok(own.shieldHp>0 && !other.shieldHp);
    assert.equal(own.destination,world(side,5200));
    assert.equal(other.destination,undefined);
    assert.equal(s.teams[1-side].queue.length,0);
  });

  test("side "+side+" loses contact through fog and cannot reuse a ref on reacquisition",()=>{
    const s=Sim.create({ai:false,seed:5}),p=seat(side);
    const foe=s.units.find(u=>u.side!==side && u.id==="tank");
    const pos=world(side,foe.x);
    s.wings=[{id:"drone",side:1-side,x:foe.x,hp:10}];
    const refresh=()=>{Sim.updateVision(s);p.setView(s);};
    refresh();
    const own=p.observe().units.find(u=>u.id==="tank");
    assert.deepEqual(p.observe(pos).units,[]);
    assert.deepEqual(p.observe(pos).airborne,[]);
    foe.firedUntil=1;foe.firedAt=foe.x;
    refresh();
    const contact=p.observe(pos);
    assert.equal(contact.airborne[0].own,false);
    assert.equal(contact.airborne[0].x,pos);
    const target=contact.units.find(u=>!u.own && u.id==="tank").ref;
    const focus={op:"focus",units:[own.ref],target};
    p.observe(0); // Moving the observation window alone doesn't erase sight.
    assert.equal(p.order(focus).target,foe.uid);
    assert.throws(()=>p.order({op:"advance",units:[target]}),/vision/);
    delete foe.firedUntil;
    refresh();
    assert.throws(()=>p.order(focus),/vision/);
    foe.hitUntil=1;
    refresh();
    assert.notEqual(p.observe(pos).units[0].ref,target);
    assert.throws(()=>p.order(focus),/vision/);
  });
}

test("both seats see only their own outcome and the remaining HQ scores",()=>{
  for(const winner of [0,1,2]) {
    const s=Sim.create({ai:false,seed:11});
    const seats=[seat(0),seat(1)];
    for(const p of seats){p.setView(s);p.observe();}
    s.winner=winner;
    for(const t of s.teams)t.hp=t.side===winner?57:0;
    for(const p of seats) {
      p.setView(Sim.playerView(s,p.side));
      assert.equal(p.handles.size,0);
      assert.ok(!("report" in p.view || "units" in p.view));
      assert.deepEqual(p.observe(),{phase:"finished",seconds:0,
        outcome:winner===2?"draw":winner===p.side?"win":"loss",
        yourHQ:s.teams[p.side].hp,enemyHQ:s.teams[1-p.side].hp});
      assert.throws(()=>p.order({op:"main"}),/No active PvP/);
    }
  }
});
