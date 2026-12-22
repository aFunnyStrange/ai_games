"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const {Sim, Tactics} = globalThis;
const {step, command, armyCount, MAX_ARMY} = Sim;
const options = skills => ({gold:false, cooldown:false, instant:false, skills});
const toggle = (s, on) => assert.equal(Sim.setModifiers(s, options(on)), true);
const cast = (s, id, position, side=0) => command(s, side, {type:"skill", id, position});
const practice = () => {
  const s = Sim.create({ai:true, seed:183});
  toggle(s, true);
  return s;
};

test("free skills bypass existing timers while preserving earned energy and the last valid cast", () => {
  const s = Sim.create({ai:true, seed:23}), team = s.teams[0];
  team.energy = 50;
  assert.equal(cast(s, "haste"), "");
  assert.equal(team.energy, 5);
  step(s, .5);
  assert.match(cast(s, "haste"), /冷却/);
  toggle(s, true);
  assert.equal(Tactics.cooldown(s, 0, "haste"), 0);
  assert.equal(cast(s, "haste"), "");
  assert.equal(cast(s, "haste"), "");
  assert.equal(Tactics.rate(s, 0), 1.35);
  assert.equal(cast(s, "shield", Sim.front(s, 0)), "");
  assert.equal(team.energy, 5);
  step(s, .5);
  assert.match(cast(s, "shield", 0), /前线/);
  assert.equal(team.energy, 6);
  toggle(s, false);
  assert.equal(Tactics.cooldown(s, 0, "haste"), Tactics.skills.haste.cooldown - .5);
  assert.equal(Tactics.cooldown(s, 0, "shield"), Tactics.skills.shield.cooldown - .5);
  assert.match(cast(s, "shield", Sim.front(s, 0)), /冷却/);
  assert.match(cast(s, "drop"), /能量/);
});

test("free skills never waive targeting, visibility or battle-end checks", () => {
  const s = practice(), team = s.teams[0];
  const before = structuredClone(s);
  for (const id of ["repair","emp","shield"]) {
    assert.match(cast(s, id), /拖动/);
    assert.match(cast(s, id, 0), /前线/);
  }
  assert.match(cast(s, "strike"), /地面目标/);
  assert.match(cast(s, "emp", Sim.front(s, 0)), /没有已发现/);
  assert.match(cast(s, "repair", Sim.strikeZone(s, 0).right), /没有己方/);
  assert.ok(cast(s, "__proto__"));
  assert.deepEqual(s, before);
  const enemy = s.units.find(u => u.side === 1 && u.id === "tank");
  enemy.x = Sim.front(s, 0) + 40;
  Sim.updateVision(s);
  for (const id of ["shield","emp","repair"]) {
    assert.equal(cast(s, id, enemy.x), "");
    assert.equal(cast(s, id, enemy.x), "");
    assert.equal(Tactics.cooldown(s, 0, id), 0);
    assert.equal(team.stats.skills[id], 2);
  }
  assert.equal(team.energy, 0);
  assert.equal(enemy.empUntil, Tactics.skills.emp.duration);
  s.winner = 1;
  assert.match(cast(s, "haste"), /结束/);
});

test("free casts are unavailable to bots, LAN peers, and the practice range", () => {
  const solo = practice();
  for (const s of [solo, Sim.create({ai:false}), Sim.create({ai:true, sandbox:true})]) {
    if (s !== solo) {
      assert.equal(Sim.setModifiers(s, options(true)), false);
      s.modifiers = options(true);
    }
    for (const side of s === solo ? [1] : [0, 1]) {
      const team = s.teams[side];
      assert.match(cast(s, "haste", undefined, side), /能量/);
      team.energy = 100;
      assert.equal(cast(s, "haste", undefined, side), "");
      assert.equal(team.energy, 100 - Tactics.skills.haste.cost);
      assert.equal(Tactics.cooldown(s, side, "haste"), Tactics.skills.haste.cooldown);
      assert.match(cast(s, "haste", undefined, side), /冷却/);
    }
  }
});

test("overlapping repairs refresh shared targets and keep independent old pulses after switching off", () => {
  const s = practice(), team = s.teams[0];
  const front = Sim.front(s, 0);
  const [tower, cannon] = s.units.filter(u => !u.side && u.line === 1);
  tower.hp = cannon.hp = 1;
  assert.equal(cast(s, "repair", front), "");
  step(s, .5);
  assert.equal(cast(s, "repair", front + 160), "");
  assert.equal(cast(s, "repair", front + 160), "");
  assert.deepEqual(team.repair.ids, [tower.uid]);
  assert.equal(team.earlierRepairs.length, 1);
  assert.ok(team.earlierRepairs[0].ids.includes(cannon.uid));
  assert.ok(!team.earlierRepairs[0].ids.includes(tower.uid));
  toggle(s, false);
  step(s, .5);
  assert.equal(cannon.hp, 121);
  assert.equal(tower.hp, 1);
  step(s, 4);
  assert.equal(cannon.hp, 601);
  assert.equal(tower.hp, 481);
  assert.equal(team.earlierRepairs, undefined);
  step(s, .5);
  assert.equal(tower.hp, 601);
  assert.equal(team.repair, null);
});

