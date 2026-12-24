"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim, Tactics} = globalThis;
const {create, command, step, catalog, buyCooldown, reason, freeGold, freeSkills, setModifiers, refund, report} = Sim;
const buy = (s,id,side=0) => command(s,side,{type:"buy",id});
const sell = (s,u) => command(s,0,{type:"sell",uid:u.uid});
const off = {gold:false,cooldown:false,instant:false,skills:false,army:false};
const freeOrders = {...off,gold:true,cooldown:true};
const all = {...freeOrders,instant:true,skills:true,army:true};
const practice = () => create({seed:187,ai:true});

test("practice options have no default footprint and are local to one live solo match", () => {
  const s = practice();
  const before = structuredClone(s);
  assert.equal(setModifiers(s,off),true);
  for (const invalid of [null,{}, {gold:true}, {gold:1,cooldown:true}, {gold:false,cooldown:"true"},
    {...off,instant:1},{...off,skills:"yes"},{...off,army:1}])
    assert.equal(setModifiers(s,invalid),false);
  assert.deepEqual(s,before);
  assert.ok(!Object.hasOwn(report(s),"modifiers"));
  const options = {gold:true,cooldown:false};
  assert.equal(setModifiers(s,options),true);
  options.gold = false;
  assert.deepEqual(s.modifiers,{...off,gold:true});
  assert.deepEqual(report(s).modifiers,s.modifiers);
  assert.equal(freeGold(s,0),true);
  setModifiers(s,{gold:false,cooldown:true});
  setModifiers(s,{...off,instant:true});
  setModifiers(s,{...off,skills:true});
  assert.deepEqual(s.modifiers,{...off,skills:true});
  assert.equal(freeSkills(s,0),true);
  for (const side of [1,"0",null]) assert.equal(freeSkills(s,side),false);
  setModifiers(s,all);
  assert.equal(Sim.unlimitedArmy(s,0),true);
  for (const side of [1,"0",null]) {
    assert.equal(freeGold(s,side),false);
    assert.equal(Sim.unlimitedArmy(s,side),false);
  }
  setModifiers(s,off);
  assert.deepEqual(s.modifiers,off);
  const result = report(s);
  assert.deepEqual(result.modifiers,all);
  result.modifiers.gold=false;
  s.winner=0;
  assert.equal(setModifiers(s,all),false);
  assert.deepEqual(report(s).modifiers,all);
  assert.deepEqual(practice(),before);
});

test("neither LAN side, a player view, nor the firing range accepts modifiers", () => {
  for (const s of [create({ai:false}),create({ai:true,sandbox:true}),Sim.playerView(create({ai:false}),1)]) {
    const before=structuredClone(s);
    assert.equal(setModifiers(s,all),false);
    assert.deepEqual(s,before);
    // Even a stray local UI setting cannot grant a discount outside solo.
    s.modifiers={...all};
    for (const side of [0,1]) {
      const team=s.teams[side];
      team.gold=0;
      assert.equal(freeGold(s,side),false);
      assert.equal(freeSkills(s,side),false);
      assert.equal(Sim.unlimitedArmy(s,side),false);
      assert.equal(reason(s,side,"tank"),"金币不足");
      team.buyReady={tank:10};
      assert.equal(buyCooldown(s,side,"tank"),10);
      if (team.stats) {
        team.gold=500;
        assert.equal(buy(s,"rifle",side),"");
        assert.equal(team.queue.length,1);
        assert.match(command(s,side,{type:"skill",id:"haste"}),/能量/);
      }
    }
  }
  for (const s of [practice(),create({ai:false})]) {
    const before=structuredClone(s);
    for (const side of [0,1]) {
      assert.ok(command(s,side,{type:"setModifiers",...all}));
      for (const extra of [{modifiers:all},{gold:true},{cooldown:true},{instant:true},{skills:true},
        {army:true},{unlimitedArmy:true},{freeSkills:true},{freeGold:true},{costBasis:123},{usedModifiers:all}])
        assert.ok(command(s,side,{type:"buy",id:"mine",...extra}));
    }
    assert.deepEqual(s,before);
  }
});

