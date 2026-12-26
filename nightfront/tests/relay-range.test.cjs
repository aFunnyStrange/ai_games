const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const row=(id,x=250,count=1)=>({id,x,count});
const relay=()=>Sim.create({ai:false,relay:true,seed:42});
const C=Sim.RELAY.center;
const wait=(s,t)=>{s.tick=t*30;s.time=t;};

test("range honors squad sizes, positions, quantity, aircraft, prices and untouched rematches",()=>{
  const input=[[row("rifle",100,2),row("ram",250)],[row("tank",175,3),row("sam",500)]];
  const copy=JSON.stringify(input),s=Sim.training(input);
  assert.equal(s.units.length,15);
  assert.equal(s.teams[0].stats.spent,305);
  assert.deepEqual(s.units.filter(u=>u.id==="tank").map(u=>u.x),[C+175,C+193,C+211]);
  assert.equal(new Set(s.units.slice(0,10).map(Sim.unitKey)).size,2);
  assert.equal(s.units[0].x,C-100);
  const initial=JSON.stringify(s.units);
  Sim.step(s,90);
  assert.notEqual(s.winner,null);
  assert.equal(s.range.bursts[0].contact+s.range.bursts[0].shot,1);
  assert.equal(JSON.stringify(input),copy);
  assert.equal(JSON.stringify(Sim.training(input).units),initial);
  assert.equal(s.supply,null);
  assert.equal(s.teams[0].hp,7600);
  assert.throws(()=>Sim.training([[],input[0]]));
  assert.throws(()=>Sim.training([[row("carrier",50,41)],input[1]]));
  for(const id of ["mine","factory","base","missing"])assert.throws(()=>Sim.training([[row(id)],input[0]]));
});
for(const side of [0,1]){
  test("only AA advances against aircraft and ground movement resumes against mixed targets "+side,()=>{
    const setup=extra=>{
      const rows=[[row("tank",300),row("flak",400)],[row("heli",750),...extra]];
      return Sim.training(side?rows.reverse():rows,30);
    };
    const local=u=>side?Sim.WIDTH-u.x:u.x;
    for(const mixed of [false,true]){
      const s=setup(mixed?[row("tank",900)]:[]);
      const tank=s.units.find(u=>u.side===side && u.id==="tank");
      const aa=s.units.find(u=>u.id==="flak");
      Sim.step(s,1);
      assert.equal(local(tank)>C-300,mixed);
      assert.ok(local(aa)>C-400);
      if(mixed){
        s.units.find(u=>u.side!==side && u.id==="tank").hp=0;
        const x=tank.x;
        Sim.step(s,1);
        assert.equal(tank.x,x);
      }
    }
  });
  test("raiders re-enter ahead of the most advanced ground target after turnaround "+side,()=>{
    const rows=[[row("bomber")],[row("maus")]];
    const s=Sim.training(side?rows.reverse():rows,60);
    const jet=s.units.find(u=>u.id==="bomber"),tank=s.units.find(u=>u.id==="maus");
    const local=x=>side?Sim.WIDTH-x:x;
    tank.x=local(C-2450);
    jet.returning=true;jet.returnAt=0;
    Sim.step(s,1/30);
    assert.ok(local(jet.x)<local(tank.x)-500);
    Sim.step(s,5);
    assert.ok(tank.hp<tank.maxHp);
    assert.equal(local(tank.x),C-2450);
  });
}

test("both rotorcraft intercept a moving main tank with a distant ground objective",()=>{
  for(const id of ["heli","gunship"])for(const x of [110,300])for(const side of [0,1]){
    const rows=[[row(id,x),row("wall",1200)],[row("tank",x)]];
    const s=Sim.training(side?rows.reverse():rows,30);
    const tank=s.units.find(u=>u.id==="tank"),start=tank.x;
    Sim.step(s,12);
    assert.ok(Math.abs(tank.x-start)>150);
    assert.ok(tank.hp<=0,id);
  }
});

