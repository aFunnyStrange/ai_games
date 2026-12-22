"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim, Tactics} = globalThis;
const {catalog, MAX_ARMY, command, armyCount, step} = Sim;
const tick = 1 / 30;

function battle() {
  const s = Sim.create({ai:false, seed:439});
  // One ground-only target survives repeated attacks. Neither aircraft
  // casualties nor a breakthrough should shorten this soak test.
  s.units = s.units.filter(u=>u.line && (!u.side || u.line!==1 || u.id==="cannon"));
  const target = s.units.find(u=>u.side && u.line===1);
  target.hp = target.maxHp = 1000000;
  s.supplyPlan.nextAt = 1000;
  return {s,target};
}

function wing(s,side,id) {
  const team=s.teams[side];
  team.gold=100000;
  // Accelerate preparation only. All purchases, placements and orders
  // still pass through the real queue, cap checks and spawn routines.
  for(let i=0;i<MAX_ARMY;i++) {
    delete team.buyReady[id];
    assert.equal(command(s,side,{type:"buy",id}),"");
    assert.equal(armyCount(s,side),i+1);
    team.queue[0].left=tick;
    step(s,tick);
  }
  step(s,catalog[id].cooldown);
  const units=s.units.filter(u=>u.side===side && u.id===id);
  assert.equal(units.length,MAX_ARMY);
  return units;
}

function checkCap(s,side,id) {
  const team=s.teams[side], before=team.gold;
  assert.equal(armyCount(s,side),MAX_ARMY);
  for(let i=0;i<10;i++) assert.equal(command(s,side,{type:"buy",id}),"兵力已达上限");
  assert.equal(team.gold,before);
  assert.equal(team.queue.length,0);
}

function monitor(s,t) {
  let peakShots=0,peakEvents=0,fired=0;
  t.after(()=>t.diagnostic("peak in-flight="+peakShots+", events="+peakEvents+", total fired="+fired));
  return frames=>{
    const before=fired;
    for(let n=0;n<frames;n++) {
      const seq=s.seq;
      step(s,tick);
      peakShots=Math.max(peakShots,s.shots.length);
      peakEvents=Math.max(peakEvents,s.events.length);
      for(let i=s.events.length-1;i>=0 && s.events[i].seq>seq;i--) {
        const e=s.events[i];
        assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
        if(e.type==="shot") {
          assert.ok(Number.isFinite(e.tx) && Number.isFinite(e.ty));
          fired++;
        }
      }
      assert.ok(s.shots.every(p=>Number.isFinite(p.due) && Number.isFinite(p.x) && Number.isFinite(p.y)));
      assert.ok(s.units.every(u=>Number.isFinite(u.x) && Number.isFinite(u.y) && Number.isFinite(u.hp)));
      assert.equal(s.winner,null);
    }
    return fired-before;
  };
}

// Exercise the actual art and effect loops in the most crowded frames.
// Reject invalid Canvas arguments without allocating a full-size bitmap.
function draw(s,center,t) {
  let calls=0,depth=0;
  const check=(...args)=>{
    calls++;
    for(const value of args) if(typeof value==="number" && !Number.isFinite(value)) assert.fail("Nonfinite canvas argument");
  };
  const gradient={addColorStop:check};
  const pen=new Proxy({
    globalAlpha:1,save(){depth++;},restore(){assert.ok(--depth>=0);},
    arc(...args){check(...args);assert.ok(args[2]>=0);},
    ellipse(...args){check(...args);assert.ok(args[2]>=0 && args[3]>=0);},
    createRadialGradient(...args){check(...args);assert.ok(args[2]>=0 && args[5]>=0);return gradient;},
    createLinearGradient(...args){check(...args);return gradient;},
    measureText:()=>({width:50})
  },{get:(obj,k)=>obj[k]??check});
  const surface=()=>({getContext:()=>pen});
  const env=vm.createContext({Sim,Tactics,innerWidth:915,innerHeight:412,devicePixelRatio:3,
    document:{querySelector:surface,createElement:surface},addEventListener(){},Path2D:class {}});
  for(const file of ["art.js","scenery.js","renderer.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),env,{filename:file});
  }
  env.Scenery.paint=()=>({sky:{},h:515});
  env.Renderer.center(center);
  calls=0;
  env.Renderer.frame(s,0,s.time);
  assert.equal(depth,0);
  assert.ok(calls>0);
  assert.ok(calls<16000,"overlapping air strikes should reuse visuals, got "+calls+" canvas calls");
  t.diagnostic("Canvas calls="+calls+" with "+s.events.length+" events and "+s.shots.length+" in flight");
}

test("120 bombers at capacity complete two runs, recall, park at HQ and relaunch",t=>{
  const {s,target}=battle(), jets=wing(s,0,"bomber"), advance=monitor(s,t);
  checkCap(s,0,"bomber");
  // Align first releases as in a synchronized second pass.
  for(const jet of jets) jet.x=target.x-catalog.bomber.speed*.75;
  assert.equal(command(s,0,{type:"attack"}),"");
  const payload=MAX_ARMY*catalog.bomber.bombCount;
  assert.equal(advance(16),payload);
  draw(s,target.x,t);
  advance(16);
  draw(s,target.x,t);
  assert.ok(target.hp<target.maxHp);
  advance(90);
  assert.ok(jets.every(u=>u.returning));
  checkCap(s,0,"bomber");
  assert.equal(advance(18*30),payload);
  assert.ok(jets.every(u=>!u.returning && !u.holding));
  assert.equal(command(s,0,{type:"retreat"}),"");
  advance(10*30);
  assert.ok(jets.every(u=>!u.returning && !u.retreating && u.holding && u.x<Sim.SCREEN));
  assert.equal(s.shots.length+s.events.length,0);
  checkCap(s,0,"bomber");
  assert.equal(command(s,0,{type:"attack"}),"");
  advance(1);
  assert.ok(jets.every(u=>u.moving && !u.holding));
});

test("simultaneous full fighter wings can take losses and reopen production slots",t=>{
  const {s}=battle(), center=Sim.WIDTH/2;
  for(const side of [0,1]) wing(s,side,"fighter");
  for(const u of s.units) if(u.y) u.x=center+(u.side?160:-160);
  for(const side of [0,1]) {
    checkCap(s,side,"fighter");
    assert.equal(command(s,side,{type:"attack"}),"");
  }
  const advance=monitor(s,t);
  assert.ok(advance(12)>=2*MAX_ARMY);
  draw(s,center,t);
  advance(3*30);
  for(const side of [0,1]) {
    assert.ok(armyCount(s,side)<MAX_ARMY);
    assert.equal(command(s,side,{type:"buy",id:"fighter"}),"");
  }
});

test("sustained gunship fire at capacity drains projectiles and visual events after retreat",t=>{
  const {s,target}=battle(), ships=wing(s,0,"gunship"), advance=monitor(s,t);
  for(const ship of ships) ship.x=target.x-150;
  assert.equal(command(s,0,{type:"attack"}),"");
  assert.ok(advance(10*30)>MAX_ARMY*60);
  checkCap(s,0,"gunship");
  draw(s,target.x,t);
  assert.equal(command(s,0,{type:"retreat"}),"");
  advance(10*30);
  assert.equal(s.shots.length,0);
  assert.equal(s.events.length,0);
  assert.equal(armyCount(s,0),MAX_ARMY);
});
