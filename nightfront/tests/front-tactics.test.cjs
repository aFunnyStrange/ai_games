const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
require("../app/src/main/assets/art.js");

const { Sim, Tactics, Art } = globalThis;
const { WIDTH, SCREEN, command, step, updateVision } = Sim;
const local = (side, x) => side ? WIDTH - x : x;
function skirmish() {
  const state = Sim.create({ ai:false, sandbox:true, seed:5 });
  state.units = [];
  return state;
}
function place(s, side, id, x, attrs = {}) {
  const d = Sim.catalog[id];
  const u = { uid:s.nextUid++, id, side, x, y:d.altitude, hp:d.hp, maxHp:d.hp, cooldown:1000,
    holding:false, guard:true, moving:false, ...attrs };
  if (!d.speed) u.slot = local(side,x);
  s.units.push(u);
  return u;
}
const skill = (s,side,id,position) => command(s,side,{type:"skill",id,position});

test("iron curtain locks individual allies, caps absorption and preserves overflow damage", () => {
  for (const side of [0,1]) {
    const s = skirmish(), team = s.teams[side];
    team.energy = 100;
    const at = x => local(side,x);
    const tank = place(s,side,"tank",at(6140));
    const heavy = place(s,side,"apocalypse",at(6000));
    const jet = place(s,side,"heli",at(5999));
    const wall = place(s,side,"wall",at(6050));
    const late = place(s,side,"rifle",at(5830));
    const foe = place(s,1-side,"tank",at(6200));
    updateVision(s);
    const {position} = Tactics.plan(s,side,"shield");
    assert.deepEqual(Tactics.aimTargets(s,side,"shield",position), [tank,heavy,jet,wall,late]);
    for (const pos of [NaN, "6100", undefined, 0, WIDTH]) assert.ok(skill(s,side,"shield",pos));
    assert.equal(team.energy,100);
    assert.equal(skill(s,side,"shield",6030),"");
    assert.equal(team.energy,35);
    assert.equal(Tactics.cooldown(s,side,"shield"),30);
    assert.deepEqual(team.shield.ids,[tank.uid,heavy.uid,jet.uid,wall.uid]);
    assert.equal(heavy.shieldHp,300);
    assert.equal(tank.shieldHp,152);
    assert.equal(jet.shieldHp,62);
    assert.equal(wall.shieldHp,248);
    assert.equal(foe.shieldHp,undefined);
    assert.equal(team.shieldHp,undefined);
    assert.ok(skill(s,side,"repair",6030));
    tank.x = at(6280);
    late.x = at(6060);
    s.shots.push({side:foe.side, id:"rifle", uid:tank.uid, x:tank.x,y:12, power:200,due:.02});
    step(s,1/30);
    assert.equal(tank.shieldHp,32);
    assert.equal(late.shieldHp,undefined);
    assert.equal(tank.hp,tank.maxHp);
    s.shots.push({side:foe.side, id:"rifle", uid:tank.uid, x:tank.x,y:12, power:200,due:.05});
    step(s,1/30);
    assert.equal(tank.hp,tank.maxHp-88);
    assert.equal(team.stats.absorbed,152);
    assert.equal(s.teams[foe.side].stats.damage,88);
    step(s,8);
    assert.equal(team.shield,null);
    assert.equal(heavy.shieldHp,undefined);
    assert.equal(heavy.shieldUntil,undefined);
  }
});

test("EMP only disables scouted armour and structures at cast time, halting movement, fire and income", () => {
  for (const side of [0,1]) {
    const s = skirmish(), team = s.teams[side], enemy = s.teams[1-side];
    const at = x => local(side,x);
    const own = place(s,side,"tank",at(6000));
    const tank = place(s,enemy.side,"tank",at(6200),{cooldown:0,guard:false,destination:at(6030)});
    const tower = place(s,enemy.side,"tower",at(6190),{cooldown:0});
    const factory = place(s,enemy.side,"factory",at(6180),{stacks:1,level:0});
    const hidden = place(s,enemy.side,"tank",at(6350));
    const inf = place(s,enemy.side,"rifle",at(6110));
    const heli = place(s,enemy.side,"heli",at(6160));
    team.energy = 100;
    updateVision(s);
    const before = JSON.stringify(s);
    assert.ok(skill(s,side,"emp",6500));
    assert.ok(skill(s,side,"emp",WIDTH));
    assert.equal(JSON.stringify(s),before);
    assert.ok(!Sim.visible(s,side,hidden));
    const pos = Tactics.plan(s,side,"emp").position;
    assert.deepEqual(Tactics.aimTargets(s,side,"emp",pos),[tank,tower,factory]);
    assert.equal(command(s,side,{type:"skill",id:"emp",position:6200,ids:[hidden.uid]}),"");
    assert.equal(team.energy,30);
    assert.equal(Tactics.cooldown(s,side,"emp"),34);
    assert.deepEqual(team.emp.ids, [tank.uid,tower.uid,factory.uid]);
    for (const v of [own,inf,heli,hidden,enemy]) assert.equal(v.empUntil,undefined);
    assert.ok(Sim.playerView(s,side).units.find(u=>u.uid===tank.uid).empUntil===4);
    const funds = enemy.gold;
    hidden.x = at(6150);
    step(s,3.9);
    assert.equal(enemy.gold,funds+36);
    assert.equal(Sim.productionRate(s,enemy.side),1);
    assert.equal(tank.x,at(6200));
    assert.equal(hidden.empUntil,undefined);
    assert.equal(own.hp,own.maxHp);
    assert.equal(s.events.some(e=>e.type==="shot"),false);
    step(s,.5);
    assert.equal(team.emp,null);
    assert.ok(Sim.productionRate(s,enemy.side)>1);
    assert.ok(enemy.income>12);
    assert.ok(local(side,tank.x)<6200);
    assert.ok(s.events.some(e=>e.type==="shot"&&e.uid===tower.uid));
    assert.ok(own.hp<own.maxHp);
  }
});