test("free orders preserve real earnings, normal order counts, build times and card deadlines", () => {
  const s=practice(), [team,bot]=s.teams;
  team.gold=bot.gold=0;
  setModifiers(s,{gold:true,cooldown:false});
  for (const id of Object.keys(catalog)) assert.equal(reason(s,0,id),"",id);
  assert.equal(buy(s,"apocalypse",1),"金币不足");
  assert.equal(buy(s,"apocalypse"),"");
  assert.equal(team.gold,0);
  assert.equal(team.stats.spent,0);
  assert.equal(team.queue[0].left,catalog.apocalypse.time);
  assert.equal(buyCooldown(s,0,"apocalypse"),catalog.apocalypse.cooldown);
  assert.match(buy(s,"apocalypse"),/冷却/);
  setModifiers(s,off);
  assert.equal(buy(s,"tank"),"金币不足");
  step(s,catalog.apocalypse.time);
  assert.equal(team.stats.trained,1);
  assert.equal(team.gold,team.stats.earned);
  assert.ok(team.gold>=catalog.rifle.cost);
  assert.equal(buy(s,"rifle"),"");
  assert.equal(team.gold,team.stats.earned-catalog.rifle.cost);
  const result=report(s).teams[0];
  assert.equal(result.spent,catalog.rifle.cost);
  assert.deepEqual(result.orders,{apocalypse:1,rifle:1});
});

test("cooldown bypass keeps deadlines for the last successful purchase and affects no skills or bot orders", () => {
  const s=practice(), [team,bot]=s.teams;
  team.gold=bot.gold=2000;
  assert.equal(buy(s,"apocalypse"),"");
  step(s,.5);
  assert.equal(buyCooldown(s,0,"apocalypse"),catalog.apocalypse.cooldown-.5);
  setModifiers(s,{gold:false,cooldown:true});
  assert.equal(buyCooldown(s,0,"apocalypse"),0);
  assert.equal(buy(s,"apocalypse"),"");
  assert.equal(team.gold,2000-2*catalog.apocalypse.cost);
  assert.equal(buy(s,"apocalypse",1),"");
  assert.match(buy(s,"apocalypse",1),/冷却/);
  assert.equal(buyCooldown(s,1,"apocalypse"),catalog.apocalypse.cooldown);
  team.gold=0;
  step(s,1);
  assert.equal(buy(s,"apocalypse"),"金币不足");
  assert.equal(team.buyReady.apocalypse,.5+catalog.apocalypse.cooldown);
  const haste = {type:"skill",id:"haste"};
  assert.match(command(s,0,haste),/能量/);
  team.energy=100;
  assert.equal(command(s,0,haste),"");
  assert.equal(Tactics.cooldown(s,0,"haste"),Tactics.skills.haste.cooldown);
  assert.match(command(s,0,haste),/冷却/);
  setModifiers(s,off);
  assert.equal(buyCooldown(s,0,"apocalypse"),catalog.apocalypse.cooldown-1);
  assert.match(buy(s,"apocalypse"),/冷却/);
  setModifiers(s,freeOrders);
  step(s,catalog.apocalypse.cooldown);
  setModifiers(s,off);
  assert.equal(buyCooldown(s,0,"apocalypse"),0);
});

