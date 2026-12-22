"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim } = globalThis;
const raid = {type:"attack",wave:"raid"}, main = {type:"attack",wave:"main"};
const noRaid = "没有待命的掠袭机";
const local = (side,x) => side ? Sim.WIDTH-x : x;
const order = (s,side,action) => assert.equal(Sim.command(s,side,action),"");
const match = () => {
  const s=Sim.create({ai:false,seed:86});
  for(const t of s.teams) t.gold=10000;
  s.supplyPlan.nextAt=999;
  return s;
};
function recruit(s,side,id) {
  const uid=s.nextUid;
  order(s,side,{type:"buy",id});
  Sim.step(s,Sim.catalog[id].time);
  return s.units.find(u=>u.uid===uid);
}
function checkReady(s,side,...expected) {
  const view=JSON.parse(JSON.stringify(Sim.playerView(s,side)));
  for(const state of [s,view])
    assert.deepEqual(Sim.raidReady(state,side).map(u=>u.uid),expected.map(u=>u.uid));
}

for(const side of [0,1]) {
  test("side "+side+" launches its main force with escorts, then sends only idle jets",()=>{
    const s=match(), team=s.teams[side];
    const fighter=recruit(s,side,"fighter"), bomber=recruit(s,side,"bomber");
    const heli=recruit(s,side,"heli"), squad=recruit(s,side,"sapper");
    recruit(s,1-side,"fighter");
    checkReady(s,side,fighter,bomber);
    const jets=structuredClone([fighter,bomber]);
    const energy=team.energy;
    order(s,side,main);
    assert.deepEqual([fighter,bomber],jets);
    assert(!heli.holding && squad.holding && squad.followUid);
    assert.equal(team.energy,energy+7*4); // Opening tank, two sentries and the helicopter.
    assert.equal(Sim.command(s,side,main),"全军已在进攻");
    const others=()=>s.units.filter(u=>u!==fighter && u!==bomber);
    const before=structuredClone(others());
    order(s,side,raid);
    assert.deepEqual(others(),before);
    assert.equal(team.energy,energy+7*5);
    assert(!fighter.holding && bomber.holding && bomber.raidWait.escort===fighter.uid);
    checkReady(s,side);
    assert.equal(Sim.command(s,side,raid),noRaid);
    assert.equal(team.energy,energy+7*5);
    const second=Math.floor(s.time);
    Sim.step(s,1);
    assert(!bomber.holding && !bomber.raidWait);
    assert.equal(team.energy,energy+7*6+Math.floor(s.time)-second);
  });

  test("side "+side+" first flies the escort past the bomber without moving either plane instantly",()=>{
    const s=match(), team=s.teams[side];
    const bomber=recruit(s,side,"bomber"), fighter=recruit(s,side,"fighter");
    const strip=Sim.LINES[0]-360;
    bomber.x=local(side,strip);
    fighter.x=local(side,strip-170);
    const energy=team.energy;
    order(s,side,raid);
    assert.equal(bomber.x,local(side,strip));
    assert.equal(fighter.x,local(side,strip-170));
    assert.deepEqual(Sim.playerView(s,side).units.find(u=>u.uid===bomber.uid).raidWait,bomber.raidWait);
    assert(Sim.command(s,side,{type:"attack",ids:[bomber.uid]}));
    for(let frame=0;frame<60 && bomber.raidWait;frame++) {
      assert.equal(local(side,bomber.x),strip);
      assert(!bomber.moving && bomber.holding && !bomber.dropped);
      Sim.step(s,1/30);
    }
    const lead=local(side,fighter.x)-local(side,bomber.x);
    assert(lead>=110 && lead<=130);
    assert(!bomber.raidWait && !bomber.holding && bomber.moving);
    assert.equal(team.energy,energy+14+1);
  });

  test("side "+side+" can cancel a queued takeoff without receiving a second deployment credit",()=>{
    const s=match(), team=s.teams[side];
    const jet=recruit(s,side,"fighter"), bomber=recruit(s,side,"bomber");
    const energy=team.energy;
    order(s,side,raid);
    Sim.step(s,1/30);
    assert(bomber.raidWait);
    order(s,side,{type:"retreat"});
    assert(!bomber.raidWait && bomber.retreating && bomber.holding);
    assert.equal(team.energy,energy+7);
    checkReady(s,side);
    Sim.step(s,24);
    checkReady(s,side,jet,bomber);
    assert(!bomber.dropped && !bomber.spentSortie && jet.spentSortie);
    const before=team.energy;
    order(s,side,raid);
    assert.equal(team.energy,before);
    Sim.step(s,4);
    assert.equal(team.energy,before+7+4);
    assert(!bomber.holding && !bomber.raidWait);
  });

  test("side "+side+" preserves recalled jets and credits each airframe only once",()=>{
    const s=match(), team=s.teams[side];
    const jet=recruit(s,side,"fighter");
    order(s,side,raid);
    Sim.step(s,1);
    const bomber=recruit(s,side,"bomber");
    const flying=structuredClone(jet);
    checkReady(s,side,bomber);
    order(s,side,raid);
    assert.deepEqual(jet,flying);
    order(s,side,{type:"retreat"});
    Sim.step(s,.2);
    assert(jet.retreating && !jet.returning);
    checkReady(s,side);
    const recalled=structuredClone([jet,bomber]);
    order(s,side,main);
    assert.equal(Sim.command(s,side,raid),noRaid);
    assert.deepEqual([jet,bomber],recalled);
    Sim.step(s,6);
    assert(jet.returning && jet.retreating);
    checkReady(s,side,bomber);
    const until=jet.returnAt, energy=team.energy;
    order(s,side,raid);
    assert.equal(team.energy,energy);
    assert.equal(jet.returnAt,until);
    Sim.step(s,until-s.time);
    assert(jet.holding && local(side,jet.x)<Sim.SCREEN);
    checkReady(s,side,jet);
    const parkedEnergy=team.energy;
    order(s,side,raid);
    assert.equal(team.energy,parkedEnergy);
    assert(!jet.holding && !jet.retreating && !jet.returning);
  });

  test("side "+side+" keeps a recalled fresh plane grounded in transit and separates the drop order",()=>{
    const s=match(), team=s.teams[side];
    const jet=recruit(s,side,"bomber");
    order(s,side,{type:"retreat"});
    assert(jet.holding && jet.retreating);
    checkReady(s,side);
    assert.equal(Sim.command(s,side,raid),noRaid);
    Sim.step(s,24);
    checkReady(s,side,jet);
    team.energy=100;
    order(s,side,{type:"skill",id:"drop"});
    order(s,side,{type:"retreat"});
    Sim.step(s,1/30);
    const key=team.drop.units[0].squadId;
    assert.equal(team.retreatDropId,key);
    const energy=team.energy;
    order(s,side,raid);
    assert.equal(team.energy,energy+7);
    assert.equal(team.retreatDropId,key);
    const before=structuredClone(jet);
    order(s,side,main);
    assert.deepEqual(jet,before);
    assert.equal(team.retreatDropId,undefined);
    Sim.step(s,team.drop.landAt-s.time);
    const landed=s.units.filter(u=>u.squadId===key);
    assert(landed.length && landed.every(u=>!u.retreating));
  });
}

