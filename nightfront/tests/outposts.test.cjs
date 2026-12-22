"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim } = globalThis;
const { WIDTH, SCREEN, LINES, GAPS, catalog, step, activeLine, defensePoint, routeClear } = Sim;
const frame = 1/30;
const local = (side,x) => side ? WIDTH-x : x;
const tank = (s,side) => s.units.find(u=>u.side===side && u.id==="tank");
const order = (s,side,action) => assert.equal(Sim.command(s,side,action),"");
const sell = (s,u) => order(s,u.side,{type:"sell",uid:u.uid});
const opposite = i => Sim.SECTORS-1-i;

function checkMap(s,side,sector,kind,owner,line=0) {
  for (const viewer of [0,1]) {
    const i=viewer===side ? sector : opposite(sector);
    const status=Sim.sectorStatus(s,viewer,i);
    assert.equal(status.kind,kind);
    assert.equal(status.owner,owner);
    assert.equal(status.line,line);
    const view=JSON.parse(JSON.stringify(Sim.playerView(s,viewer)));
    assert.deepEqual(Sim.sectorStatus(view,viewer,i),status);
    assert.equal(Sim.canFortify(view,viewer,i),kind!=="base" && kind!=="fixed");
  }
}

function match() {
  const s=Sim.create({ai:false,seed:138});
  s.supplyPlan.nextAt=999;
  for (const t of s.teams) t.gold=10000;
  return s;
}

// Occupation still has to grant the plot before any construction order.
function occupy(s,side,sector,offset=720) {
  const position=sector*SCREEN+offset;
  Object.assign(tank(s,side),{x:local(side,position),holding:false,guard:true});
  step(s,frame);
  assert.ok(s.teams[side].buildEdge>=position);
}

function build(s,side,sector,id,offset) {
  const position=sector*SCREEN+offset;
  order(s,side,{type:"buy",id,position});
  step(s,catalog[id].time);
  const u=s.units.find(u=>u.side===side && u.slot===position && u.id===id);
  assert.ok(u,id+" did not finish");
  return u;
}

function fortify(s,side,sector,start=120) {
  return ["tower","sam","bunker"].map((id,i)=>build(s,side,sector,id,start+i*80));
}

function hit(s,u) {
  s.shots.push({id:"rifle",side:1-u.side,uid:u.uid,x:u.x,y:0,air:false,power:80,due:s.time+frame});
}

test("opponents at the same screen boundary still contest a single sector on both clients",()=>{
  const s=match();
  for(const side of [0,1]) Object.assign(tank(s,side),{x:7*SCREEN,disabledUntil:1});
  step(s,frame);
  checkMap(s,0,7,"contested",null);
  checkMap(s,0,6,"empty",null);
});

test("only the seven initially open sectors can acquire a field line at the start",()=>{
  assert.deepEqual(Sim.OPEN_SECTORS,[2,4,6,7,8,10,12]);
  for (const sector of [0,1,3,5]) {
    const s=match();
    fortify(s,0,sector,sector ? 90 : Sim.BUILD_MIN);
    assert.deepEqual(s.teams[0].outposts,{});
    assert.equal(activeLine(s.teams[0]),1);
  }
});