test("gold and card cooldown options alone preserve queue limits, building sites, army slots and production speed", () => {
  const s=practice(), team=s.teams[0];
  team.gold=0;
  setModifiers(s,freeOrders);
  assert.ok(command(s,0,{type:"buy",id:"mine",position:0}));
  for (let i=0; i<Sim.MAX_QUEUE; i++) assert.equal(buy(s,"rifle"),"");
  assert.match(buy(s,"rifle"),/队列/);
  step(s,catalog.rifle.time-1/30);
  assert.equal(team.queue.length,Sim.MAX_QUEUE);
  step(s,1/30);
  assert.equal(team.queue.length,Sim.MAX_QUEUE-1);
  assert.equal(team.stats.trained,catalog.rifle.squad);
  const tank=s.units.find(u=>u.id==="tank" && u.side===0);
  while (Sim.armyCount(s,0)<Sim.MAX_ARMY-2) s.units.push({...tank,uid:s.nextUid++});
  assert.match(buy(s,"carrier"),/3 个空余兵力/);
  assert.equal(buy(s,"fighter"),"");
  step(s,catalog.rifle.time);
  assert.equal(buy(s,"fighter"),"");
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY);
  assert.match(buy(s,"fighter"),/兵力已达上限/);
  assert.equal(team.stats.spent,0);
});

test("instant production delivers on the opening frame without bypassing prices, card deadlines or skill costs", () => {
  const s=practice(), [team,bot]=s.teams;
  setModifiers(s,{...off,instant:true});
  assert.equal(buy(s,"apocalypse"),"金币不足");
  assert.equal(buy(s,"rifle"),"");
  assert.equal(team.gold,500-catalog.rifle.cost);
  assert.equal(team.queue.length,0);
  const recruits=s.units.filter(u=>u.side===0 && u.squadId);
  assert.equal(recruits.length,catalog.rifle.squad);
  assert.equal(new Set(recruits.map(Sim.unitKey)).size,1);
  assert.ok(recruits.every(u=>u.holding && Number.isFinite(u.post)));
  assert.equal(team.stats.trained,recruits.length);
  assert.equal(team.stats.peakArmy,4);
  assert.equal(buyCooldown(s,0,"rifle"),catalog.rifle.cooldown);
  assert.match(buy(s,"rifle"),/冷却/);
  assert.match(command(s,0,{type:"skill",id:"haste"}),/能量/);
  assert.equal(buy(s,"tank",1),"");
  assert.equal(bot.queue.length,1);
  assert.equal(bot.stats.trained,0);
  assert.equal(s.time,0);
  setModifiers(s,off);
  assert.equal(buy(s,"tank"),"");
  assert.equal(team.queue.length,1);
  step(s,catalog.tank.time);
  assert.equal(team.stats.trained,recruits.length+1);
  assert.equal(bot.stats.trained,1);
});

test("turning instant production on finishes a full partially built queue exactly once at the original prices", () => {
  const s=practice(), [team,bot]=s.teams;
  team.gold=1000;
  for (const id of ["tank","factory","rifle"]) assert.equal(buy(s,id),"");
  setModifiers(s,freeOrders);
  for (const id of ["factory","wall","carrier"]) assert.equal(buy(s,id),"");
  assert.equal(team.queue.length,Sim.MAX_QUEUE);
  assert.match(buy(s,"fighter"),/队列/);
  assert.equal(buy(s,"tank",1),"");
  step(s,.5);
  const {gold,energy,stats:{spent}}=team, pending=structuredClone(bot.queue);
  const wallSlot=team.queue.find(q=>q.id==="wall").position;
  const count=Sim.armyCount(s,0);
  setModifiers(s,{...off,instant:true});
  assert.equal(s.time,.5);
  assert.equal(team.gold,gold);
  assert.equal(team.energy,energy);
  assert.equal(team.stats.spent,spent);
  assert.equal(team.stats.built,3);
  assert.equal(team.stats.trained,2+catalog.rifle.squad);
  assert.equal(team.queue.length,0);
  assert.deepEqual(bot.queue,pending);
  assert.equal(Sim.armyCount(s,0),count);
  assert.equal(buyCooldown(s,0,"tank"),catalog.tank.cooldown-.5);
  assert.equal(team.income,Sim.incomeFor(0,2));
  const factory=s.units.find(u=>u.id==="factory" && u.side===0);
  assert.equal(factory.stacks,2);
  assert.equal(refund(factory),Math.floor(catalog.factory.cost/2));
  const wall=s.units.find(u=>u.id==="wall" && u.side===0);
  assert.equal(wall.slot,wallSlot);
  assert.equal(refund(wall),0);
  assert.equal(s.units.find(u=>u.id==="carrier" && u.side===0).drones,catalog.carrier.droneCap);
  setModifiers(s,all);
  assert.equal(buy(s,"fighter"),"");
  assert.equal(team.stats.trained,3+catalog.rifle.squad);
  assert.equal(team.queue.length,0);
  assert.equal(team.gold,gold);
});