test("local formations are independent, and a later raid cannot recruit an airborne fighter",()=>{
  const s=match();
  const first=recruit(s,0,"fighter"), bomber=recruit(s,0,"bomber");
  first.x=190;
  order(s,0,raid);
  assert(!first.holding && !bomber.holding && !bomber.raidWait);
  Sim.step(s,8);
  const other=recruit(s,0,"bomber");
  first.x=other.x;
  const flying=structuredClone(first);
  order(s,0,raid);
  assert.deepEqual(first,flying);
  assert(!other.holding && !other.raidWait);
});

test("the closest new escort sets the takeoff, with a deadline and immediate release after its loss",()=>{
  for(const lost of [false,true]) {
    const s=match();
    const rear=recruit(s,0,"fighter"), bomber=recruit(s,0,"bomber");
    Sim.step(s,1);
    const close=recruit(s,0,"fighter");
    rear.x=bomber.x-450;
    close.x=bomber.x-220;
    order(s,0,raid);
    assert.equal(bomber.raidWait.escort,close.uid);
    if(lost) close.hp=0;
    else close.empUntil=s.time+10;
    if(!lost) {
      Sim.step(s,4-1/30);
      assert(bomber.holding && bomber.raidWait);
    }
    Sim.step(s,1/30);
    assert(!bomber.holding && !bomber.raidWait && bomber.moving);
  }
});

test("invalid wave orders leave both armies untouched and legacy selected and full attacks still work",()=>{
  const s=match(), jet=recruit(s,0,"fighter"), bomber=recruit(s,0,"bomber");
  const before=structuredClone(s);
  for(const action of [{...raid,wave:"all"},{...main,wave:null},{...raid,wave:[]},
    {...main,ids:[jet.uid]},{...raid,target:1},{...raid,ids:[]},{...main,target:null},
    {...raid,type:"retreat"},{...main,type:"move",ids:[jet.uid],position:500}]) {
    assert.equal(Sim.command(s,0,action),"指令无效");
    assert.deepEqual(s,before);
  }
  order(s,0,{type:"attack",ids:[jet.uid]});
  checkReady(s,0,bomber);
  order(s,0,{type:"attack"});
  checkReady(s,0);
  assert(s.units.filter(u=>!u.side && Sim.catalog[u.id].speed).every(u=>!u.holding));
});