for (const side of [0,1]) {
  test("fallen fixed sectors become ordinary ground, can be occupied and rebuilt by side "+side,()=>{
    for (const [index,point] of LINES.entries()) {
      const s=match(), defender=1-side, sector=opposite(Sim.sectorAt(point));
      const number=index+1;
      checkMap(s,defender,0,"base",defender);
      checkMap(s,side,sector,"fixed",defender,number);
      const former=s.units.filter(u=>u.side===defender && u.line===number);
      // Even a single surviving original battery must still hold its objective.
      for (const u of s.units)
        if (u.side===defender && (!u.line || u.line<=number) && u!==former[0]) u.hp=0;
      step(s,frame);
      checkMap(s,side,sector,"fixed",defender,number);
      former[0].hp=0;
      step(s,frame);
      checkMap(s,side,sector,"empty",null);
      const lead=tank(s,side);
      occupy(s,side,sector,680);
      checkMap(s,side,sector,"occupied",side);
      const guns=fortify(s,side,sector,220);
      checkMap(s,side,sector,"outpost",side);
      assert.equal(activeLine(s.teams[side]),-sector);
      assert.equal(s.teams[defender].line,number+1);
      assert.deepEqual(s.teams.map(t=>t.paved),[{},{}]);
      for (const u of [...guns,lead]) u.hp=0;
      step(s,frame);
      checkMap(s,side,sector,"empty",null);
      assert.equal(s.teams[defender].line,number+1);
      assert.equal(activeLine(s.teams[side]),1);
    }
  });

  test("side "+side+" contests an established outpost without repeatedly recalling troops or logging the same build",()=>{
    const s=match(), actor=1-side, owner=s.teams[side], lead=tank(s,side);
    const sector=6, other=opposite(sector), hostile=tank(s,actor);
    occupy(s,side,sector,420);
    const guns=fortify(s,side,sector,40);
    order(s,side,{type:"retreat"});
    const rally=lead.destination;
    const originalLand=owner.buildEdge;
    const records=()=>s.milestones.filter(e=>/^(建成前哨防线|前哨防线失守)/.test(e.text));
    const first=records();
    assert.equal(first.length,1);
    for (let n=0;n<4;n++) {
      hostile.x=local(actor,other*SCREEN+50);
      step(s,frame);
      checkMap(s,side,sector,"contested",null);
      assert.equal(activeLine(owner),1);
      assert.ok(!guns.some(u=>u.outpost));
      assert.equal(lead.destination,rally,"a live defending group keeps its station");
      assert.equal(owner.rallyUntil,undefined);
      assert.equal(owner.buildEdge,originalLand);
      hostile.x=local(actor,other*SCREEN-50);
      step(s,frame);
      checkMap(s,side,sector,"outpost",side);
      assert.equal(activeLine(owner),-sector);
      assert.equal(lead.destination,rally);
      assert.deepEqual(records(),first);
    }
    hostile.x=local(actor,other*SCREEN+50);
    step(s,frame);
    order(s,side,{type:"retreat"});
    assert.equal(lead.retreatLine,1,"a fresh retreat targets only a current defense");
    hostile.x=local(actor,other*SCREEN-50);
    step(s,frame);
    assert.equal(lead.retreatLine,1,"control changes must not undo that order");
    order(s,side,{type:"retreat"});
    assert.equal(lead.retreatLine,-sector);
    hostile.x=local(actor,other*SCREEN+50);
    step(s,frame);
    sell(s,guns[0]);
    assert.equal(lead.retreatLine,1,"an actual breach reroutes defenders");
    checkMap(s,side,sector,"contested",null);
    hostile.x=local(actor,other*SCREEN-50);
    step(s,frame);
    checkMap(s,side,sector,"occupied",side);
    assert.equal(records().length,2);
  });

  test("side "+side+" cannot pave a disputed home sector until enemy combatants leave",()=>{
    const s=match(), sector=4, enemy=1-side, hostile=tank(s,enemy);
    // A conventional hovering unit can contest the ground behind a fixed
    // objective. A passing jet and noncombatant cannot.
    const x=local(side,sector*SCREEN+955);
    Object.assign(hostile,{id:"heli",x,y:catalog.heli.altitude,cooldown:999});
    const guns=fortify(s,side,sector,80);
    checkMap(s,side,sector,"contested",null);
    assert.equal(routeClear(s.teams[enemy],0),false);
    assert.ok(!guns.some(u=>u.outpost));
    Object.assign(hostile,{id:"fighter",y:catalog.fighter.altitude});
    step(s,frame);
    checkMap(s,side,sector,"outpost",side);
    assert.equal(routeClear(s.teams[enemy],0),true);
    assert.equal(routeClear(s.teams[enemy],1),false);
    const medic={...hostile,id:"medic",uid:s.nextUid++,y:0};
    s.units.push(medic);
    step(s,frame);
    checkMap(s,side,sector,"outpost",side);
    sell(s,guns[0]);
    checkMap(s,side,sector,"occupied",side);
    assert.equal(routeClear(s.teams[enemy],0),true);
  });

  for (const [i,gap] of GAPS.entries()) {
    const sector=Sim.sectorAt(WIDTH-gap.mark);
    test("side "+side+" fortifies home sector "+sector+" once and permanently lifts only its enemy slowdown",()=>{
      const s=match(), owner=s.teams[side], enemy=s.teams[1-side];
      const others=["wall","radar","mine","factory"].map((id,n)=>build(s,side,sector,id,90+n*80));
      const gun=build(s,side,sector,"tower",480);
      const aa=build(s,side,sector,"sam",560);
      const position=sector*SCREEN+640;
      order(s,side,{type:"buy",id:"bunker",position});
      const buildTicks=Math.ceil(catalog.bunker.time/Sim.productionRate(s,side)/frame);
      step(s,(buildTicks-1)*frame);
      assert.equal(Sim.outpostCount(s,side,sector),2);
      assert.equal(owner.outposts[sector],undefined);
      assert.equal(routeClear(enemy,i),false);
      step(s,frame);
      const bunker=s.units.find(u=>u.side===side && u.slot===position);
      assert.equal(Sim.outpostCount(s,side,sector),3);
      assert.ok([gun,aa,bunker].every(u=>u.outpost===sector));
      assert.ok(others.every(u=>!u.outpost));
      assert.equal(owner.outposts[sector],position);
      assert.equal(activeLine(owner),1,"rear fortifications must not pull back an intact front");
      assert.equal(routeClear(enemy,i),true);
      assert.equal(routeClear(enemy,1-i),false);
      assert.equal(routeClear(owner,i),false);
      sell(s,bunker);
      assert.equal(owner.outposts[sector],undefined);
      assert.equal(Sim.sectorStatus(s,side,sector).kind,"occupied");
      assert.ok(!gun.outpost && !aa.outpost);
      aa.hp=0;
      step(s,frame);
      assert.equal(owner.outposts[sector],undefined);
      gun.hp=0;
      step(s,frame);
      assert.equal(owner.outposts[sector],undefined);
      assert.equal(Sim.sectorStatus(s,side,sector).kind,"empty","only noncombat buildings remain");
      assert.equal(routeClear(enemy,i),true);

      // Remove the preceding batteries and measure a real march into the gap.
      for (const u of s.units) if (u.side===side && u.line<=i+1) u.hp=0;
      step(s,frame);
      const lead=tank(s,enemy.side), start=gap.left+5;
      lead.x=local(enemy.side,start);
      order(s,enemy.side,{type:"move",ids:[lead.uid],position:gap.mark});
      step(s,1);
      assert.ok(Math.abs(local(enemy.side,lead.x)-start-catalog.tank.speed)<.001);
      assert.equal(routeClear(enemy,1-i),false);
    });
  }

  test("side "+side+" retreats to a surviving field line as each fixed battery falls",()=>{
    const s=match(), t=s.teams[side], unit=tank(s,side);
    const sector=Sim.sectorAt(WIDTH-GAPS[0].mark);
    const guns=fortify(s,side,sector,380);
    order(s,side,{type:"retreat"});
    assert.equal(unit.retreatLine,1);
    for (const u of s.units) if (u.side===side && u.line===1) u.hp=0;
    step(s,frame);
    assert.equal(t.line,2);
    assert.equal(activeLine(t),-sector);
    assert.equal(defensePoint(t),guns[2].slot);
    assert.equal(unit.retreatLine,-sector);
    assert.equal(Sim.sectorAt(local(side,unit.destination)),sector);
    assert.ok(local(side,unit.destination)<guns[2].slot);
    const rear=s.units.find(u=>u.side===side && u.line===2);
    hit(s,rear);
    hit(s,guns[0]);
    step(s,frame);
    assert.equal(rear.hp,rear.maxHp);
    assert.ok(guns[0].hp<guns[0].maxHp);
    for (const u of guns) sell(s,u);
    step(s,frame);
    assert.equal(activeLine(t),2);
    assert.equal(defensePoint(t),LINES[1]);
    assert.equal(unit.retreatLine,2);
    assert.ok(local(side,unit.destination)<LINES[1]);
    hit(s,rear);
    step(s,frame);
    assert.ok(rear.hp<rear.maxHp);
  });

  test("side "+side+" shields an otherwise exposed headquarters only while at least three field guns remain",()=>{
    const s=match(), t=s.teams[side];
    const guns=fortify(s,side,Sim.sectorAt(WIDTH-GAPS[1].mark));
    for (const u of s.units) if (u.side===side && u.line) u.hp=0;
    step(s,frame);
    assert.equal(t.line,4);
    assert.equal(defensePoint(t),guns[2].slot);
    hit(s,t);
    step(s,frame);
    assert.equal(t.hp,t.maxHp);
    guns[1].hp=0;
    step(s,frame);
    assert.equal(defensePoint(t),undefined);
    hit(s,t);
    step(s,frame);
    assert.ok(t.hp<t.maxHp);
  });

  test("side "+side+" can build on occupied neutral and enemy ground without unlocking its own route",()=>{
    for (const sector of [6,8,10,12]) {
      const s=match(), t=s.teams[side];
      // Clear the opposition up to the test site, leaving the next battery intact.
      s.units=s.units.filter(u=>u.side===side || u.line && Sim.sectorAt(local(side,u.x))>sector);
      occupy(s,side,sector,480);
      const guns=fortify(s,side,sector);
      assert.equal(activeLine(t),-sector);
      assert.equal(defensePoint(t),guns[2].slot);
      for (const team of s.teams) for (const i of [0,1]) assert.equal(routeClear(team,i),false);
    }
  });
}