test("instant building updates outposts immediately, respects occupied sites and keeps army capacity", () => {
  const s=practice(), team=s.teams[0];
  setModifiers(s,{...all,army:false});
  const place=position=>command(s,0,{type:"buy",id:"tower",position});
  assert.ok(place(team.buildEdge+1));
  const sector=2, at=Sim.SCREEN*sector+200;
  for (const x of [at,at+70,at+140]) assert.equal(place(x),"");
  assert.ok(place(at));
  assert.equal(team.stats.built,3);
  assert.equal(Sim.sectorStatus(s,0,sector).kind,"outpost");
  for (let i=3;i<Sim.MAX_ARMY;i+=3) assert.equal(buy(s,"carrier"),"");
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY);
  assert.match(buy(s,"tank"),/兵力/);
  assert.equal(buy(s,"mine"),"");
  assert.equal(team.queue.length,0);
  assert.equal(team.gold,500);
  assert.equal(team.stats.spent,0);
  assert.equal(s.time,0);
});

function fillArmy(s,side) {
  const tank=s.units.find(u=>u.side===side && u.id==="tank");
  const remaining=Sim.MAX_ARMY-Sim.armyCount(s,side);
  for (let i=0;i<remaining;i++) s.units.push({...tank,uid:s.nextUid++});
  return tank.uid;
}

test("army bypass alone retains prices, card timers, skill costs and queued reservations when disabled", () => {
  const s=practice(), team=s.teams[0];
  fillArmy(s,0);
  assert.match(buy(s,"tank"),/兵力/);
  assert.ok(setModifiers(s,{...off,army:true}));
  assert.equal(Sim.unlimitedArmy(s,0),true);
  assert.match(buy(s,"apocalypse"),/金币/);
  assert.match(command(s,0,{type:"skill",id:"drop"}),/能量/);
  team.gold=5000;
  assert.equal(buy(s,"carrier"),"");
  assert.match(buy(s,"carrier"),/冷却/);
  assert.equal(buy(s,"rifle"),"");
  assert.equal(team.queue.length,2);
  assert.equal(team.gold,5000-catalog.carrier.cost-catalog.rifle.cost);
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY+4);
  setModifiers(s,off);
  assert.equal(Sim.unlimitedArmy(s,0),false);
  assert.equal(s.usedModifiers.army,true);
  assert.match(buy(s,"tank"),/兵力/);
  step(s,catalog.carrier.time+catalog.rifle.time);
  assert.equal(team.queue.length,0);
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY+4);
  assert.equal(s.units.filter(u=>!u.side && u.squadId).length,catalog.rifle.squad);
  assert.equal(s.units.find(u=>!u.side && u.id==="carrier").drones,10);
  assert.equal(buy(s,"mine"),"");
  assert.match(buy(s,"tank"),/兵力/);
  const lost=s.units.filter(u=>!u.side && u.id==="tank").slice(-5);
  for(const u of lost) u.hp=0;
  step(s,1/30);
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY-1);
  assert.equal(buy(s,"tank"),"");
  assert.match(buy(s,"fighter"),/兵力/);
});

