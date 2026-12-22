"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const sim = globalThis.Sim;
const frame = 1 / 30;
const local = (side, x) => side ? sim.WIDTH - x : x;
const buy = (s, side, id) => assert.equal(sim.command(s, side, { type:"buy", id }), "", id);

function lastStand(side) {
  const s = sim.create({ai:false, seed:21});
  s.units = s.units.filter(u => u.side !== side);
  const team = s.teams[side];
  team.hp = 1;
  team.gold = 0;
  sim.step(s, frame);
  assert.equal(team.line, 4);
  return s;
}

for (const side of [0,1]) {
  test("HQ alone earns and spends its base income until destroyed on side " + side, () => {
    const s = lastStand(side);
    const team = s.teams[side];
    const seconds = Math.ceil(sim.catalog.rifle.cost / 12);
    sim.step(s, seconds);
    assert.deepEqual(sim.playerView(s,side).economy[side],
      {gold:seconds * 12, earned:seconds * 12, income:12, rate:1});
    buy(s, side, "rifle");
    assert.equal(team.gold, seconds * 12 - sim.catalog.rifle.cost);
    team.hp = 0;
    sim.step(s, frame);
    assert.equal(s.winner, 1 - side);
    const gold = team.gold;
    sim.step(s, 10);
    assert.equal(team.gold, gold);
    assert.equal(team.queue.length, 1);
    assert.equal(sim.command(s, side, {type:"buy", id:"tank"}), "战斗已结束");
  });

  test("every mobile unit deploys from the besieged HQ at normal speed on side " + side, () => {
    const initial = lastStand(side);
    // An enemy tank pins the build limit at its minimum. Keep both guns
    // silent until the new defenders arrive.
    const invader = initial.units.find(u => u.side !== side && u.id === "tank");
    Object.assign(invader, {x:local(side,310), guard:true, holding:false, cooldown:999});
    initial.teams[side].cooldown = 999;
    sim.step(initial, frame);
    assert.equal(initial.teams[side].buildEdge, sim.BUILD_MIN);
    for (const d of Object.values(sim.catalog).filter(d => d.speed)) {
      const s = structuredClone(initial);
      const team = s.teams[side];
      team.gold = d.cost;
      buy(s, side, d.id);
      sim.step(s, d.time - frame);
      assert.equal(team.queue.length, 1, d.id);
      sim.step(s, frame);
      assert.equal(team.queue.length, 0, d.id);
      const units = s.units.filter(u => u.side === side && u.id === d.id);
      assert.equal(units.length, d.squad || 1, d.id);
      for (const u of units) {
        const x = local(side, u.x);
        assert.ok(u.holding && x >= local(side,team.x) && x <= team.buildEdge, d.id + " at " + x);
        if (!d.flyby && !d.suicide) assert.ok(local(side, u.post) <= team.buildEdge, d.id);
      }
      if (d.id === "tank") {
        sim.step(s, 1);
        assert.ok(s.units.find(u => u.uid === invader.uid).hp < invader.hp, "automatic defense");
      }
      assert.equal(sim.command(s, side, {type:d.suicide ? "charge" : "attack"}), "", d.id);
      assert.ok(units.every(u => !u.holding), d.id);
    }
  });

  test("recalled aircraft land inside the remaining HQ perimeter on side " + side, () => {
    const s = lastStand(side);
    const team = s.teams[side];
    team.gold = sim.catalog.fighter.cost + sim.catalog.bomber.cost;
    team.buildEdge = sim.BUILD_MIN;
    buy(s, side, "fighter");
    buy(s, side, "bomber");
    sim.step(s, sim.catalog.fighter.time + sim.catalog.bomber.time);
    assert.equal(sim.command(s, side, {type:"attack"}), "");
    sim.step(s, 1);
    assert.equal(sim.command(s, side, {type:"retreat"}), "");
    sim.step(s, 8);
    const jets = s.units.filter(u => u.side === side);
    assert.equal(jets.length, 2);
    for (const u of jets) {
      assert.ok(u.holding && !u.returning && local(side,u.x) <= team.buildEdge, u.id);
    }
  });
}

test("losing the last mine and factory preserves paid orders and earned progress", () => {
  const s = sim.create({ai:false, seed:21});
  const team = s.teams[0];
  team.gold = 2000;
  buy(s, 0, "mine");
  buy(s, 0, "factory");
  sim.step(s, sim.catalog.mine.time + sim.catalog.factory.time);
  assert.ok(team.income > 12 && sim.productionRate(s,0) > 1);
  buy(s, 0, "tank");
  buy(s, 0, "fighter");
  sim.step(s, 1);
  const remaining = team.queue[0].left;
  assert.ok(remaining < sim.catalog.tank.time - 1);
  for (const u of s.units) if (!u.side) u.hp = 0;
  sim.step(s, frame);
  assert.equal(team.line, 4);
  assert.equal(team.income, 12);
  assert.equal(sim.productionRate(s,0), 1);
  assert.ok(Math.abs(team.queue[0].left - (remaining - frame)) < 1e-8);
  sim.step(s, remaining + sim.catalog.fighter.time);
  assert.deepEqual(s.units.filter(u => !u.side).map(u => u.id), ["tank","fighter"]);
  assert.equal(team.gold, 2000 + team.stats.earned - team.stats.spent);
});