test("breaches immediately relocate the supply drop to each successive empty gap on either flank", () => {
  for (const side of [0,1]) {
    const s = Sim.create({ ai:false, seed:45 });
    step(s,13);
    assert.equal(s.supply.x,WIDTH/2);
    for (const [i,front] of Sim.LINES.entries()) {
      const gap=i===Sim.LINES.length-1 ? .4 : Math.floor(front/SCREEN)-.5;
      const line = s.units.filter(u=>u.side===side && u.line===i+1);
      assert.ok(line.length);
      for (const u of line) u.hp=0;
      s.lastCombat = s.time;
      step(s,1/30);
      assert.equal(s.teams[side].line,i+2);
      assert.equal(s.supply.start,s.time);
      assert.equal(s.supply.x,local(side,gap*SCREEN));
      assert.ok(s.supply.landAt>s.time);
      assert.deepEqual(s.supply,Sim.playerView(s,1-side).supply);
    }
  }
});

test("contact charges hit a cluster once, spare friendlies and aircraft, and give no enemy kill credit", () => {
  for (const id of ["sapper","ram"]) {
    const s = skirmish(), d = Sim.catalog[id];
    assert.equal(Art.widths[id],d.width);
    const charge = place(s,0,id,6100,{guard:false});
    const friend = place(s,0,"tank",6360);
    const first = place(s,1,"apocalypse",6350);
    const second = place(s,1,"apocalypse",6410);
    const far = place(s,1,"tank",6620);
    const plane = place(s,1,"heli",6350);
    step(s,.5);
    assert.ok(charge.x>6100);
    assert.equal(first.hp,first.maxHp);
    step(s,1.2);
    assert.equal(s.units.includes(charge),false);
    assert.equal(s.events.filter(e=>e.id===id&&e.type==="hit").length,1);
    assert.equal(s.events.find(e=>e.uid===charge.uid&&e.type==="death").charge,"contact");
    assert.equal(s.events.filter(e=>e.id===id&&e.type==="shot").length,0);
    assert.equal(d.reload,0);
    assert.equal(first.maxHp-first.hp,Math.round(d.damage*d.armor));
    assert.ok(second.hp<second.maxHp);
    for(const u of [friend,far,plane])assert.equal(u.hp,u.maxHp);
    assert.equal(s.teams[1].kills,0);
    assert.equal(s.teams[1].energy,1+s.teams[1].stats.hurtEnergy);
  }
});

test("opposing charges killed in a chain each explode once and have independent kill credit", () => {
  for(const side of [0,1]) {
    const s = skirmish();
    const at = x=>local(side,x);
    const a = place(s,side,"ram",at(6300),{disabledUntil:6});
    const b = place(s,1-side,"sapper",at(6370),{disabledUntil:6});
    const target = place(s,side,"tank",at(6440));
    const tank = place(s,1-side,"tank",at(6220));
    for(let i=0;i<2;i++)s.shots.push({side:1-side, id:"rifle", uid:a.uid, x:a.x, y:0, power:1000, due:1/30});
    step(s,.2);
    const deaths = s.events.filter(e=>e.charge);
    assert.deepEqual(deaths.map(e=>e.uid),[a.uid,b.uid]);
    assert.ok(deaths.every(e=>e.charge==="shot"));
    assert.deepEqual(deaths.map(e=>e.targets),[2,1]);
    assert.equal(deaths[0].actualDamage,b.maxHp+tank.maxHp-tank.hp);
    assert.equal(deaths[1].actualDamage,target.maxHp-target.hp);
    assert.ok(target.hp < target.maxHp && tank.hp < tank.maxHp);
    assert.deepEqual(s.teams.map(t=>t.kills),[1,1]);
    assert.deepEqual(s.events.filter(e=>e.type==="hit"&&e.radius).map(e=>e.x),[a.x,b.x]);
    for (const team of s.teams) {
      const events = Sim.playerView(s,team.side).events.filter(e=>e.charge);
      assert.equal(events.length,2);
      assert.ok(events.every(e=>!("actualDamage" in e) && !("targets" in e)));
    }
  }
});