test("over-cap mixed charges and selection commands work before and after disabling the modifier", () => {
  const s=practice();
  setModifiers(s,all);
  for(let i=0;i<Sim.MAX_ARMY+3;i++) assert.equal(buy(s,["kamikaze","sapper","ram"][i%3]),"");
  const n=Sim.MAX_ARMY+3;
  assert.equal(Sim.chargeCount(s,0),n);
  assert.equal(Sim.armyCount(s,0),n+3);
  assert.equal(command(s,0,{type:"charge"}),"");
  const attackers=s.units.filter(u=>u.side===0 && catalog[u.id].suicide);
  assert.ok(attackers.every(u=>!u.holding));
  setModifiers(s,off);
  assert.equal(command(s,0,{type:"retreat"}),"");
  assert.ok(attackers.every(u=>u.retreating));
  const ids=[...new Map(attackers.map(u=>[Sim.unitKey(u),u.uid])).values()];
  assert.equal(ids.length,n);
  assert.equal(command(s,0,{type:"move",ids,position:5700}),"");
  assert.ok(attackers.every(u=>Number.isFinite(u.destination)));
  assert.equal(command(s,0,{type:"attack",ids}),"");
  assert.ok(attackers.every(u=>u.destination===undefined && !u.retreating));
  assert.equal(command(s,0,{type:"retreat"}),"");
  assert.equal(command(s,0,{type:"charge"}),"");
  assert.equal(Sim.chargeCount(s,0),0);
});

test("a destroyed transport unloads both soldiers even above the regular cap in unlimited mode", () => {
  const s=practice();
  fillArmy(s,0);
  setModifiers(s,all);
  assert.equal(buy(s,"apc"),"");
  s.units.find(u=>!u.side && u.id==="apc").hp=0;
  step(s,1/30);
  assert.equal(Sim.armyCount(s,0),Sim.MAX_ARMY+2);
});

test("bot and LAN sides retain their own cap, drop and selection bounds even with stale preferences", () => {
  for (const s of [practice(),create({ai:false})]) {
    if(s.ai) setModifiers(s,all);
    else {
      s.modifiers={...all};
      s.usedModifiers={...all};
    }
    for (const side of s.ai?[1]:[0,1]) {
      const uid=fillArmy(s,side);
      s.teams[side].energy=100;
      assert.match(buy(s,"rifle",side),/兵力/);
      assert.match(command(s,side,{type:"skill",id:"drop"}),/兵力/);
      assert.match(command(s,side,{type:"attack",ids:Array(Sim.MAX_ARMY+1).fill(uid)}),/请选择/);
      assert.equal(Sim.armyCount(s,side),Sim.MAX_ARMY);
    }
  }
});

test("unlimited airstrikes track independent passes, protect fog and restore the latest real cooldown", () => {
  const s=practice(), team=s.teams[0];
  setModifiers(s,{...off,skills:true});
  const cast=()=>command(s,0,{type:"skill",id:"strike"});
  assert.match(cast(),/目标/);
  for (const u of s.units) u.cooldown=500;
  const target=s.units.find(u=>u.id==="tank" && u.side===1);
  target.x=Sim.front(s,0);
  Sim.updateVision(s);
  team.energy=17;
  team.strikeReadyAt=20;
  assert.equal(cast(),"");
  assert.equal(command(s,0,{type:"strike"}),"");
  step(s,.4);
  assert.equal(cast(),"");
  assert.equal(team.energy,17);
  assert.equal(team.stats.skills.strike,3);
  assert.equal(team.earlierStrikes.length,2);
  assert.equal(Tactics.cooldown(s,0,"strike"),0);
  setModifiers(s,off);
  assert.match(cast(),/冷却/);
  assert.equal(Tactics.cooldown(s,0,"strike"),40);
  const hit=Math.round(target.maxHp*.16);
  step(s,1.6);
  assert.equal(target.hp,target.maxHp-2*hit);
  step(s,.4);
  assert.equal(target.hp,target.maxHp-3*hit);
  for (const side of [0,1]) {
    const view=Sim.playerView(s,side).teams[0];
    assert.equal(view.strike.hits,undefined);
    assert.equal(view.earlierStrikes,undefined);
  }
  target.x=team.strike.right-1;
  const restored=JSON.parse(JSON.stringify(s));
  step(s,1.5);
  step(restored,1.5);
  assert.equal(team.earlierStrikes,undefined);
  assert.ok(team.strike);
  assert.equal(target.hp,target.maxHp-3*hit);
  assert.equal(restored.units.find(u=>u.uid===target.uid).hp,target.hp);
  step(s,.4);
  assert.equal(team.strike,null);
});

