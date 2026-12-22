"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim=globalThis.Sim, frame=1/30;

function exercise(side,i){
  const s=sim.create({ai:false,seed:36}), team=s.teams[side], gap=sim.GAPS[i];
  const point=x=>side?sim.WIDTH-x:x;
  s.units=s.units.filter(u=>u.line && (u.side===side || u.line>i+1));
  for (const u of s.units) u.cooldown=120;
  s.teams[1-side].line=i+2;
  s.supplyPlan.lines[1-side]=i+2;
  s.supplyPlan.nextAt=1000;
  if(i){
    team.scouting[0]=sim.GAPS[0].ticks;
    team.scoutReach[0]=60;
  }
  const add=(id,x)=>{
    const d=sim.catalog[id];
    const u={id,uid:s.nextUid++,side,x:point(x),y:d.altitude,hp:d.hp,maxHp:d.hp,
      holding:false,guard:true,cooldown:99,moving:false};
    if(!d.speed)u.slot=x;
    s.units.push(u);
    return u;
  };
  const move=(u,position)=>assert.equal(sim.command(s,side,{type:"move",ids:[u.uid],position}),"");
  const cleared=()=>sim.report(s).events.filter(e=>e.text.includes("探明")).length;
  return {s,team,gap,add,point,move,cleared};
}

for(const side of [0,1])for(const i of [0,1]){
  const label=" side "+side+" gap "+i;
  test("any point in the open sector counts, only eligible troops contribute"+label,()=>{
    const {s,team,gap,add,point}=exercise(side,i);
    assert.equal(gap.left,sim.WIDTH-Math.floor(sim.LINES[i]/sim.SCREEN)*sim.SCREEN);
    assert.equal(gap.mark-gap.left,.6*sim.SCREEN);
    assert.equal(gap.required,60);
    assert.equal(gap.seconds,i?30:45);
    const a=add("rifle",gap.left-1);
    for(const id of ["tower","medic","support","bomber"])add(id,gap.mark+2);
    add("rifle",gap.mark+1).parachute=true;
    sim.step(s,2);
    assert.equal(team.scouting[i],0);
    assert.equal(team.scoutReach[i],0);
    a.x=point(gap.left);
    sim.step(s,2);
    assert.equal(team.scouting[i],60);
    assert.equal(team.scoutReach[i],0);
    a.x=point(gap.left+sim.SCREEN/4);
    sim.step(s,frame);
    assert.equal(team.scoutReach[i],25);
    a.x=point(gap.mark-1);
    sim.step(s,frame);
    assert.equal(team.scouting[i],62);
    assert.equal(team.scoutReach[i],59);
    a.x=point(gap.left-1);
    sim.step(s,frame);
    assert.equal(team.scouting[i],0);
    assert.equal(team.scoutReach[i],59);
    a.x=point(gap.right);
    sim.step(s,frame);
    assert.equal(team.scouting[i],1);
    assert.equal(team.scoutReach[i],60);
    assert.equal(sim.routeClear(team,i),false);
    const own=sim.playerView(s,side).teams[side], other=sim.playerView(s,1-side).teams[side];
    assert.equal(own.scouting[i],1);
    assert.equal(own.scoutReach[i],60);
    assert.equal(other.scouting,undefined);
    assert.equal(other.scoutReach,undefined);
  });
  test("time alone is permanent but does not unlock the route until the column reaches 60%"+label,()=>{
    const {s,team,gap,add,point,move,cleared}=exercise(side,i);
    const a=add("rifle",gap.left);
    sim.step(s,gap.seconds);
    assert.equal(team.scouting[i],gap.ticks);
    assert.equal(team.scoutReach[i],0);
    assert.equal(sim.routeClear(team,i),false);
    assert.equal(cleared(),0);
    a.hp=0;
    sim.step(s,1);
    assert.equal(team.scouting[i],gap.ticks);
    const speed=sim.catalog.tank.speed;
    const start=gap.mark-speed*.45*1.5*frame;
    const tank=add("tank",start);
    move(tank,gap.right+90);
    sim.step(s,frame);
    assert.ok(Math.abs(point(tank.x)-start-speed*.45*frame)<.001);
    assert.equal(team.scoutReach[i],59);
    assert.equal(sim.routeClear(team,i),false);
    sim.step(s,frame);
    assert.ok(point(tank.x)>=gap.mark);
    assert.equal(team.scoutReach[i],60);
    assert.equal(sim.routeClear(team,i),true);
    const crossed=point(tank.x);
    sim.step(s,1);
    assert.ok(Math.abs(point(tank.x)-crossed-speed)<.001);
    assert.equal(cleared(),1);
  });
  test("advance first, withdraw at full speed, then hold the entrance with relief troops"+label,()=>{
    const {s,team,gap,add,point,cleared}=exercise(side,i);
    const scout=add("scout",gap.mark);
    sim.step(s,2);
    assert.equal(team.scoutReach[i],60);
    assert.equal(team.scouting[i],60);
    assert.equal(sim.routeClear(team,i),false);
    assert.equal(sim.command(s,side,{type:"retreat"}),"");
    sim.step(s,1);
    assert.ok(Math.abs(gap.mark-point(scout.x)-sim.catalog.scout.speed)<.001);
    assert.equal(team.scouting[i],0);
    assert.equal(team.scoutReach[i],60);
    const a=add("rifle",gap.left+8);
    sim.step(s,3);
    const relief=add("tank",gap.left+25);
    sim.step(s,2);
    assert.equal(team.scouting[i],150);
    a.hp=0;
    sim.step(s,gap.seconds-5-frame);
    assert.equal(team.scouting[i],gap.ticks-1);
    assert.equal(sim.routeClear(team,i),false);
    assert.equal(cleared(),0);
    sim.step(s,frame);
    assert.equal(team.scouting[i],gap.ticks);
    assert.equal(sim.routeClear(team,i),true);
    relief.hp=0;
    sim.step(s,2);
    assert.equal(team.scouting[i],gap.ticks);
    assert.equal(team.scoutReach[i],60);
    assert.equal(cleared(),1);
    const next=add("tank",gap.left+1);
    delete next.guard;
    sim.step(s,1);
    assert.ok(Math.abs(point(next.x)-gap.left-1-sim.catalog.tank.speed)<.01);
  });
  test("a waypoint cannot skip scouting but rearward movement is unrestricted"+label,()=>{
    const {s,team,gap,add,point,move}=exercise(side,i);
    const u=add("scout",gap.left+4), start=point(u.x);
    move(u,gap.right+90);
    sim.step(s,1);
    const at=point(u.x);
    assert.ok(Math.abs(at-start-sim.catalog.scout.speed*.45)<.01);
    move(u,gap.left-250);
    sim.step(s,.25);
    assert.ok(Math.abs(at-point(u.x)-sim.catalog.scout.speed*7/30)<.01);
    move(u,gap.right+90);
    sim.step(s,12);
    assert.equal(team.scoutReach[i],60);
    assert.equal(team.scouting[i],s.tick);
    assert.equal(sim.routeClear(team,i),false);
    for(let j=team.scouting[i];j<gap.ticks;j++){
      const before=point(u.x);
      sim.step(s,frame);
      assert.ok(point(u.x)-before<=sim.catalog.scout.speed*.45*frame+.001);
      if(j+1<gap.ticks)assert.ok(point(u.x)<gap.right);
    }
    assert.equal(team.scouting[i],gap.ticks);
    assert.equal(sim.routeClear(team,i),true);
    sim.step(s,.5);
    assert.ok(point(u.x)>gap.right);
  });
  test("the last 40% advances faster with less time left, capped at 45% speed"+label,()=>{
    function advance(remaining) {
      const {s,team,gap,add,point,move}=exercise(side,i);
      team.scoutReach[i]=60;
      team.scouting[i]=gap.ticks-remaining*30;
      const scout=add("scout",gap.mark);
      move(scout,gap.right+90);
      sim.step(s,1);
      return point(scout.x)-gap.mark;
    }
    const first=advance(30),later=advance(15),last=advance(2);
    assert.ok(first>0 && first<later && later<last);
    assert.ok(Math.abs(last-sim.catalog.scout.speed*.45)<.001);
  });
}

