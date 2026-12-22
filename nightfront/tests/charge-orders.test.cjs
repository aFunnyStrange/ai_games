"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
const local = (side, x) => side ? sim.WIDTH - x : x;
const deployed = u => local(u.side, u.x);
const owned = (s, side) => s.units.filter(u => u.side === side && sim.catalog[u.id].speed);
const charges = (s, side) => owned(s, side).filter(u => sim.catalog[u.id].suicide);
const order = (s, side, type, data = {}) => sim.command(s, side, {type, ...data});
const view = (s, side) => JSON.parse(JSON.stringify(sim.playerView(s, side)));

function battlefield(sandbox = true) {
  const s = sim.create({sandbox, ai:false, seed:73});
  s.supplyPlan.nextAt = 1000;
  for (const team of s.teams) team.gold = 5000;
  return s;
}

function recruit(s, side, id) {
  const before = new Set(s.units.map(u => u.uid));
  assert.equal(order(s,side,"buy",{id}), "");
  sim.step(s, sim.catalog[id].time);
  const group = owned(s,side).filter(u => u.id === id && !before.has(u.uid));
  assert.equal(group.length,sim.catalog[id].squad || 1);
  return group;
}

function count(s, side, expected) {
  assert.equal(sim.chargeCount(s,side),expected);
  assert.equal(sim.chargeCount(view(s,side),side),expected, "LAN view disagrees with host");
}

function rejected(s, side, type, data) {
  const before = structuredClone(s);
  assert.ok(order(s,side,type,data));
  assert.deepEqual(s,before,"rejecting an order changed the simulation");
}

function following(group, tank) {
  for (const u of group) {
    assert.equal(u.followUid, tank.uid, u.id + " lost its escort");
    assert.ok(u.holding || u.guard, u.id + " charged without orders");
    assert.ok(deployed(u) < deployed(tank), u.id + " passed its escort");
  }
}