test("staggered drops retain each squad's landing time, wounds and slot through a snapshot", () => {
  const s = practice(), team = s.teams[0], initial = armyCount(s, 0);
  assert.equal(cast(s, "drop"), "");
  const first = team.drop.units[0], landAt = team.drop.landAt;
  first.hp = 7;
  step(s, .5);
  assert.equal(cast(s, "drop"), "");
  const second = team.drop.units.at(-1);
  assert.notEqual(first.squadId, second.squadId);
  assert.equal(armyCount(s, 0), initial + 2);
  assert.equal(team.drop.units.length, 2 * Tactics.SQUAD.length);
  toggle(s, false);
  const copy = JSON.parse(JSON.stringify(s));
  step(copy, landAt - copy.time);
  const dropped = id => copy.units.filter(u => u.squadId === id);
  assert.equal(dropped(first.squadId).length, Tactics.SQUAD.length);
  assert.equal(dropped(first.squadId)[0].hp, 7);
  assert.equal(dropped(second.squadId).length, 0);
  assert.equal(copy.teams[0].drop.landAt, landAt + .5);
  assert.ok(copy.teams[0].drop.units.every(u => u.squadId === second.squadId && u.y > 0));
  step(copy, .5);
  assert.equal(copy.teams[0].drop, null);
  assert.equal(dropped(second.squadId).length, Tactics.SQUAD.length);
  assert.equal(armyCount(copy, 0), initial + 2);
});

test("wiping the first squad in flight frees only its slot and cannot advance a later drop", () => {
  const s = practice(), team = s.teams[0], initial = armyCount(s, 0);
  assert.equal(cast(s, "drop"), "");
  const first = team.drop.units[0].squadId, landAt = team.drop.landAt;
  step(s, .5);
  assert.equal(cast(s, "drop"), "");
  const second = team.drop.units.at(-1).squadId;
  for (const u of team.drop.units) if (u.squadId === first) u.hp = 0;
  step(s, 1/30);
  assert.equal(armyCount(s, 0), initial + 1);
  assert.equal(team.drop.landAt, landAt + .5);
  assert.equal(team.drop.start,.5);
  step(s, landAt - s.time);
  assert.equal(team.drop.units.length, Tactics.SQUAD.length);
  assert.ok(team.drop.units.every(u => u.squadId === second && u.y > 0));
  step(s, .5);
  assert.equal(team.drop, null);
  assert.equal(s.units.filter(u => u.squadId === second).length, Tactics.SQUAD.length);
});

test("same-tick free drops fill but never exceed the army cap", () => {
  const s = practice(), team = s.teams[0];
  const slots = MAX_ARMY - armyCount(s, 0);
  for (let i = 0; i < slots; i++) assert.equal(cast(s, "drop"), "");
  assert.equal(armyCount(s, 0), MAX_ARMY);
  assert.match(cast(s, "drop"), /兵力/);
  assert.equal(team.drop.units.length, slots * Tactics.SQUAD.length);
  assert.equal(new Set(team.drop.units.map(u => u.squadId)).size, slots);
  step(s, team.drop.landAt);
  assert.equal(team.drop, null);
  assert.equal(armyCount(s, 0), MAX_ARMY);
  assert.match(cast(s, "drop"), /兵力/);
});

test("unlimited army allows extra drops without invalidating airborne squads when disabled", () => {
  const s=practice(), team=s.teams[0], before=armyCount(s,0);
  const squads=MAX_ARMY+5;
  Sim.setModifiers(s,{...options(true),army:true});
  for (let i=0;i<squads;i++) assert.equal(cast(s,"drop"),"");
  assert.equal(team.drop.units.length,squads*Tactics.SQUAD.length);
  assert.equal(armyCount(s,0),before+squads);
  Sim.setModifiers(s,options(true));
  assert.match(cast(s,"drop"),/兵力/);
  step(s,team.drop.landAt);
  assert.equal(team.drop,null);
  assert.equal(armyCount(s,0),before+squads);
  assert.match(cast(s,"drop"),/兵力/);
  const ids=[...new Set(s.units.filter(u=>u.side===0 && u.squadId).map(u=>u.squadId))];
  assert.equal(ids.length,squads);
  // Airborne IDs are discarded on landing. Order one surviving member per squad.
  const leaders=[...new Map(s.units.filter(u=>!u.side && u.squadId).map(u=>[u.squadId,u.uid])).values()];
  assert.equal(command(s,0,{type:"move",ids:leaders,position:4500}),"");
  assert.equal(s.units.filter(u=>!u.side && u.squadId && u.destination!=null).length,squads*Tactics.SQUAD.length);
});

test("a single retreat recalls all waves already airborne as each touches down", () => {
  const s = practice(), team = s.teams[0];
  assert.equal(cast(s, "drop"), "");
  const first = team.drop.units[0].squadId, landAt = team.drop.landAt;
  step(s, .5);
  assert.equal(cast(s, "drop"), "");
  const second = team.drop.units.at(-1).squadId;
  assert.equal(command(s, 0, {type:"retreat"}), "");
  const retreating = key => s.units.filter(u => u.squadId === key && u.retreating);
  step(s, landAt - s.time);
  assert.equal(retreating(first).length, Tactics.SQUAD.length);
  step(s, .5);
  assert.equal(retreating(second).length, Tactics.SQUAD.length);
  assert.equal(team.drop, null);
  assert.equal(team.retreatDropId, undefined);
});