test("clearing the first route neither pre-fills the second nor opens scouting behind intact towers",()=>{
  const {s,team,gap,add}=exercise(0,0);
  const next=sim.GAPS[1];
  team.scouting[0]=gap.ticks-1;
  add("rifle",gap.mark);
  // A hovering aircraft can reach the second sector before ground troops.
  add("drone",next.mark);
  sim.step(s,1);
  assert.equal(sim.routeClear(team,0),true);
  assert.equal(sim.routeClear(team,1),false);
  assert.deepEqual(team.scouting,[gap.ticks,0]);
  assert.deepEqual(team.scoutReach,[60,0]);
  for(const u of s.units)if(u.side===1 && u.line===2)u.hp=0;
  sim.step(s,frame);
  assert.equal(s.teams[1].line,3);
  assert.deepEqual(team.scouting,[gap.ticks,1]);
  assert.deepEqual(team.scoutReach,[60,60]);
});

test("home sectors, neutral ground and fast passes remain unaffected",()=>{
  const {s,team,gap,add,point}=exercise(1,0);
  const units=sim.GAPS.map(g=>add("tank",sim.WIDTH-g.left-.35*sim.SCREEN));
  units.push(add("tank",sim.WIDTH/2-.1*sim.SCREEN),add("fighter",gap.mark));
  const start=units.map(u=>point(u.x));
  for(const u of units)delete u.guard;
  sim.step(s,.2);
  units.forEach((u,i)=>assert.ok(point(u.x)-start[i]>=sim.catalog[u.id].speed*.2-.001));
  assert.deepEqual(team.scouting,[0,0]);
  assert.deepEqual(team.scoutReach,[0,0]);
});