for (const side of [0,1]) {
  test("side " + side + ": full attack escorts both reserves, charge releases and credits each group once", () => {
    const s = battlefield(false);
    const regular = owned(s,side);
    const tank = regular.find(u => u.id === "tank");
    const squad = recruit(s,side,"sapper");
    const [car] = recruit(s,side,"ram");
    const reserves = [...squad,car];
    const enemy = recruit(s,1-side,"sapper");
    sim.step(s,7);
    count(s,side,2);
    count(s,1-side,1);
    const positions = reserves.map(deployed);
    const team = s.teams[side], energy = team.energy;
    assert.equal(order(s,side,"attack"), "");
    assert.ok(regular.every(u => !u.holding));
    assert.equal(team.energy,energy + 7 * regular.length);
    sim.step(s,6);
    count(s,side,2);
    following(reserves,tank);
    assert.deepEqual(sim.chargeStatus(s,side),{count:2,following:2,canJoin:false});
    assert.ok(reserves.every((u,i) => deployed(u) > positions[i]));
    rejected(s,side,"attack");
    following(reserves,tank);
    const launch = reserves.map(deployed);
    const before = team.energy;
    assert.equal(order(s,side,"charge"), "");
    assert.equal(team.energy,before + 2*7);
    assert.ok(reserves.every(u => !u.followUid && !u.holding && !u.guard));
    count(s,side,0);
    rejected(s,side,"charge");
    sim.step(s,.5);
    assert.ok(reserves.every((u,i) => deployed(u) > launch[i]));
    assert.ok(enemy.every(u => u.holding));
    count(s,1-side,1);
  });

  test("side " + side + ": infantry and light armor cannot take reserves forward without an escort tank", () => {
    const s = battlefield();
    s.units = s.units.filter(u => u.side !== side || u.id !== "tank");
    const [scout] = recruit(s,side,"scout");
    const reserves = [...recruit(s,side,"sapper"),...recruit(s,side,"ram")];
    const start = reserves.map(deployed), x = deployed(scout);
    assert.equal(order(s,side,"attack"), "");
    sim.step(s,5);
    assert.ok(deployed(scout) > x);
    assert.ok(reserves.every(u => !u.followUid));
    assert.deepEqual(reserves.map(deployed),start);
    assert.deepEqual(sim.chargeStatus(s,side),{count:2,following:0,canJoin:false});
  });

  test("side " + side + ": a ram stops behind a tank in contact and only rushes the enemy on charge", () => {
    const s = battlefield();
    s.units = s.units.filter(u => u.id === "tank");
    const [tank] = owned(s,side), [enemy] = owned(s,1-side);
    const [car] = recruit(s,side,"ram");
    tank.x = local(side,680);
    enemy.x = local(side,1050);
    // Hold fire to isolate movement and identify the cause of the detonation.
    tank.cooldown = enemy.cooldown = 999;
    assert.equal(order(s,side,"attack"), "");
    sim.step(s,7);
    following([car],tank);
    assert.ok(!tank.moving && !car.moving && car.hp > 0);
    assert.equal(enemy.hp,enemy.maxHp);
    assert.equal(order(s,side,"charge"), "");
    for (let i=0; i<150 && car.hp>0; i++) sim.step(s,1/30);
    assert.equal(car.detonated?.charge,"contact");
    assert.ok(car.detonated.actualDamage > 0 && enemy.hp < enemy.maxHp);
  });

  test("side " + side + ": reserves switch to a surviving escort, then halt when the last escort falls", () => {
    const s = battlefield();
    s.units = [];
    const [rear] = recruit(s,side,"behemoth");
    const [front] = recruit(s,side,"apocalypse");
    const reserves = [...recruit(s,side,"sapper"),...recruit(s,side,"ram")];
    rear.x = local(side,750);
    front.x = local(side,950);
    assert.equal(order(s,side,"attack"), "");
    sim.step(s,1);
    following(reserves,front);
    front.hp = 0;
    sim.step(s,4);
    following(reserves,rear);
    rear.hp = 0;
    sim.step(s,.1);
    const stopped = reserves.map(deployed);
    sim.step(s,3);
    assert.ok(reserves.every(u => !u.followUid && !u.moving));
    assert.deepEqual(reserves.map(deployed),stopped);
    assert.equal(sim.chargeCount(s,side),2);
    assert.equal(order(s,side,"charge"), "");
    sim.step(s,1);
    assert.ok(reserves.every((u,i) => deployed(u) > stopped[i]));
  });

  test("side " + side + ": repeating full attack picks up fresh charges without overriding manual orders", () => {
    const s = battlefield();
    const tank = owned(s,side).find(u => u.id === "tank");
    const squad = recruit(s,side,"sapper");
    assert.equal(order(s,side,"attack"), "");
    const [car] = recruit(s,side,"ram");
    following(squad,tank);
    assert.deepEqual(sim.chargeStatus(s,side),{count:2,following:1,canJoin:true});
    const energy = s.teams[side].energy;
    assert.equal(order(s,side,"attack"), "");
    assert.equal(s.teams[side].energy,energy);
    sim.step(s,1);
    following([...squad,car],tank);
    assert.equal(order(s,side,"move",{ids:[squad[0].uid],position:1700}), "");
    assert.ok(squad.every(u => !u.followUid && u.destination !== undefined));
    const waypoints = squad.map(u => u.destination);
    assert.equal(sim.chargeCount(s,side),1);
    assert.equal(order(s,side,"attack",{ids:[car.uid]}), "");
    assert.ok(!car.followUid && !car.holding && !car.guard);
    assert.equal(sim.chargeCount(s,side),0);
    // A fresh ordinary group makes this a valid full attack.
    recruit(s,side,"rifle");
    assert.equal(order(s,side,"attack"), "");
    sim.step(s,.5);
    assert.deepEqual(squad.map(u => u.destination),waypoints);
    assert.ok([...squad,car].every(u => !u.followUid));
    assert.equal(sim.chargeCount(s,side),0);
  });

  test("side " + side + ": retreat clears escort orders without spending the first charge bonus", () => {
    const s = battlefield();
    const tank = owned(s,side).find(u => u.id === "tank");
    const reserves = [...recruit(s,side,"sapper"),...recruit(s,side,"ram")];
    assert.equal(order(s,side,"attack"), "");
    sim.step(s,6);
    following(reserves,tank);
    const start = reserves.map(deployed);
    assert.equal(order(s,side,"retreat"), "");
    assert.ok(reserves.every(u => !u.followUid && u.retreating));
    sim.step(s,1);
    assert.ok(reserves.every((u,i) => !u.followUid && deployed(u) < start[i]));
    assert.equal(sim.chargeCount(s,side),2);
    const energy = s.teams[side].energy;
    assert.equal(order(s,side,"charge"), "");
    assert.equal(s.teams[side].energy,energy + 14);
    assert.ok(reserves.every(u => !u.retreating && !u.followUid));
  });

  test("side " + side + ": empty, pending and already deployed formations cannot be launched twice", () => {
    const s = battlefield();
    rejected(s,side,"charge");
    s.units = s.units.filter(u => u.side !== side);
    assert.equal(order(s,side,"buy",{id:"sapper"}), "");
    count(s,side,0);
    rejected(s,side,"charge");
    sim.step(s,sim.catalog.sapper.time);
    count(s,side,1);
    rejected(s,side,"attack");
    // A squad with surviving members remains one order in both snapshots.
    const survivor = charges(s,side).at(-1);
    s.units = s.units.filter(u => u.side !== side || u === survivor);
    count(s,side,1);
    assert.equal(order(s,side,"charge"), "");
    count(s,side,0);
    rejected(s,side,"charge");
    const [next] = recruit(s,side,"ram");
    count(s,side,1);
    const energy = s.teams[side].energy;
    assert.equal(order(s,side,"charge"), "");
    assert.equal(s.teams[side].energy,energy+7);
    assert.ok(!next.holding);
    count(s,side,0);
  });

  test("side " + side + ": selecting one sapper releases its whole squad and leaves the other orders alone", () => {
    const s = battlefield();
    const ordinary = owned(s,side);
    const squad = recruit(s,side,"sapper");
    const [car] = recruit(s,side,"ram");
    const selection = [squad.at(-1).uid];
    assert.deepEqual(sim.groupIds(view(s,side),side,selection),squad.map(u => u.uid));
    const energy = s.teams[side].energy;
    assert.equal(order(s,side,"attack",{ids:selection}), "");
    assert.equal(s.teams[side].energy,energy+7);
    assert.ok(squad.every(u => !u.holding));
    assert.ok(car.holding);
    count(s,side,1);
    const start = squad.map(deployed);
    sim.step(s,.5);
    assert.ok(squad.every((u,i) => deployed(u) > start[i]));
    assert.equal(order(s,side,"charge"), "");
    count(s,side,0);
    assert.ok(ordinary.every(u => u.holding), "charge released non-explosive troops");
  });

  test("side " + side + ": a manual waypoint stays in force until the entire squad has arrived", () => {
    const s = battlefield();
    s.units = [];
    const squad = recruit(s,side,"sapper");
    // Start with a stretched column to make one member arrive before the rest.
    for (const [i,u] of squad.entries()) u.x = local(side,150*(i+1));
    const energy = s.teams[side].energy;
    assert.equal(order(s,side,"move",{ids:[squad[1].uid],position:900}), "");
    assert.equal(s.teams[side].energy,energy+7);
    count(s,side,0);
    rejected(s,side,"attack");
    for (let i=0; i<180 && !squad.some(u => u.guard); i++) sim.step(s,1/30);
    assert.ok(squad.some(u => u.guard) && squad.some(u => !u.guard));
    count(s,side,0);
    rejected(s,side,"charge");
    sim.step(s,4);
    assert.ok(squad.every(u => u.guard));
    count(s,side,1);
    rejected(s,side,"attack");
    const arrived = s.teams[side].energy;
    assert.equal(order(s,side,"charge"), "");
    assert.equal(s.teams[side].energy,arrived,"re-ordering a deployed guard awarded extra energy");
    count(s,side,0);
  });

  test("side " + side + ": charge accepts no target parameters, but an explicit selected attack can focus", () => {
    const s = battlefield();
    const [car] = recruit(s,side,"ram");
    const enemy = owned(s,1-side)[0];
    enemy.x = local(side,deployed(car)+160);
    sim.updateVision(s);
    assert.ok(sim.visible(s,side,enemy));
    for (const data of [{ids:[car.uid]}, {target:enemy.uid}, {position:600}]) {
      rejected(s,side,"charge",data);
    }
    assert.equal(order(s,side,"attack",{target:enemy.uid}), "");
    assert.ok(car.holding);
    count(s,side,1);
    assert.equal(order(s,side,"attack",{ids:[car.uid],target:enemy.uid}), "");
    count(s,side,0);
    assert.equal(car.focusUid,enemy.uid);
  });

  for (const id of ["sapper","ram"]) {
    test("side " + side + ": " + id + " stays behind a regular defender as the front moves", () => {
      const s = battlefield(false);
      const waiting = recruit(s,side,id);
      const [guard] = recruit(s,side,"tank");
      sim.step(s,12);
      assert.ok(waiting.every(u => deployed(u) < deployed(guard) && !u.moving));
      const start = waiting.map(deployed);
      const goal = s.teams[side].buildEdge + 550;
      assert.equal(order(s,side,"move",{ids:[guard.uid],position:goal}), "");
      sim.step(s,15);
      assert.ok(deployed(guard) >= goal-1);
      assert.ok(waiting.every((u,i) => deployed(u) < deployed(guard) && deployed(u) < start[i]+500));
      count(s,side,1);
    });

    test("side " + side + ": idle " + id + " does not chase a visible shooter or claim a supply", () => {
      const s = battlefield();
      const foe = owned(s,1-side).find(u => u.id === "rifle");
      s.units = [];
      for (const team of s.teams) team.cooldown = 1000;
      const waiting = recruit(s,side,id);
      sim.step(s,6);
      const start = waiting.map(deployed);
      const closest = Math.max(...start);
      Object.assign(foe,{x:local(side,closest + 140),holding:false,guard:true,cooldown:0});
      s.units.push(foe);
      sim.updateVision(s);
      assert.ok(sim.visible(s,side,foe));
      sim.step(s,1.2);
      assert.ok(waiting.some(u => u.hp < u.maxHp), "the shooter never hit the reserves");
      assert.deepEqual(waiting.map(deployed),start, "the reserve pursued its attacker");
      assert.ok(waiting.every(u => u.hp > 0));
      count(s,side,1);
      s.units = s.units.filter(u => u !== foe);
      s.supply = {kind:"gold", x:local(side,closest), y:0, start:s.time, landAt:s.time,
        expiresAt:s.time+20, blockedSide:null, side:null, progress:0, contested:false};
      sim.step(s,2);
      assert.equal(s.supply?.progress,0);
      assert.equal(s.teams[side].stats.supplies,0);
      // A normal mobile guard can take this very same box.
      s.units.push({...foe,uid:s.nextUid++,side,x:s.supply.x});
      sim.step(s,2);
      assert.equal(s.teams[side].stats.supplies,1);
      count(s,side,1);
    });
  }
}
