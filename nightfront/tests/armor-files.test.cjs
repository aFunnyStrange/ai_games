"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;

for(const side of [0,1]){
  const local=x=>side?Sim.WIDTH-x:x;
  for(const group of [["tank","tank","tank"],["apocalypse","apocalypse","apocalypse"],["tank","behemoth","apocalypse"]]){
    test("side "+side+" "+group.join("/")+" advance at their own speed in staggered files",()=>{
      const s=Sim.create({ai:false,seed:4});
      s.units=s.units.filter(u=>u.line);
      s.teams[side].gold=4000;
      for(const id of group){
        s.teams[side].buyReady={};
        assert.equal(Sim.command(s,side,{type:"buy",id}),"");
      }
      Sim.step(s,50);
      const tanks=s.units.filter(u=>u.side===side && !u.line);
      assert.deepEqual(tanks.map(u=>u.file||0),[0,1,2]);
      assert.ok(tanks.every(u=>u.y===0 && Sim.targetClass(u)==="armor"));
      const wall={uid:s.nextUid++,side:1-side,id:"wall",x:local(7000),slot:Sim.WIDTH-7000,y:0,hp:1e5,maxHp:1e5};
      s.units.push(wall);
      assert.equal(Sim.command(s,side,{type:"attack",wave:"main"}),"");
      const start=tanks.map(u=>local(u.x));
      Sim.step(s,2);
      tanks.forEach((u,i)=>assert.ok(Math.abs(local(u.x)-start[i]-2*Sim.catalog[u.id].speed)<.001));
      const first=new Map();
      for(let i=0;i<48 && first.size<3;i++){
        Sim.step(s,.5);
        for(const e of s.events)if(e.type==="shot" && e.side===side && !first.has(e.uid))first.set(e.uid,e.time);
      }
      assert.equal(first.size,3);
      if(new Set(group).size===1)assert.ok(Math.max(...first.values())-Math.min(...first.values())<1);
      else assert.ok(first.get(tanks[0].uid)<first.get(tanks[2].uid));
      assert.equal(Sim.command(s,side,{type:"retreat"}),"");
      assert.ok(tanks.every(u=>u.retreating));
    });
  }

  test("side "+side+" explosion ranks by distance, excludes allies and counts each target class separately",()=>{
    const s=Sim.create({ai:false,sandbox:true});
    s.units=[];
    function unit(id,dx,team=1-side){
      const u={id,side:team,x:local(7200+dx),y:Sim.catalog[id].altitude,uid:s.nextUid++,hp:1000,maxHp:1000,cooldown:999,guard:true};
      s.units.unshift(u);return u;
    }
    const safe=[unit("tank",0,side),unit("heli",0),unit("tank",65)];
    const armor=Array.from({length:9},(_,i)=>unit("tank",i));
    const foot=Array.from({length:16},(_,i)=>unit("rifle",i/2));
    const walls=Array.from({length:11},(_,i)=>unit("wall",i));
    s.shots.push({id:"tank",side,uid:armor.at(-1).uid,x:local(7200),y:0,air:false,power:80,due:1/30});
    Sim.step(s,1/30);
    const damage=u=>1000-u.hp;
    assert.deepEqual(armor.map(damage),[100,80,64,50,38,28,20,14,0]);
    assert.deepEqual(foot.slice(0,5).map(damage),[80,80,80,72,64]);
    assert.equal(damage(foot.at(-1)),0);
    assert.deepEqual(walls.slice(0,5).map(damage),[80,80,80,80,60]);
    assert.equal(damage(walls.at(-1)),0);
    assert.ok(safe.every(u=>!damage(u)));
  });
}

test("nightmare values scouted tanks within one ram blast more than dispersed tanks",()=>{
  function score(gap){
    const s=Sim.create({difficulty:4,seed:84});
    const tank=s.units.find(u=>!u.side && u.id==="tank");
    for(let i=0;i<3;i++)s.units.push({...tank,uid:s.nextUid++,x:Sim.WIDTH-Sim.LINES[0]-50-i*gap,cooldown:30});
    s.ai.buyAt=0;
    Sim.step(s,1/30);
    return s.ai.scores.disrupt;
  }
  assert.ok(score(18)>score(100));
});

for(const [id,power] of [["sapper",125],["ram",390],["kamikaze",220]]){
  for(const shot of [false,true])test(id+" caps damage against overlapping vehicles on "+(shot?"interception":"contact"),()=>{
    const s=Sim.create({ai:false,sandbox:true});
    const unit=(id,side,x)=>({id,side,x,y:0,uid:s.nextUid++,hp:1000,maxHp:1000,cooldown:99,guard:true});
    const charge={...unit(id,0,7200),guard:false,ramming:true,y:id==="kamikaze"?12:0};
    const tanks=Array.from({length:9},(_,i)=>unit("tank",1,7202+i));
    s.units=[charge,...tanks];
    if(shot){
      charge.disabledUntil=10;
      s.shots.push({id:"sniper",side:1,uid:charge.uid,x:charge.x,y:charge.y,air:!!charge.y,power:5000,due:1/30});
    }
    Sim.step(s,.1);
    assert.equal(charge.detonated?.charge,shot?"shot":"contact");
    const yieldPerHit=shot && id==="kamikaze"?power/2:power;
    assert.deepEqual(tanks.map(t=>1000-t.hp),[1,.8,.64,.5,.38,.28,.2,.14,0].map(f=>Math.round(yieldPerHit*f)));
  });
}