test("paratroopers begin contesting a sector on touchdown, never during the drop",()=>{
  const s=match(), sector=7;
  occupy(s,0,sector,460);
  fortify(s,0,sector,80);
  const lead=tank(s,1);
  Object.assign(lead,{x:local(1,sector*SCREEN-35),holding:false,guard:true});
  s.teams[1].energy=100;
  order(s,1,{type:"skill",id:"drop"});
  const drop=s.teams[1].drop;
  step(s,drop.landAt-s.time-frame);
  checkMap(s,0,sector,"outpost",0);
  assert.ok(s.teams[1].drop.units.length>0);
  step(s,frame);
  assert.equal(s.teams[1].drop,null);
  checkMap(s,0,sector,"contested",null);
  assert.equal(activeLine(s.teams[0]),1);
});

test("losing the foremost outpost gun cannot grant unoccupied building sites",()=>{
  const s=match(), sector=6;
  occupy(s,0,sector,460);
  const towers=fortify(s,0,sector,300);
  const edge=s.teams[0].buildEdge;
  sell(s,towers[2]);
  step(s,frame);
  assert.equal(s.teams[0].buildEdge,edge);
  assert.ok(Sim.command(s,0,{type:"buy",id:"cannon",position:edge+100}));
});

test("opposite ends of one sector stay contested with two full batteries until a side loses every combatant",()=>{
  const s=match(), sector=Sim.sectorAt(WIDTH/2);
  for (const side of [0,1]) {
    occupy(s,side,sector,300);
    build(s,side,sector,"tower",100);
    build(s,side,sector,"sam",180);
  }
  assert.deepEqual(s.teams.map(activeLine),[1,1]);
  build(s,0,sector,"bunker",260);
  assert.deepEqual(s.teams.map(activeLine),[1,1]);
  build(s,1,sector,"bunker",260);
  assert.deepEqual(s.teams.map(activeLine),[1,1]);
  assert.ok(!s.units.some(u=>u.outpost));
  for (const side of [0,1]) {
    const view=JSON.parse(JSON.stringify(Sim.playerView(s,side)));
    assert.deepEqual(Sim.sectorStatus(view,side,sector),{kind:"contested",owner:null,line:0,towers:3});
    assert.deepEqual(Sim.sectorStatus(s,side,sector),Sim.sectorStatus(view,side,sector));
    assert.equal(view.teams[1-side].towerCounts,undefined);
    assert.equal(view.teams[1-side].outposts,undefined);
  }
  for (const u of s.units) if (!u.side && Sim.sectorAt(u.slot)===sector) u.hp=0;
  step(s,frame);
  assert.equal(Sim.sectorStatus(s,0,sector).kind,"contested","one tank is still on the battlefield");
  tank(s,0).hp=0;
  step(s,frame);
  assert.deepEqual(s.teams.map(activeLine),[1,-sector]);
  assert.deepEqual(Sim.sectorStatus(s,0,sector),{kind:"outpost",owner:1,line:0,towers:0});
  assert.equal(s.units.filter(u=>u.outpost===sector).length,3);
});