test("all combat cards can enter a live exercise, including static targets",()=>{
  for(const d of Object.values(Sim.catalog)){
    if(d.income)continue;
    const s=Sim.training([[row(d.id,100)],[row("tank",100)]],30);
    Sim.step(s,1);
    assert.ok(s.units.every(u=>Number.isFinite(u.hp+u.x+u.y)),d.id);
  }
  const s=Sim.training([[row("sam",1100)],[row("sam",1100)]],30);
  Sim.step(s,60);
  assert.equal(s.time,30);
  assert.equal(s.range.timeout,true);
});
test("relay map limits and state survive mirrored LAN projection",()=>{
  const s=relay();
  for(const side of [0,1]){
    assert.equal(s.units.filter(u=>u.side===side&&u.line).length,3);
    assert.ok(Sim.previewSite(s,side,"mine")>Sim.RELAY.edge);
    assert.ok(Sim.reason(s,side,"tower",C));
    assert.ok(Sim.reason(s,side,"tower",500));
    assert.equal(Sim.reason(s,side,"tower",C-700),"");
    assert.equal(Sim.sectorStatus(s,side,4).kind,"base");
    const v=Sim.playerView(s,side);
    assert.ok(Sim.matchesScenario(v,"relay"));
    assert.ok(!Sim.matchesScenario(v,undefined));
    assert.ok(!Sim.matchesScenario({...v,relay:{...v.relay,score:[0,121]}},"relay"));
  }
  Sim.step(s,80);
  assert.ok(!s.supply);
  assert.deepEqual(s.relay.score,[0,0]);
});
for(const side of [0,1]){
  test("side "+side+" first advancing infantry holds automatically, then may advance again",()=>{
    const s=relay();
    Sim.command(s,side,{type:"attack",wave:"main"});
    Sim.step(s,35);
    assert.ok(s.relay.score[side]>0);
    const u=s.units.find(u=>u.side===side&&u.guard&&u.relayGuard);
    assert.ok(u);
    Sim.command(s,side,{type:"attack",ids:[u.uid]});
    Sim.step(s,6);
    assert.ok(Math.abs(u.x-C)>140);
  });
}
test("four seconds to connect, one per second, contest breaks the clock",()=>{
  const s=relay();
  const u=s.units.find(u=>!u.side && u.id==="rifle");
  Object.assign(u,{x:C,holding:false,guard:true,cooldown:120});
  Sim.step(s,4);
  assert.equal(s.relay.progress,120);
  assert.equal(s.relay.score[0],0);
  Sim.step(s,2);
  assert.equal(s.relay.score[0],2);
  const tank=s.units.find(u=>u.side&&u.id==="tank");
  Object.assign(tank,{x:C+100,cooldown:120});
  Sim.step(s,1/30);
  assert.equal(s.relay.progress,0);
  assert.equal(s.relay.contested,true);
  u.x=C-500;
  Sim.step(s,6);
  assert.deepEqual(s.relay.score,[2,0]);
  assert.equal(s.relay.owner,null);
});
test("relay score, base destruction, deadline, overtime and draw",()=>{
  let s=relay();
  s.relay.score=[0,120];
  assert.equal(Sim.outcome(s),1);
  s.teams[1].hp=0;
  assert.equal(Sim.outcome(s),0);
  s=relay();wait(s,479);s.teams[1].hp--;
  Sim.step(s,1);assert.equal(s.winner,0);
  s=relay();wait(s,479);s.relay.score=[1,4];
  Sim.step(s,1);assert.equal(s.winner,1);
  s=relay();wait(s,479);Sim.step(s,1);
  assert.ok(s.relay.sudden);
  s.teams[0].hp--;
  assert.equal(Sim.outcome(s),null);
  s.relay.score[1]++;
  assert.equal(Sim.outcome(s),1);
  s.relay.score[1]=0;Sim.step(s,61);
  assert.equal(s.winner,2);
  assert.equal(s.time,540);
});
