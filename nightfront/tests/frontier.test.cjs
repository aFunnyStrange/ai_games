const test=require("node:test"),assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const row=(id,x=90,count=1)=>({id,x,count});
const make=variant=>Sim.create({...Sim.scenario(variant),ai:false,seed:17});
const jump=(s,t)=>{s.time=t;s.tick=t*30;Sim.step(s,1/30);};
test("smoke protects either army without breaking target lock or stacking",()=>{
  const fight=(id,smoke)=>{
    const s=Sim.training([[row(id,60)],[row("tank",60)]]);
    if(smoke)s.smoke=Array(smoke).fill({x:7800,until:5});
    const t=s.units.at(-1);
    t.cooldown=8;
    Sim.step(s,1.35);
    return t.maxHp-t.hp;
  };
  assert.ok(fight("tank",1)>0);
  assert.ok(fight("tank",1)<fight("tank",0));
  assert.equal(fight("tank",2),fight("tank",1));
  for(const id of ["flame","mortar","heli"])assert.equal(fight(id,1),fight(id,0));
  const s=Sim.training([[row("engineer",50,2)],[row("tank")]]);
  Sim.step(s,.2);
  assert.equal(s.smoke.length,1);
  assert.equal(s.units.filter(u=>u.smoked).length,3);
});
test("a delay holds a group for two seconds, a retreat cancels it",()=>{
  const s=make(),u=s.units.find(u=>!u.side && u.id==="tank"),x=u.x;
  const delay=()=>Sim.command(s,0,{type:"delay",ids:[u.uid]});
  assert.equal(delay(),"");
  Sim.step(s,1.95);
  assert.equal(u.x,x);
  Sim.step(s,.25);
  assert.ok(u.x>x);
  delay();
  assert.equal(Sim.command(s,0,{type:"retreat"}),"");
  assert.equal(u.depart,undefined);
});
test("APC passengers can deploy once and survive the empty hull",()=>{
  const s=Sim.training([[row("apc")],[row("wall")]]);
  const car=s.units[0],a={type:"unload",ids:[car.uid]};
  assert.equal(Sim.command(s,0,a),"");
  assert.ok(Sim.command(s,0,a));
  car.hp=0;
  Sim.step(s,.1);
  assert.equal(s.units.filter(u=>u.id==="rifle").length,2);
});
test("one arc costs one intercept, listeners report a coarse private region",()=>{
  const s=Sim.training([[row("listener",120),row("interceptor",90,2),row("wall",40)],[row("howitzer",190)]]);
  const towers=s.units.filter(u=>u.id==="interceptor");
  const gun=s.units.at(-1),wall=s.units[3];
  gun.cooldown=3.2;
  Sim.step(s,4.2);
  assert.equal(towers.reduce((n,u)=>n+(u.blocks||0),0),1);
  assert.equal(wall.hp,wall.maxHp);
  assert.ok(Math.abs(s.teams[0].echo.x-gun.x)<=120);
  assert.equal(Sim.playerView(s,1).teams[0].echo,undefined);
  assert.equal(Object.keys(s.teams[0].echo).length,2);
  const car=s.units[0];
  Sim.command(s,0,{type:"move",ids:[car.uid],position:7400});
  Sim.step(s,.2);assert.equal(car.setup,0);
  const direct=Sim.training([[row("interceptor",70)],[row("tank",70)]]);
  Sim.step(direct,1);assert.ok(direct.units[0].hp<direct.units[0].maxHp);
});
test("switch resets economy and orders, carries report and scores net loss",()=>{
  const s=make("swap");
  const old=s.nextUid;
  s.teams[0].gold=5000;
  s.teams[0].stats.damage=70;
  s.units.find(u=>u.line===3).hp-=400;
  jump(s,479+29/30);
  assert.ok(Math.abs(s.first.damage-400/4700)<1e-9);
  assert.equal(s.attacker,1);assert.equal(s.time,0);assert.equal(s.winner,null);
  assert.equal(s.teams[0].gold,500);
  assert.equal(s.teams[1].gold,1100);
  assert.equal(s.teams[1].income,33);
  assert.equal(Sim.productionRate(s,1),1.7);
  assert.ok(s.units.every(u=>u.uid>=old));
  assert.equal(Sim.playerView(s,1).report,undefined);
  jump(s,479+29/30);
  assert.equal(s.winner,0);
  assert.equal(Sim.elapsed(s),960);
  assert.equal(Sim.report(s).teams[0].damage,70);
  assert.equal(Sim.outcome(Sim.playerView(s,1)),0);
});
test("short swap mirrors five screens, industry, skills and the only battery",()=>{
  const s=make("swap");
  for(const side of [0,1]){
    assert.equal(s.attacker,side);
    assert.equal(s.teams[1-side].line,3);
    const towers=s.units.filter(u=>u.line);
    assert.deepEqual(towers.map(u=>u.id),["rail","sam"]);
    assert.ok(towers.every(u=>u.line===3 && u.side===1-side));
    const worldMin=Sim.mapStart(s,0),worldMax=Sim.mapEnd(s,0);
    assert.equal(worldMax-worldMin,5*Sim.SCREEN);
    for(const owner of [0,1]){
      const lo=Sim.mapStart(s,owner),hi=Sim.mapEnd(s,owner);
      assert.equal(lo,owner===side?10400:0);
      const tiles=Array.from({length:5},(_,i)=>Sim.sectorStatus(s,owner,lo/Sim.SCREEN+i).kind);
      assert.deepEqual(tiles,owner===side?["entry","empty","empty","fixed","base"]:["base","fixed","empty","empty","entry"]);
      assert.equal(Sim.command(s,owner,{type:"buy",id:"mine"}),"");
      assert.ok(s.teams[owner].queue[0].position>=lo+Sim.BUILD_MIN);
      assert.ok(Sim.reason(s,owner,"tower",lo-1));
      for(const band of [Sim.strikeZone(s,owner),Tactics.zone(s,owner,"drop")]){
        assert.ok(band.left>=worldMin && band.right<=worldMax);
      }
      assert.ok(Sim.routeClear(s.teams[owner],0) && Sim.routeClear(s.teams[owner],1));
      assert.ok(Sim.command(s,owner,{type:"move",ids:[1],position:hi+1}));
    }
    Sim.step(s,12);
    assert.equal(s.supply.x,(worldMin+worldMax)/2);
    assert.ok(s.units.every(u=>u.x>=worldMin && u.x<=worldMax));
    for(const t of towers)t.hp=0;
    Sim.step(s,.1);
    assert.equal(s.teams[1-side].line,4);
    jump(s,479+29/30);
  }
  assert.equal(s.winner,2);
  assert.equal(s.first.lines,1);
  assert.equal(s.second.lines,1);
});
test("earlier HQ capture wins after both legs",()=>{
  const s=make("swap");
  s.teams[1].hp=0;jump(s,211);
  s.teams[0].hp=0;jump(s,210);
  assert.equal(s.winner,1);
});
for(const mode of ["escort","pursuit"])test(mode+" trucks have no slots, orders, passengers or repair",()=>{
  const s=make(mode),side=1-s.attacker;
  const before=Sim.armyCount(s,side);
  jump(s,28);
  const truck=s.units.find(u=>u.convoy);
  assert.equal(Sim.armyCount(s,side),before);
  assert.equal(Tactics.repairable(truck),false);
  assert.deepEqual(Sim.groupIds(s,side,[truck.uid]),[]);
  assert.ok(Sim.command(s,side,{type:"unload",ids:[truck.uid]}));
  truck.hp=0;jump(s,88);
  assert.equal(s.lost,1);
  s.units.find(u=>u.convoy).hp=0;
  Sim.step(s,.1);assert.equal(s.winner,s.attacker);
  assert.equal(Sim.outcome(Sim.playerView(s,1)),s.winner);
});
test("trial rule 01 fixes both deployments, forbids air and industry",()=>{
  const s=Sim.create(Sim.scenario("trial"));
  assert.equal(s.teams[0].gold,2400);
  for(const id of ["mine","factory","fighter","carrier"])assert.ok(Sim.reason(s,0,id));
  assert.equal(Sim.reason(s,0,"tank"),"");
  Sim.step(s,11);
  assert.equal(s.wave,1);assert.equal(s.teams[0].gold,2400);
  assert.equal(s.teams[0].income,0);
  Sim.step(s,170);assert.equal(s.winner,1);
});