test("a building's refundable cost is fixed at order time, independent of toggles before delivery and sale", () => {
  const s=practice(), team=s.teams[0];
  assert.equal(buy(s,"wall"),"");
  setModifiers(s,freeOrders);
  assert.equal(buy(s,"wall"),"");
  step(s,catalog.wall.time);
  const paid=s.units.find(u=>u.side===0 && u.id==="wall");
  assert.equal(refund(paid),Math.floor(catalog.wall.cost/2));
  assert.ok(!Object.hasOwn(paid,"costBasis"));
  const before=team.gold;
  assert.equal(sell(s,paid),"");
  assert.equal(team.gold,before+refund(paid));
  setModifiers(s,off);
  step(s,catalog.wall.time);
  const free=s.units.find(u=>u.side===0 && u.id==="wall");
  assert.equal(refund(free),0);
  const saved=team.gold;
  assert.equal(sell(s,free),"");
  assert.ok(sell(s,free));
  assert.equal(team.gold,saved);
  assert.equal(s.events.at(-1).amount,0);
  assert.equal(team.stats.built,2);
  assert.equal(team.stats.spent,catalog.wall.cost);
  assert.equal(refund(s.units.find(u=>u.line)),0);
});

test("free factory stacks refund zero and round once after merging an odd paid amount", () => {
  const s=practice(), team=s.teams[0], {factory}=catalog;
  setModifiers(s,freeOrders);
  for (let i=0;i<3;i++) assert.equal(buy(s,"factory"),"");
  step(s,3*factory.time);
  const sites=()=>s.units.filter(u=>u.id==="factory" && u.side===0);
  assert.deepEqual(sites().map(refund),[0,0]);
  setModifiers(s,off);
  assert.equal(buy(s,"factory"),"");
  step(s,factory.time);
  assert.equal(sites().length,1);
  const [merged]=sites(), before=team.gold;
  assert.equal(merged.stacks,4);
  assert.equal(refund(merged),Math.floor(factory.cost/2));
  assert.equal(sell(s,merged),"");
  assert.equal(team.gold,before+Math.floor(factory.cost/2));
});

for (const id of ["mine","factory"]) test(id+" merges retain only paid components, even across queued orders and saves", () => {
  let s=practice();
  s.teams[0].gold=5000;
  // Paid + free, free + paid, two free and two paid all merge in one chain.
  for (const gold of [false,true,true,false,true,true,false,false]) {
    assert.equal(setModifiers(s,{gold,cooldown:true}),true);
    assert.equal(buy(s,id),"");
    if (s.teams[0].queue.length===4) {
      s=JSON.parse(JSON.stringify(s));
      step(s,4*catalog[id].time);
    }
  }
  setModifiers(s,off);
  const team=s.teams[0], buildings=s.units.filter(u=>u.side===0 && u.id===id);
  assert.equal(buildings.length,1);
  const [u]=buildings;
  assert.equal(u.stacks,8);
  assert.equal(u.costBasis,4*catalog[id].cost);
  assert.equal(refund(u),2*catalog[id].cost);
  assert.equal(team.stats.spent,4*catalog[id].cost);
  assert.equal(team.stats.orders[id],8);
  assert.equal(team.stats.built,8);
  assert.equal(team.stats.merged,7);
  assert.equal(team.income,Sim.incomeFor(id==="mine"?8:0,id==="factory"?8:0));
  const before=team.gold;
  assert.equal(sell(s,u),"");
  assert.equal(team.gold,before+refund(u));
  assert.equal(team.income,Sim.incomeFor(0,0));
});