test("burning a disabled charge triggers its only attack, even after lethal damage with no projectile", () => {
  for (const id of ["sapper","ram"]) {
    const s=skirmish();
    const u=place(s,0,id,6200,{hp:1,burnUntil:1,disabledUntil:2});
    const victim=place(s,1,"apocalypse",6250);
    const safe=place(s,1,"tank",6201+Sim.catalog[id].splash);
    step(s,.6);
    assert.equal(victim.maxHp-victim.hp,s.teams[0].stats.byUnit[id]);
    assert.ok(victim.hp < victim.maxHp);
    assert.equal(safe.hp,safe.maxHp);
    assert.equal(s.teams[1].kills,1);
    assert.deepEqual(s.events.filter(e=>e.uid===u.uid&&e.type==="death").map(e=>e.charge),["shot"]);
    assert.equal(s.events.filter(e=>e.id===id&&e.type==="hit").length,1);
    assert.ok(!s.events.some(e=>e.id===id && e.type==="shot"));
  }
});

test("deployed demolition squad charges independently and can be stopped by prepared guns", () => {
  const s = skirmish();
  assert.equal(command(s,0,{type:"buy",id:"sapper"}),"");
  assert.ok(command(s,0,{type:"buy",id:"sapper"}));
  step(s,Sim.catalog.sapper.time);
  const squad = s.units.filter(u=>u.id==="sapper");
  assert.equal(squad.length,3);
  assert.equal(Sim.armyCount(s,0),1);
  const target = place(s,1,"apocalypse",6100);
  for(const [index,u] of squad.entries()) {
    u.x=5900-index*45;
    delete u.station;
    delete u.post;
  }
  squad[2].hp=0;
  assert.equal(command(s,0,{type:"charge"}),"");
  step(s,1.8);
  assert.equal(s.events.filter(e=>e.type==="hit"&&e.id==="sapper").length,2);
  assert.equal(target.hp,target.maxHp-250);
  const t = skirmish();
  const turret=place(t,0,"tower",6150,{cooldown:0});
  const runner=place(t,1,"sapper",6450,{guard:false});
  step(t,2);
  assert.equal(t.units.includes(runner),false);
  assert.equal(turret.hp,turret.maxHp);
  assert.equal(t.teams[0].kills,1);
  assert.equal(t.teams[0].stats.damage,runner.maxHp);
});

test("the final line can stop a mass demolition rush without human orders or reinforcements", () => {
  for(const id of ["sapper","ram"]) {
    const s=Sim.create({ai:false,seed:5});
    s.units=s.units.filter(u=>u.side===1 && u.line===3);
    s.teams[1].line=3;
    // Measure the guns against a full-speed rush after both routes are clear.
    s.teams[0].scouting=Sim.GAPS.map(g=>g.ticks);
    s.teams[0].scoutReach=Sim.GAPS.map(g=>g.required);
    const guns=s.units.length;
    assert.ok(guns>=3);
    const start=WIDTH-Sim.LINES[2]-700;
    for(let i=0;i<72;i++)place(s,0,id,start-i*36,{guard:false,cooldown:0});
    step(s,24);
    assert.equal(s.teams[1].line,3);
    assert.equal(s.teams[1].hp,s.teams[1].maxHp);
    assert.ok(s.teams[1].kills>=60);
    assert.equal(s.units.filter(u=>u.side===0).length,0);
  }
});

test("fighters sweep grouped aircraft; bombers overfly a lone scout to hit the armour behind", () => {
  const s = skirmish();
  const fighter=place(s,0,"fighter",6100,{guard:false,cooldown:0});
  const first=place(s,1,"heli",6390);
  const second=place(s,1,"heli",6430);
  const infantry=place(s,1,"rifle",6400);
  step(s,.2);
  assert.ok(fighter.x>6100);
  assert.ok(first.hp<first.maxHp && second.hp<second.maxHp);
  assert.equal(infantry.hp,infantry.maxHp);
  for (const side of [0,1]) {
    const t=skirmish(), at=x=>local(side,x);
    const bomber=place(t,side,"bomber",at(6000),{guard:false,cooldown:0});
    place(t,1-side,"rifle",at(6250));
    const tanks=[6450,6500].map(x=>place(t,1-side,"apocalypse",at(x)));
    step(t,.2);
    assert.equal(bomber.dropped,undefined);
    step(t,1.3);
    const shots=t.events.filter(e=>e.type==="shot"&&e.id==="bomber");
    assert.equal(shots.length,6);
    assert.ok(tanks.every(u=>u.hp<u.maxHp));
    assert.ok(local(side,bomber.x)>6500);
  }
});
