"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim,Tactics}=globalThis;
const frame=1/30;
for(const side of [0,1]){
  const make=()=>Sim.create({attacker:side,ai:false,seed:1});
  const defender=1-side;
  test("siege "+side+" starts on vacant home screens facing three intact batteries",()=>{
    const s=make(), t=s.teams[side];
    assert.equal(Sim.armyCount(s,side),0);
    assert.equal(s.units.some(u=>u.side===side),false);
    assert.equal(s.units.filter(u=>u.line).length,12);
    assert.equal(Sim.armyCount(s,defender),3);
    for(let i=1;i<6;i++){
      assert.equal(Sim.sectorStatus(s,side,i).kind,"empty");
      assert.equal(Sim.reason(s,side,"tower",i*Sim.SCREEN+500),"");
    }
    assert.ok(Sim.reason(s,side,"tower",t.buildEdge+100));
    assert.equal(Sim.routeClear(t,0),false);
    assert.equal(Sim.routeClear(s.teams[defender],0),true);
    Sim.step(s,12);
    assert.equal(s.supply.x,Sim.WIDTH/2);
    assert.equal(t.gold,680);
    assert.equal(s.teams[defender].gold,644);
    assert.equal(Sim.productionRate(s,side),1.2);
    assert.equal(Sim.productionRate(s,defender),1);
    for(const team of s.teams){
      team.gold=5000;team.energy=100;
      assert.equal(Sim.command(s,team.side,{type:"buy",id:"mine"}),"");
      assert.equal(Sim.command(s,team.side,{type:"buy",id:"apocalypse"}),"");
      assert.equal(Sim.command(s,team.side,{type:"skill",id:"drop"}),"");
    }
    assert.equal(Sim.buyCooldown(s,side,"apocalypse"),24);
    assert.equal(Sim.buyCooldown(s,defender,"apocalypse"),30);
    assert.ok(Math.abs(Tactics.cooldown(s,side,"drop")-20.8)<.001);
    Sim.step(s,4);
    assert.equal(t.income,Math.round(1.25*s.teams[defender].income));
    assert.ok(t.queue[0].left<s.teams[defender].queue[0].left);
  });
  test("siege "+side+" final frame counts and arrivals after the deadline cannot reverse a hold",()=>{
    for(const late of [false,true]){
      const s=make(), hq=s.teams[defender];
      s.units=[];
      hq.line=4;
      hq.hp=1;
      s.tick=900*30-1;s.time=s.tick/30;
      s.shots.push({id:"rifle",side,sourceUid:1,uid:hq.uid,x:hq.x,y:0,air:false,power:100,due:900+(late?frame:0)});
      Sim.step(s,1);
      assert.equal(s.time,900);
      assert.equal(s.winner,late?defender:side);
      assert.equal(hq.hp,late?1:0);
      assert.equal(Sim.outcome(Sim.playerView(s,1)),s.winner);
      assert.equal(Sim.report(s).attacker,side);
    }
  });
  test("siege "+side+" entry cannot attack or be destroyed and counterpush leaves assembly space",()=>{
    const s=make(),t=s.teams[side];
    const enemy=s.units.find(u=>u.id==="tank");
    enemy.holding=false;enemy.moving=true;
    enemy.x=t.x;
    s.shots.push({id:"tank",side:defender,sourceUid:enemy.uid,uid:t.uid,x:t.x,y:0,air:false,power:100000,due:frame});
    Sim.step(s,3);
    assert.equal(t.hp,t.maxHp);
    assert.equal(t.stats.damage,0);
    assert.equal(s.winner,null);
    assert.ok(t.buildEdge>=Sim.SCREEN);
    assert.equal(Sim.command(s,side,{type:"buy",id:"tank"}),"");
    Sim.step(s,10);
    const unit=s.units.find(u=>u.side===side);
    assert.ok(unit && Number.isFinite(unit.x));
  });
}
test("classic is unaffected by the siege deadline",()=>{
  const s=Sim.create({ai:false});
  s.tick=900*30;
  Sim.step(s,frame);
  assert.equal(s.winner,null);
  assert.equal(Sim.armyCount(s,0),3);
});
