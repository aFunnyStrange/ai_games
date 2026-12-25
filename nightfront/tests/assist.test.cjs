const test=require("node:test"), assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim,Tactics}=globalThis;
const row=(id,x,count=1)=>({id,x,count});
const tier=(min,...ids)=>({min,ids});
const config={orders:true,buy:[tier(850,"apocalypse","fortress"),tier(500,"fighter","bomber"),tier(350,"rifle")]};
function auto(s,side,plan,clock={},guest=false){
  const orders=[];
  Tactics.assist(guest?Sim.playerView(s,side):s,side,plan,clock,a=>{
    orders.push(a.id);
    assert.equal(Sim.command(s,side,a),"");
    return true;
  });
  return orders;
}
for(const side of [0,1]){
  test("tier gate, money reserve and restart after partial success "+side,()=>{
    for(const [gold,n] of [[849,0],[850,1],[1320,2],[1600,3],[1800,4],[2000,5]]){
      const s=Sim.create({ai:false}),t=s.teams[side],clock={};
      t.gold=gold;
      const sent=auto(s,side,config,clock,!!side);
      assert.deepEqual(sent,config.buy.flatMap(r=>r.ids).slice(0,n));
      assert(t.gold>=300);
      if(n){
        t.gold=3000;
        Sim.step(s,.5);
        assert.deepEqual(auto(s,side,config,clock,!!side),config.buy.flatMap(r=>r.ids).slice(n));
        delete t.buyReady.apocalypse;
        Sim.step(s,.5);
        assert.equal(auto(s,side,config,clock,!!side)[0],"apocalypse");
      }
    }
  });
  test("energy accumulated between casts is usable, manual skills stay live "+side,()=>{
    const s=Sim.create({ai:false}),t=s.teams[side],clock={};
    const plan={casts:true,skill:[tier(45,"haste"),tier(55,"drop")]};
    t.energy=97;
    assert.deepEqual(auto(s,side,plan,clock,!!side),["haste"]);
    Sim.step(s,2.95);
    assert.deepEqual(auto(s,side,plan,clock,!!side),[]);
    Sim.step(s,.1);
    assert.deepEqual(auto(s,side,plan,clock,!!side),["drop"]);
    t.energy=100;
    assert.equal(Sim.command(s,side,{type:"skill",id:"shield",position: Tactics.plan(s,side,"shield").position}),"");
    assert.deepEqual(auto(s,side,plan,clock,!!side),[]);
  });
  test("five squads close to real weapon range and all soldiers fire "+side,()=>{
    for(const id of ["rifle","grenadier","heavy"]){
      const a=[[row(id,180,5)],[row("wall",160)]];
      const s=Sim.training(side?a.reverse():a,30),wall=s.units.find(u=>u.id==="wall");
      wall.hp=wall.maxHp=1e6;
      const fired=new Set();
      for(let i=0;i<15;i++){
        Sim.step(s,1);
        for(const e of s.events)if(e.type==="shot" && e.id===id)fired.add(e.uid);
      }
      const men=s.units.filter(u=>u.id===id);
      assert.equal(fired.size,5*Sim.catalog[id].squad);
      assert(men.every(u=>Math.abs(u.x-wall.x)<=Sim.catalog[id].range+.01));
      assert(new Set(men.map(u=>Math.round(u.x))).size>=8);
    }
  });
}
test("one surviving engineer can renew smoke on a ten second cycle",()=>{
  const s=Sim.training([[row("engineer",150)],[row("wall",700)]]);
  s.units.forEach(u=>u.guard=true);
  Sim.step(s,.1);
  assert.equal(s.smoke.length,1);
  const start=s.smoke[0].until-5;
  s.units[0].hp=s.units[1].hp=0;
  Sim.step(s,5);
  assert.deepEqual(Sim.playerView(s,0).smoke,[]);
  Sim.step(s,5);
  assert.equal(s.smoke.length,1);
  assert(Math.abs(s.smoke[0].until-15-start)<1e-6);
});
test("screen pass releases three light bombs and shields only the leading friendly position",()=>{
  const s=Sim.training([[row("veil",650),row("wall",130),row("wall",300)],[row("wall",160)]]);
  const shots=new Set();
  for(let i=0;i<15;i++){
    Sim.step(s,.2);
    for(const e of s.events)if(e.id==="veil" && e.type==="shot")shots.add(e.seq);
  }
  assert.equal(shots.size,3);
  assert.equal(s.smoke.length,1);
  const p=s.smoke[0];
  assert.equal(p.x,Sim.WIDTH/2-130);
  assert.equal(p.until-p.start,5);
  assert.equal(Sim.catalog.veil.damage,45);
  for(const u of s.units.filter(u=>u.id==="wall")){
    u.x=p.x;
    s.shots.push({id:"rifle",uid:u.uid,side:1-u.side,x:p.x,y:0,power:100,due:s.time});
    u.hp=u.maxHp;
  }
  Sim.step(s,.1);
  for(const u of s.units.filter(u=>u.id==="wall"))assert.equal(u.maxHp-u.hp,u.side?100:70);
});
test("Maus is a single-target shield, not another area gun",()=>{
  const d=Sim.catalog.maus;
  assert(d.hp>Sim.catalog.apocalypse.hp && d.damage<Sim.catalog.tank.damage && !d.splash);
  const s=Sim.training([[row("maus",60)],[row("wall",70,2)]]);
  Sim.step(s,1);
  assert.equal(s.units.filter(u=>u.hp<u.maxHp).length,1);
});