test("a hard commander completes an occupied field line with the missing weapon",()=>{
  const s=match(), side=1, t=s.teams[side], sector=7;
  s.difficulty=2;
  // Keep the existing home batteries and industrial targets satisfied.
  const site=(id,slot,stacks=1)=>{
    const d=catalog[id];
    s.units.push({id,side,slot,stacks,x:local(side,slot),y:0,uid:s.nextUid++,hp:d.hp,maxHp:d.hp,cooldown:0});
  };
  site("mine",300,8);
  site("mine",350,8);
  site("factory",400,8);
  site("radar",LINES[0]-360);
  site("tower",LINES[0]-480);
  site("battery",sector*SCREEN+240);
  site("sam",sector*SCREEN+360);
  s.tick=70*30;
  occupy(s,side,sector,620);
  const lead=tank(s,side);
  order(s,side,{type:"attack",ids:[lead.uid]});
  s.ai={buyAt:0,waveAt:900};
  step(s,frame);
  assert.equal(t.queue[0].id,"tower");
  assert.equal(Sim.sectorAt(t.queue[0].position),sector);
  step(s,catalog.tower.time);
  assert.equal(activeLine(t),-sector);
  assert.deepEqual(t.paved,{});
});

test("a real advance can establish successive fallback lines and reinforce one after losses",()=>{
  const s=match(), t=s.teams[0], lead=tank(s,0);
  const front=Sim.sectorAt(WIDTH/2), rear=front-1;
  const position=front*SCREEN+820;
  order(s,0,{type:"move",ids:[lead.uid],position});
  step(s,Math.ceil((position-lead.x)/catalog.tank.speed)+1);
  assert.equal(lead.x,position);
  const first=fortify(s,0,front,380);
  const second=fortify(s,0,rear,380);
  order(s,0,{type:"retreat"});
  assert.equal(lead.retreatLine,-front);
  hit(s,second[0]);
  step(s,frame);
  assert.ok(second[0].hp<second[0].maxHp,"the front only shields fixed batteries and HQ");
  const extra=build(s,0,front,"cannon",660);
  sell(s,first[0]);
  assert.equal(extra.outpost,front);
  assert.equal(defensePoint(t),extra.slot);
  assert.equal(lead.retreatLine,-front);
  sell(s,extra);
  assert.ok(!first[1].outpost && !first[2].outpost);
  assert.equal(activeLine(t),-rear);
  assert.equal(lead.retreatLine,-rear);
  assert.equal(Sim.sectorAt(lead.destination),rear);
  for (const u of second) sell(s,u);
  assert.equal(lead.retreatLine,1);
  assert.equal(defensePoint(t),LINES[0]);
});