for(const side of [0,1])test("laser guard blocks one arc per pulse, vents, and never attacks "+side,()=>{
  const rows=[[row("aegis",100),row("maus",80)],[row("wall",850)]];
  const s=Sim.training(side?rows.reverse():rows);
  const car=s.units.find(u=>u.id==="aegis"),tank=s.units.find(u=>u.id==="maus");
  car.guard=tank.guard=true;car.cooldown=0;
  function send(id,ticks=1){
    const d=Sim.catalog[id];
    s.shots.push({id,side:1-side,uid:tank.uid,x:tank.x,y:0,power:d.damage,
      ...(d.arc?{arcFrom:s.teams[1-side].x}:{}),due:(s.tick+ticks)/30});
    Sim.step(s,ticks/30);
  }
  send("howitzer");
  assert.equal(car.blocks,1);assert.equal(tank.hp,tank.maxHp);
  send("volley",8);assert.equal(car.blocks,1);assert(tank.hp<tank.maxHp);
  send("volley");send("howitzer",9);send("volley",9);
  assert.equal(car.blocks,4);assert.equal(car.cooldown,3.6);
  send("howitzer",107);assert.equal(car.blocks,4);
  send("howitzer");assert.equal(car.blocks,5);
  send("tank",9);send("breaker");send("bomber");
  assert.equal(car.blocks,5);
  car.disabledUntil=s.time+1;send("howitzer");assert.equal(car.blocks,5);
  assert.equal(s.teams[side].stats.byUnit.aegis,undefined);
});

test("one arc consumes one block even under overlapping lasers and a tower",()=>{
  const s=Sim.training([[row("aegis",100,2),row("interceptor",80),row("wall",60)],[row("howitzer",200)]]);
  Sim.step(s,1.5);
  assert.equal(s.units.reduce((n,u)=>n+(u.blocks||0),0),1);
  assert.equal(s.units.find(u=>u.id==="interceptor").blocks,1);
});