for(const side of [0,1]){
  test("850 tier skips cooling Apocalypse without bypassing the next threshold "+side,()=>{
    const s=Sim.create({ai:false}),team=s.teams[side],clock={};
    const plan={orders:true,buy:[tier(850,"apocalypse","fortress"),tier(500,"carrier")]};
    const check=gold=>{team.gold=gold;return auto(s,side,plan,clock,!!side);};
    assert.deepEqual(check(850),["apocalypse"]);
    assert.equal(team.gold,300);
    Sim.step(s,.5);
    assert.deepEqual(check(850),["fortress"]);
    assert.equal(team.gold,380);
    Sim.step(s,.5);
    assert.deepEqual(check(849),[]);
    Sim.step(s,.5);
    assert.deepEqual(check(850),["carrier"]);
  });
  test("automatic skills skip cooldowns and missing targets but respect each threshold "+side,()=>{
    const s=Sim.create({ai:false}),team=s.teams[side],clock={};
    const plan={casts:true,skill:[tier(65,"shield","repair"),tier(55,"drop","haste")]};
    const check=energy=>{team.energy=energy;return auto(s,side,plan,clock,!!side);};
    team.skillReadyAt.shield=40;
    assert.deepEqual(check(64),[]);
    Sim.step(s,.3);
    assert.deepEqual(check(65),["drop"]);
    Sim.step(s,2.9);
    assert.deepEqual(check(100),[]);
    Sim.step(s,.1);
    assert.deepEqual(check(45),["haste"]);
    Sim.step(s,3);
    assert.deepEqual(check(100),[]);
    assert.equal(clock.next,0);
  });
  for(const failure of ["threshold","rejected"]){
    test("auto skills restart after "+failure+" side "+side,()=>{
      const s=Sim.create({ai:false}),team=s.teams[side],clock={},sent=[];
      const config={casts:true,skill:[tier(0),tier(45,"haste"),tier(55,"drop","shield")]};
      const check=()=>Tactics.assist(side?Sim.playerView(s,side):s,side,config,clock,action=>{
        sent.push(action.id);
        return action.id!=="drop";
      });
      team.energy=100;
      check();
      Sim.step(s,3);
      if(failure==="threshold")team.energy=50;
      check();
      assert.equal(clock.next,0);
      assert.deepEqual(sent,failure==="rejected"?["haste","drop"]:["haste"]);
      team.energy=100;
      Sim.step(s,.3);
      check();
      assert.equal(sent.at(-1),"haste");
    });
  }
}
test("assist cannot buy or cast for the computer seat",()=>{
  const s=Sim.create({ai:true});
  s.teams[1].gold=3000;s.teams[1].energy=100;
  assert.deepEqual(auto(s,1,{...config,casts:true,skill:[tier(45,"haste")]}),[]);
});

for(const side of [0,1]){
  test("assisted orders reserve manual slots including queued squads and carriers "+side,()=>{
    const s=Sim.create({ai:false,sandbox:true}),t=s.teams[side],clock={};
    s.units=[];
    t.gold=10000;
    const plan={orders:true,armyLimit:4,buy:[tier(0,"carrier","rifle"),tier(0,"heavy")]};
    assert.equal(Sim.command(s,side,{type:"buy",id:"tank"}),"");
    assert.deepEqual(auto(s,side,plan,clock,!!side),["carrier"]);
    assert.equal(Sim.armyCount(s,side),4);
    Sim.step(s,.5);
    assert.deepEqual(auto(s,side,plan,clock,!!side),[]);
    assert.equal(Sim.command(s,side,{type:"buy",id:"rifle"}),"");
    assert.equal(Sim.armyCount(s,side),5);
  });
  test("overflow stops lower rows and retries first priority without inhibiting skills "+side,()=>{
    const s=Sim.create({ai:false,sandbox:true}),t=s.teams[side],clock={};
    const deployed=Sim.armyCount(s,side);
    t.gold=10000;t.energy=100;
    const plan={orders:true,casts:true,skill:[tier(0,"haste")],armyLimit:deployed+2,
      buy:[tier(0,"carrier"),tier(0,"rifle")]};
    assert.deepEqual(auto(s,side,plan,clock,!!side),["haste"]);
    Sim.step(s,.5);
    plan.armyLimit=deployed+3;
    assert.deepEqual(auto(s,side,plan,clock,!!side),["carrier"]);
  });
}
test("default auto cap counts deployed units and reserves slots while guest orders await acknowledgement",()=>{
  const s=Sim.training([[row("tank",300)],[row("tank",300,109)]]);
  s.teams[1].gold=5000;
  const sent=[];
  Tactics.assist(Sim.playerView(s,1),1,{orders:true,buy:[tier(0,"rifle","heavy")]},{},a=>sent.push(a.id));
  assert.deepEqual(sent,["rifle"]);
});
