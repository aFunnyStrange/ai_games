"use strict";

// Compare three charges sent down the same route, with or without an
// Apocalypse already trading fire with the current line of preset towers.
const assert = require("node:assert/strict");
const { parseArgs } = require("node:util");
const { load } = require("./charge-benchmark.cjs");

const groups = 3;
const frame = 1 / 30;
const sum = values => values.reduce((total, value) => total + value, 0);

function exercise(sim, { line, id, covered, side, lead, pitch }) {
  assert.ok([1, 2, 3].includes(line) && [0, 1].includes(side));
  assert.ok(sim.catalog[id]?.suicide && lead > 0 && pitch > 0);
  const s = sim.create({ ai:false, seed:7 }), enemy = 1 - side;
  // Leave the real tower rows and their normal opening cooldowns intact.
  // No mobile defenders, manual skills, supply bonuses or overtime.
  s.units = s.units.filter(u => u.line && (u.side === side || u.line >= line));
  s.teams[enemy].line = s.supplyPlan.lines[enemy] = line;
  s.supplyPlan.nextAt = 2000;
  s.teams[side].scouting = sim.GAPS.map(g => g.ticks);
  s.teams[side].scoutReach = sim.GAPS.map(g => g.required);
  const towers = s.units.filter(u => u.side === enemy && u.line === line);
  const mark = sim.LINES[line - 1];
  function add(kind, distance, squadId) {
    const d = sim.catalog[kind], x = mark + distance;
    const u = { side, id:kind, uid:s.nextUid++, x:side ? x : sim.WIDTH - x, y:0,
      hp:d.hp, maxHp:d.hp, holding:true, moving:false, cooldown:.25 };
    if (squadId !== undefined) u.squadId = squadId;
    s.units.push(u);
    return u;
  }

  // Use the same clock and charge positions in both arms. The opening
  // quarter-second cooldown completes on frame 8 of the 30 Hz simulation.
  const range = sim.catalog.apocalypse.range;
  const tank = covered ? add("apocalypse", range) : null;
  if (tank) {
    sim.updateVision(s);
    assert.equal(sim.command(s, side, { type:"attack" }), "");
  }
  sim.step(s, 8 * frame);
  if (tank) {
    assert.ok(tank.hp > 0 && s.events.some(e => e.type === "shot" && e.uid === tank.uid),
      "掩护坦克尚未开火");
    assert.ok(s.events.some(e => e.type === "shot" && towers.some(u => u.uid === e.uid)),
      "预设塔尚未向掩护坦克开火");
  }
  const charges = [], d = sim.catalog[id];
  for (let group = 0; group < groups; group++) {
    const squadId = d.squad ? s.nextUid : undefined;
    for (let i = 0; i < (d.squad || 1); i++) {
      charges.push(add(id, range + lead + charges.length * (d.width + 8) * pitch, squadId));
    }
  }
  sim.updateVision(s);
  assert.equal(sim.chargeCount(s, side), groups);
  assert.equal(sim.command(s, side, { type:"charge" }), "");
  while (s.time < 18 && charges.some(u => u.hp > 0) && s.teams[enemy].line === line) {
    sim.step(s, frame);
  }

  // Keep in-flight tank shells out of the result once the last charge
  // settles. Cross-check per-blast HP loss against both independent totals.
  const blasts = charges.map(u => u.detonated).filter(Boolean);
  assert.ok(blasts.length === charges.length || s.teams[enemy].line > line, "冲锋未在观察期内结束");
  assert.ok(blasts.every(b => b.charge === "contact" || b.charge === "shot"));
  const damage = sum(blasts.map(b => b.actualDamage));
  const stats = s.teams[side].stats, support = stats.byUnit.apocalypse || 0;
  assert.equal(damage, stats.byUnit[id] || 0);
  assert.equal(damage + support, sum(towers.map(u => u.maxHp - u.hp)));
  return { line, id, covered, side, lead, pitch, damage, support,
    capacity:sum(towers.map(u => u.maxHp)),
    early:sum(blasts.filter(b => b.charge === "shot").map(b => b.actualDamage)),
    n:charges.length, contact:blasts.filter(b => b.charge === "contact").length,
    hits:blasts.filter(b => b.actualDamage > 0).length, destroyed:towers.filter(u => !u.hp).length };
}

function* scenarios() {
  for (const line of [1, 2, 3]) for (const id of ["sapper", "ram"]) for (const covered of [false, true]) {
    yield { line, id, covered };
  }
}

function benchmark(sim) {
  const rows = [];
  for (const scenario of scenarios()) {
    for (const side of [0, 1]) for (const lead of [100, 150, 200, 250, 300, 350]) for (const pitch of [.75, 1]) {
      rows.push(exercise(sim, { ...scenario, side, lead, pitch }));
    }
  }
  return rows;
}

function main() {
  const { values:args } = parseArgs({ options:{
    assets:{ type:"string" }, json:{ type:"boolean" }, help:{ type:"boolean", short:"h" },
  } });
  if (args.help) {
    console.log("node tests/charge-cover.cjs [--assets 目录] [--json]");
    console.log("同一条已探明路线，三队自爆兵或自爆战车。天启在射程边缘与预设塔交火后冲锋。");
    console.log("每组 24 波，含两个方向、6 档跟车距离、两种队形。接触率和炸伤率按人数或车数统计。");
    console.log("伤害为每波三队自爆实伤，early 是其中被击毁后炸伤的部分，tank 单列天启的伤害。");
    return;
  }
  const rows = benchmark(load(args.assets));
  if (args.json) return console.log(JSON.stringify(rows));
  console.log("line unit covered contact% hits% dmg/3 squads early tank dmg% destroyed");
  for (const { line, id, covered } of scenarios()) {
    const g = rows.filter(r => r.line === line && r.id === id && r.covered === covered);
    const avg = key => sum(g.map(r => r[key])) / g.length;
    const values = [100 * avg("contact") / avg("n"), 100 * avg("hits") / avg("n"),
      avg("damage"), avg("early"), avg("support"), 100 * avg("damage") / avg("capacity"), avg("destroyed")];
    console.log(line, id, covered, ...values.map(n => n.toFixed(1)));
  }
}

module.exports = { exercise, benchmark };
if (require.main === module) main();
