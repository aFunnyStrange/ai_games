"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim,Tactics}=globalThis;
const frame=1/30;
const at=(side,x)=>side ? Sim.WIDTH-x : x;

function gapBox(side,line,kind,owner=side) {
  const s=Sim.create({ai:false,seed:442}), team=s.teams[owner];
  s.units=s.units.filter(u=>u.line && (u.side!==side || u.line>=line));
  s.supplyPlan.lastSide=owner;
  Sim.step(s,frame);
  const box=s.supply;
  assert.equal(s.teams[side].line,line);
  assert.ok(["assault","guard"].includes(box.kind));
  assert.equal(box.blockedSide,null,"both sides can collect a breach drop");
  const rearSector=Math.floor(Sim.LINES[line-1]/Sim.SCREEN);
  assert.equal(at(side,box.x),(rearSector+1.5)*Sim.SCREEN);
  box.kind=kind;
  const tank={uid:s.nextUid++,side:owner,id:"tank",x:box.x,y:0,hp:380,maxHp:380,
    guard:true,holding:false,cooldown:999};
  s.units.push(tank);
  Sim.step(s,4.1);
  assert.equal(s.supply,null);
  assert.equal(team.combatSupply.kind,kind);
  s.units=s.units.filter(u=>u!==tank);
  s.supplyPlan.nextAt=999;
  return {s,team,buff:team.combatSupply};
}

for(const side of [0,1]) for(const kind of ["guard","assault"]) {
  test("breach crate "+kind+" on side "+side+" waits for the correct tower event",()=>{
    const line=2+side, {s,team,buff}=gapBox(side,line,kind);
    assert(buff.standby && buff.line===line);
    assert.deepEqual(Sim.playerView(s,1-side).teams[side].combatSupply,buff);
    const apply=(k,number)=>Tactics.combatModifier(s,team,k,number,100);
    Sim.step(s,60);
    assert.equal(apply(kind,null),100);
    assert.equal(apply(kind,line-1),100);
    assert.equal(apply(kind==="guard"?"assault":"guard",line),100);
    assert(buff.standby);
    assert.equal(apply(kind,line),kind==="guard"?75:125);
    assert.equal(buff.standby,false);
    assert.equal(apply(kind,null),kind==="guard"?82:118);
    assert.equal(apply(kind,line-1),kind==="guard"?82:118);
    Sim.step(s,20-frame);
    assert(team.combatSupply);
    Sim.step(s,frame);
    assert.equal(team.combatSupply,null);
  });
  test("attacking side "+side+" gets instant field rate for "+kind+" with no tower reserve",()=>{
    const {s,team,buff}=gapBox(1-side,2,kind,side);
    assert(!buff.standby && !buff.line);
    let total=0;
    for(let i=0;i<50;i++)total+=Tactics.combatModifier(s,team,kind,1,2);
    assert.equal(total,kind==="guard"?82:118);
    Sim.step(s,20);
    assert.equal(team.combatSupply,null);
  });
}

test("untriggered reserves expire or are discarded when the corresponding line falls",()=>{
  for(const expired of [false,true]){
    const {s,team}=gapBox(1,2,"guard");
    if(expired)Sim.step(s,100);
    else {
      s.units=s.units.filter(u=>u.side!==1 || u.line!==2);
      Sim.step(s,frame);
    }
    assert.equal(team.combatSupply,null);
  }
});

test("real damage resolves ammunition before protection, then shields, excluding economic buildings",()=>{
  const s=Sim.create({ai:false,seed:123,sandbox:true});
  s.units=[];
  for(const side of [0,1])s.teams[side].combatSupply={
    kind:side?"guard":"assault",until:20,line:0,standby:false,remainder:0
  };
  const hit=id=>{
    const u={id,side:1,uid:s.nextUid++,guard:true,hp:500,maxHp:500,x:6500,y:0,cooldown:999,shieldUntil:5,shieldHp:10};
    s.units.push(u);
    s.shots.push({id:"rifle",side:0,uid:u.uid,x:u.x,y:10,due:s.time,air:false,power:100});
    Sim.step(s,frame);
    return 500-u.hp;
  };
  assert.equal(hit("heavy"),118-21-10);
  assert.equal(hit("mine"),118-10);
  assert.equal(s.teams[0].stats.damage,87+108);
});
