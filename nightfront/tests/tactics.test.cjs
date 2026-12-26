const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const { Sim, Tactics } = globalThis;
const { WIDTH, MAX_ARMY, command, step, updateVision, visible } = Sim;
const match = () => Sim.create({ ai: false, seed: 123, sandbox: true });
const skill = (s, side, id) => command(s, side, { type: "skill", id });
const local = (side, x) => side ? WIDTH - x : x;

// Stationary troops let the tests isolate capture timing from weapon and movement timing.
function guard(s, id, side, x) {
  const d = Sim.catalog[id];
  const unit = { uid: s.nextUid++, id, side, x, y: d.altitude, hp: d.hp, maxHp: d.hp,
    cooldown: 1000, holding: false, moving: false, guard: true };
  s.units.push(unit);
  return unit;
}

test("rejected skills cannot spend energy, mutate state, or bypass authority", () => {
  const s = match();
  const before = JSON.stringify(s);
  for (const id of [...Object.keys(Tactics.skills), "constructor", "__proto__", ["haste"], null]) {
    assert.ok(Tactics.reason(s, 0, id));
    assert.ok(command(s, 0, { type: "skill", id, energy: 100, cost: 0 }));
  }
  for (const side of [-1, 2, "1", true, null]) assert.ok(Tactics.reason(s, side, "drop"));
  assert.equal(JSON.stringify(s), before);
  s.teams[0].energy = 100;
  assert.ok(skill(s, 0, "repair"));
  assert.equal(s.teams[0].energy, 100);
  s.winner = 1;
  assert.ok(Tactics.command(s, 0, { type: "skill", id: "drop" }));
  assert.equal(s.teams[0].energy, 100);
});

test("airstrike skill and legacy command share targeting, energy and cooldown", () => {
  const s = match();
  s.teams[0].energy = 100;
  assert.ok(skill(s, 0, "strike"));
  s.units.find(u => u.side === 1).x = 640;
  updateVision(s);
  const copy = JSON.parse(JSON.stringify(s));
  assert.equal(skill(s, 0, "strike"), "");
  assert.equal(command(copy, 0, { type: "strike" }), "");
  assert.deepEqual(copy, s);
  assert.equal(Tactics.cooldown(s, 0, "strike"), 40);
  assert.equal(s.teams[0].energy, 0);
  assert.ok(skill(s, 0, "haste"));
});

test("a detached observer can designate a ground contact for a strike without revealing the gap", () => {
  for (const side of [0, 1]) {
    const s = match();
    const team = s.teams[side];
    team.energy = 100;
    const target = guard(s, "wall", 1 - side, local(side, 1100));
    const gap = guard(s, "wall", 1 - side, local(side, 930));
    const zone = Tactics.zone(s, side, "strike");
    assert.ok(target.x >= zone.left && target.x <= zone.right);
    updateVision(s);
    assert.ok(!visible(s, side, target));
    assert.ok(skill(s, side, "strike"));
    assert.equal(team.energy, 100);
    guard(s, "drone", side, local(side, 1490));
    updateVision(s);
    assert.deepEqual(Tactics.zone(s, side, "strike"), zone);
    assert.ok(visible(s, side, target));
    assert.ok(!visible(s, side, gap));
    assert.equal(skill(s, side, "strike"), "");
    assert.equal(team.energy, 0);
  }
});

test("a five-person drop reserves one slot for either team and lands at the previewed sites after a snapshot", () => {
  assert.deepEqual(Tactics.SQUAD, ["rocket", "rocket", "rifle", "smg", "smg"]);
  for (const side of [0, 1]) {
    const s = match();
    const team = s.teams[side];
    team.energy = 100;
    for (let i = 3; i < MAX_ARMY - 2; i++) guard(s, "rifle", side, local(side, 490));
    assert.equal(command(s, side, { type: "buy", id: "tank" }), "");
    assert.equal(Sim.armyCount(s, side), MAX_ARMY - 1);
    const full = JSON.parse(JSON.stringify(s));
    assert.equal(command(full, side, { type: "buy", id: "smg" }), "");
    assert.equal(Sim.armyCount(full, side), MAX_ARMY);
    assert.ok(skill(full, side, "drop"));
    assert.equal(full.teams[side].energy, 100);
    assert.equal(full.teams[side].drop, null);
    assert.equal(command(s, side, { type: "buy", id: "mine" }), "");
    const area = Tactics.zone(s, side, "drop");
    const existing = s.units.map(u => u.uid);
    assert.equal(skill(s, side, "drop"), "");
    assert.equal(team.energy, 100 - Tactics.skills.drop.cost);
    assert.equal(Tactics.cooldown(s, side, "drop"), Tactics.skills.drop.cooldown);
    assert.equal(Sim.armyCount(s, side), MAX_ARMY);
    assert.deepEqual(s.units.map(u => u.uid), existing, "parachutes must stay out of the ground roster");
    assert.match(Sim.reason(s, side, "rifle"), /兵力/);
    const initial = team.drop.units.map(u => ({ ...u }));
    assert.deepEqual(initial.map(u => u.id), Tactics.SQUAD);
    assert.equal(new Set(initial.map(u => u.x)).size, Tactics.SQUAD.length);
    assert.ok(initial.every(u => u.x > area.left && u.x < area.right));
    step(s, (team.drop.landAt - s.time) / 2);
    assert.ok(team.drop.units.every((u, i) => u.y > 0 && u.y < initial[i].y));
    const copy = JSON.parse(JSON.stringify(s));
    assert.equal(Sim.armyCount(copy, side), MAX_ARMY);
    step(copy, copy.teams[side].drop.landAt - copy.time);
    assert.equal(copy.teams[side].drop, null);
    const landed = copy.units.slice(-Tactics.SQUAD.length);
    assert.deepEqual(landed.map(u => u.id), Tactics.SQUAD);
    assert.ok(landed.every((u, i) => u.side === side && !u.holding && u.y === 0 && u.x === initial[i].x));
    step(copy, 2);
    assert.equal(Sim.armyCount(copy, side), MAX_ARMY);
    assert.equal(copy.units.filter(u => u.side === side && Sim.catalog[u.id].speed).length,
      MAX_ARMY + Tactics.SQUAD.length - 1);
    assert.ok(landed.some((u, i) => local(side, u.x) > local(side, initial[i].x)));
  }
});

test("purchased and airlifted squads each hold one slot until the last member dies", () => {
  for (const side of [0, 1]) {
    const s = match();
    const buy = id => command(s, side, { type: "buy", id });
    assert.equal(buy("pyro"), "");
    step(s, Sim.catalog.pyro.time);
    const squad = s.units.filter(u => u.side === side && u.id === "pyro");
    assert.equal(squad.length, Sim.catalog.pyro.squad);
    assert.ok(squad.every(u => u.squadId === squad[0].squadId && Number.isSafeInteger(u.squadId)));
    assert.equal(Sim.armyCount(s, side), 4);
    for (let i = 4; i < MAX_ARMY - 2; i++) guard(s, "rifle", side, local(side, 560));
    assert.equal(buy("smg"), "");
    assert.equal(Sim.armyCount(s, side), MAX_ARMY - 1);
    s.teams[side].energy = 100;
    assert.equal(skill(s, side, "drop"), "");
    assert.equal(Sim.armyCount(s, side), MAX_ARMY);
    assert.ok(buy("tank"));
    step(s, s.teams[side].drop.landAt - s.time);
    assert.equal(Sim.armyCount(s, side), MAX_ARMY);
    assert.equal(s.units.filter(u => u.side === side).length,
      MAX_ARMY + Sim.catalog.pyro.squad + Sim.catalog.smg.squad + Tactics.SQUAD.length - 3);
    const landed = s.units.slice(-Tactics.SQUAD.length);
    assert.deepEqual(landed.map(u => u.id), Tactics.SQUAD);
    assert.ok(landed.every(u => u.side === side && !u.holding && Number.isSafeInteger(u.squadId) &&
      u.squadId === landed[0].squadId));
    assert.deepEqual(Sim.groupIds(s, side, [landed.at(-1).uid]), landed.map(u => u.uid));
    for (const [group, replacement] of [[landed, "tank"], [squad, "rocket"]]) {
      for (const u of group.slice(0, -1)) u.hp = 0;
      step(s, 1 / 30);
      assert.equal(Sim.armyCount(s, side), MAX_ARMY);
      assert.match(buy(replacement), /兵力/);
      group.at(-1).hp = 0;
      step(s, 1 / 30);
      assert.equal(Sim.armyCount(s, side), MAX_ARMY - 1);
      assert.equal(buy(replacement), "");
      assert.equal(Sim.armyCount(s, side), MAX_ARMY);
    }
  }
});

const repairAt = (s, side, position) => command(s, side, { type: "skill", id: "repair", position });
const pulse = u => Math.round(u.maxHp * .08);

test("repair previews and orders mirror the finger and fit a complete 360-wide zone inside the front screen", () => {
  for (const side of [0, 1]) {
    for (const front of [260, 1200, WIDTH - 240]) {
      const s = match();
      s.units = [];
      guard(s, "rifle", side, local(side, front));
      const screen = Sim.strikeZone(s, side);
      const start = local(side, side ? screen.right : screen.left);
      const end = local(side, side ? screen.left : screen.right);
      s.teams[side].energy = 40;
      for (const position of [start, start + 50, start + 409.5, end - 60, end]) {
        const copy = JSON.parse(JSON.stringify(s));
        const center = local(side, position);
        const left = Math.max(screen.left, Math.min(center - 180, screen.right - 360));
        const zone = { left, right: left + 360 };
        guard(copy, "heli", side, center);
        assert.deepEqual(Tactics.zone(copy, side, "repair", position), zone);
        assert.equal(repairAt(copy, side, position), "");
        const { ids, ...bounds } = copy.teams[side].repair;
        const targets = copy.units.filter(u => u.x >= zone.left && u.x <= zone.right);
        assert.deepEqual(new Set(ids), new Set(targets.map(u => u.uid)));
        assert.deepEqual(bounds, { start: 0, end: 5, ...zone });
        assert.equal(copy.teams[side].energy, 0);
      }
      // Even if clamping would catch these two helicopters, a finger outside the screen is invalid.
      for (const x of [start, end]) guard(s, "heli", side, local(side, x)).hp = 1;
      const before = JSON.stringify(s);
      for (const position of [start - .1, end + .1, null, undefined, false, NaN, Infinity, -Infinity,
          String(start), [start], { x: start }]) assert.ok(repairAt(s, side, position));
      assert.ok(command(s, side, { type: "skill", id: "repair", left: screen.left, right: screen.right }));
      assert.equal(JSON.stringify(s), before);
    }
  }
});

test("repair requires energy and a living ally but can protect a healthy building before damage", () => {
  const s = match(), team = s.teams[0];
  s.units = [];
  team.hp -= 300;
  team.energy = 100;
  team.cooldown = 100;
  const baseHp = team.hp;
  const fighter = guard(s, "fighter", 0, 250);
  Object.assign(fighter, { hp: 1, returning: true, returnAt: 20 });
  const enemy = guard(s, "tank", 1, 220);
  guard(s, "rifle", 0, 250).hp = 0;
  guard(s, "heli", 0, 361).hp = 1;
  enemy.hp = 1;
  const before = JSON.stringify(s);
  assert.ok(repairAt(s, 0, 0));
  assert.equal(JSON.stringify(s), before);
  const wall = guard(s, "wall", 0, 275);
  team.energy = 39;
  assert.ok(repairAt(s, 0, 0));
  assert.equal(team.energy, 39);
  assert.equal(Tactics.cooldown(s, 0, "repair"), 0);
  team.energy = 40;
  assert.equal(Tactics.reason(s, 0, "repair", 0), "");
  assert.equal(repairAt(s, 0, 0), "");
  assert.deepEqual(team.repair.ids, [wall.uid]);
  step(s, 1);
  assert.equal(wall.hp, wall.maxHp);
  wall.hp = 1;
  step(s, 1);
  assert.equal(wall.hp, 1 + pulse(wall));
  assert.equal(team.hp, baseHp);
  assert.equal(fighter.hp, 1);
  assert.equal(enemy.hp, 1);
});

test("repair heals allies by rounded 8% at each of five full seconds after casting", () => {
  for (const side of [0, 1]) {
    const s = match(), team = s.teams[side];
    s.units = [];
    const make = (id, position) => guard(s, id, side, local(side, position));
    const inside = [make("wall", 820), make("mine", 865), make("rifle", 930),
      make("heli", 990), make("apocalypse", 1070), make("tank", 1180)];
    const outside = [make("tank", 819), make("heli", 1181)];
    for (const u of [...inside, ...outside]) u.hp = 5;
    const capped = make("coil", 1020);
    capped.hp -= 2;
    step(s, 11 / 30); // Expose any accidental alignment to the match's whole seconds.
    team.energy = 100;
    assert.equal(repairAt(s, side, 1000), "");
    assert.equal(team.energy, 60);
    assert.equal(Tactics.cooldown(s, side, "repair"), 18);
    assert.ok(repairAt(s, side, 1000));
    assert.equal(team.energy, 60);
    for (let n = 1; n <= 5; n++) {
      step(s, 29 / 30);
      assert.ok(team.repair);
      for (const u of inside) assert.equal(u.hp, 5 + (n - 1) * pulse(u), u.id);
      step(s, 1 / 30);
      for (const u of inside) assert.equal(u.hp, 5 + n * pulse(u), u.id);
      assert.equal(capped.hp, capped.maxHp);
      assert(outside.every(u => u.hp === 5));
    }
    assert.equal(team.repair, null);
    assert.equal(Tactics.cooldown(s, side, "repair"), 13);
    assert.equal(team.energy, 65);
    step(s, 1);
    for (const u of inside) assert.equal(u.hp, 5 + 5 * pulse(u));
  }
});

test("repair follows the original targets out of the area and excludes newcomers across snapshots", () => {
  const s = match();
  s.units = [];
  const leaving = guard(s, "scout", 1, local(1, 1170));
  const entering = guard(s, "tank", 1, local(1, 810));
  const healthy = guard(s, "rifle", 1, local(1, 1050));
  leaving.hp = entering.hp = 1;
  s.teams[1].energy = 100;
  // A guest cannot supply its own bounds or claim the tank outside the cast.
  assert.equal(command(s, 1, { type: "skill", id: "repair", position: 1000,
    left: 0, right: WIDTH, ids: [entering.uid] }), "");
  const area = { ...s.teams[1].repair };
  assert.deepEqual(new Set(area.ids), new Set([leaving.uid, healthy.uid]));
  step(s, 1);
  assert.equal(leaving.hp, 1 + pulse(leaving));
  assert.equal(entering.hp, 1);
  assert.equal(healthy.hp, healthy.maxHp);
  healthy.hp = 6;
  for (const [u, position] of [[leaving, 1800], [entering, 950]]) {
    assert.equal(command(s, 1, { type: "move", ids: [u.uid], position }), "");
  }
  step(s, 1);
  assert(leaving.x < area.left && entering.x >= area.left && entering.x <= area.right);
  assert.deepEqual(s.teams[1].repair, area);
  const late = guard(s, "rifle", 1, local(1, 900));
  late.hp = 1;
  const copy = JSON.parse(JSON.stringify(s));
  step(s, 3);
  step(copy, 3);
  assert.deepEqual(copy, s);
  assert.equal(leaving.hp, 1 + 5 * pulse(leaving));
  assert.equal(healthy.hp, 6 + 4 * pulse(healthy));
  assert.equal(entering.hp, 1);
  assert.equal(late.hp, 1);
});

test("an AI commander uses the same paid area and waits for its first repair pulse", () => {
  const s = Sim.create({ difficulty: 4, seed: 12, sandbox:true });
  s.ai.buyAt = s.ai.waveAt = s.supplyPlan.nextAt = 100;
  s.units = [];
  const team = s.teams[1];
  team.energy = 55;
  const tank = guard(s, "apocalypse", 1, local(1, 1175));
  tank.hp = 1;
  while (s.time < 20 && !team.repair) step(s, 1 / 30);
  assert(team.repair);
  assert.deepEqual(team.repair.ids, [tank.uid]);
  const { start, end, left, right } = team.repair;
  assert(left <= tank.x && tank.x <= right);
  assert.equal(right - left, 360);
  assert.equal(end - start, 5);
  assert.equal(team.energy, 55 + Math.floor(s.time) - 40);
  assert.equal(Tactics.cooldown(s, 1, "repair"), 18);
  assert.equal(team.stats.skills.repair, 1);
  assert.equal(tank.hp, 1);
  step(s, 1);
  assert.equal(tank.hp, 1 + pulse(tank));
});

test("haste changes troop reload rate, leaves HQ and enemy unchanged, expires before cooldown", () => {
  const s = match();
  s.teams[0].energy = 100;
  for (const u of [...s.units, ...s.teams]) u.cooldown = 2;
  assert.equal(skill(s, 0, "haste"), "");
  assert.equal(s.teams[0].energy, 55);
  assert.equal(Tactics.rate(s, 0), 1.35);
  step(s, 1);
  assert.ok(Math.abs(s.units[0].cooldown - .65) < 1e-8);
  for (const u of [s.teams[0], s.units.at(-1)]) assert.ok(Math.abs(u.cooldown - 1) < 1e-8);
  step(s, 7);
  assert.equal(Tactics.rate(s, 0), 1);
  assert.equal(Tactics.cooldown(s, 0, "haste"), 16);
  assert.ok(skill(s, 0, "haste"));
  step(s, 16);
  assert.equal(skill(s, 0, "haste"), "");
});

test("supply waits for combat to stop, falls at center, expires and reschedules deterministically", () => {
  const s = match();
  s.units = [];
  for (const side of [0, 1]) {
    const u = guard(s, "tank", side, local(side, WIDTH / 2 - 50));
    u.hp = u.maxHp = 5000;
    u.cooldown = 0;
  }
  step(s, 14);
  assert.equal(s.supply, null);
  assert.ok(s.lastCombat > 12);
  s.units = [];
  step(s, 2);
  assert.equal(s.supply, null);
  step(s, 2.1);
  assert.equal(s.supply.x, WIDTH / 2);
  assert.ok(s.supply.y > 0);
  const copy = JSON.parse(JSON.stringify(s));
  step(s, 3);
  assert.equal(s.supply.y, 0);
  step(s, 35);
  assert.equal(s.supply, null);
  step(copy, 38);
  assert.deepEqual(s.supplyPlan, copy.supplyPlan);
  assert.ok(s.supplyPlan.nextAt > s.time + 10);
});

test("only uncontested deployed ground can collect, air assists, the last winner cannot repeat", () => {
  const s = match();
  s.units = [];
  step(s, 14);
  guard(s, "drone", 0, WIDTH / 2);
  guard(s, "wall", 0, WIDTH / 2);
  const own = guard(s, "rifle", 0, WIDTH / 2);
  own.holding = true;
  step(s, 2);
  assert.equal(s.supply.progress, 0);
  own.holding = false;
  const foe = guard(s, "rifle", 1, WIDTH / 2);
  step(s, 2);
  assert.ok(s.supply.contested);
  assert.equal(s.supply.progress, 0);
  foe.x += Tactics.SUPPLY_RADIUS + 1;
  step(s, 31 / 30);
  assert.equal(s.supply.side, 0);
  assert.equal(s.supply.progress, 31 / 32);
  step(s, 1 / 30);
  assert.equal(s.supply, null);
  step(s, s.supplyPlan.nextAt + 6 - s.time);
  assert.equal(s.supply.blockedSide, 0);
  assert.equal(s.supply.progress, 0);
  foe.x = WIDTH / 2;
  step(s, 47 / 30);
  assert.equal(s.supply.side, 1);
  step(s, 1 / 30);
  assert.equal(s.supply, null);
  assert.equal(s.supplyPlan.lastSide, 1);
});

test("each crate gives exactly one reward, clamps energy and extends haste without doubling its rate", () => {
  for (const kind of Object.keys(Tactics.supplies)) {
    const s = match();
    const team = s.teams[0];
    step(s, 14);
    const tank = guard(s, "tank", 0, WIDTH / 2);
    tank.hp = 20;
    s.supply.kind = kind;
    step(s, 47 / 30);
    team.energy = 95;
    const gold = team.gold;
    step(s, 1 / 30);
    const e = s.events.find(e => e.type === "supply");
    assert.equal(e.kind, kind);
    assert.equal(e.amount, { gold: 150, energy: 5, haste: 8, repair: 12, assault:20, guard:20 }[kind]);
    assert.equal(team.gold, gold + (kind === "gold" ? 150 : 0));
    assert.equal(team.energy, kind === "energy" ? 100 : 95);
    assert.equal(team.hasteUntil, kind === "haste" ? s.time + 8 : 0);
    assert.equal(team.serviceUntil, kind === "repair" ? s.time + 12 : 0);
    if (kind === "haste") {
      assert.equal(skill(s, 0, "haste"), "");
      step(s, 10);
      assert.equal(Tactics.rate(s, 0), 1.35);
      step(s, 6);
      assert.equal(Tactics.rate(s, 0), 1);
    } else if (kind === "repair") {
      const rifle = guard(s, "rifle", 0, 600);
      const wall = guard(s, "wall", 0, 650);
      rifle.hp = wall.hp = 5;
      step(s, 14);
      assert.equal(tank.hp, 20 + 12 * 12);
      assert.equal(rifle.hp, 5);
      assert.equal(wall.hp, 5);
    }
  }
});

test("priority for the trailing side expires with the unclaimed box", () => {
  const s = match();
  s.units = [];
  guard(s, "tank", 0, WIDTH / 2);
  step(s, 16);
  assert.equal(s.supplyPlan.lastSide, 0);
  step(s, s.supplyPlan.nextAt + 5 - s.time);
  assert.equal(s.supply.blockedSide, 0);
  assert.equal(s.supply.progress, 0);
  step(s, s.supply.expiresAt + .1 - s.time);
  assert.equal(s.supply, null);
  assert.equal(s.supplyPlan.lastSide, null);
  step(s, s.supplyPlan.nextAt + 3 - s.time);
  assert.equal(s.supply.blockedSide, null);
  assert.equal(s.supply.side, 0);
});

test("even basic AI can send a ground reserve to a crate, then release it on the next wave", () => {
  for (const difficulty of [0, 1, 2]) {
    const s = Sim.create({ seed: 123, difficulty, sandbox:true });
    s.ai.buyAt = s.ai.waveAt = 100;
    for (const u of s.units.filter(u => u.side === 1)) u.x = WIDTH / 2 + 590;
    step(s, 6);
    assert.ok(s.units.every(u => u.holding));
    step(s, 5);
    const sent = s.units.filter(u => !u.holding);
    assert.equal(sent.length, 1);
    const [runner] = sent;
    assert.equal(runner.side, 1);
    assert.equal(runner.y, 0);
    assert.equal(runner.destination, WIDTH / 2);
    assert.equal(s.teams[1].energy, 11 + 7);
    step(s, 9);
    assert.equal(s.supplyPlan.lastSide, 1);
    assert.equal(runner.guard, true);
    // Force a due wave after the high-difficulty regroup delay.
    s.ai.waveAt = s.time - 8;
    step(s, 1 / 30);
    assert.ok(!runner.guard && runner.x < WIDTH / 2);
  }
});

test("AI does not airlift against a hidden enemy and uses the normal cost after contact", () => {
  const s = Sim.create({ seed: 123, difficulty: 2, sandbox:true });
  s.ai.buyAt = s.ai.waveAt = 100;
  s.supplyPlan.nextAt = 100;
  s.teams[1].energy = 60;
  step(s, 12);
  assert.equal(s.teams[1].drop, null);
  // Silent contact alone must suffice. No shot should reveal the enemy.
  for (const u of s.units) u.cooldown = 100;
  s.units[0].x = WIDTH - 640;
  updateVision(s);
  assert.ok(visible(s, 1, s.units[0]));
  step(s, 1);
  assert.deepEqual(s.teams[1].drop.units.map(u => u.id), Tactics.SQUAD);
  assert.equal(s.teams[1].energy, 60 + 13 - Tactics.skills.drop.cost);
});

// Start one tick before a shared decision instant. Keep purchases and waves
// out of the fixture, but exercise visibility, skill payment and real orders.
function decision(difficulty, energy) {
  const s = Sim.create({ difficulty, seed: 12, sandbox: true });
  s.units = [];
  s.tick = 359;
  s.time = s.tick / 30;
  s.teams[1].energy = energy - 1;
  s.ai.buyAt = s.ai.waveAt = s.supplyPlan.nextAt = 100;
  return s;
}

test("only a worthwhile strike in the current front window can reserve energy", () => {
  for (const difficulty of [0, 1]) {
    const s = decision(difficulty, 95);
    for (const x of [1150, 1170, 1190]) guard(s, "tank", 1, local(1,x));
    for (const x of [1230, 1270]) guard(s, "tank", 0, local(1,x));
    updateVision(s);
    assert.equal(Tactics.strikeWorth(s, 1), difficulty === 1);
    step(s, 1 / 30);
    assert.equal(s.teams[1].hasteUntil > s.time, difficulty === 0);
    assert.equal(s.teams[1].energy, difficulty ? 95 : 95 - Tactics.skills.haste.cost);
  }
  const s = decision(1, 95);
  for (const x of [1150, 1170, 1190]) guard(s, "rifle", 1, local(1,x));
  guard(s, "heli", 0, local(1,1250));
  guard(s, "drone", 1, local(1,3100));
  for (const x of [3320, 3370]) guard(s, "tank", 0, local(1,x));
  updateVision(s);
  assert.ok(s.units.every(u => visible(s,1,u)));
  assert.equal(Tactics.strikeWorth(s,1), false);
  step(s, 1 / 30);
  assert.ok(s.teams[1].hasteUntil > s.time);
});

test("haste requires distinct combat-ready squads able to hit their targets", () => {
  for (const mode of ["ground-only", "disabled", "one-squad", "engaged"]) {
    const s = decision(3, 50);
    const group = s.nextUid;
    for (let i = 0; i < 5; i++) {
      const u = guard(s, mode === "ground-only" ? "smg" : "rifle", 1, local(1,1200+i*10));
      if (mode === "disabled") u.disabledUntil = 14;
      if (mode === "one-squad") u.squadId = group;
    }
    guard(s, "heli", 0, local(1,1280));
    step(s, 1/30);
    assert.equal(s.teams[1].hasteUntil > s.time, mode === "engaged", mode);
  }
});

test("all commanders avoid visible crossfire on a drop but cannot see hidden air defences", () => {
  for (const difficulty of [0, 1, 2, 3, 4]) {
    for (const id of ["tower", "rocket", "fortress", "flakTower", "sam"]) {
      const s = decision(difficulty, 58);
      guard(s, "rifle", 1, local(1,1000));
      guard(s, "tank", 0, local(1,1120));
      const hidden = id === "sam";
      const gun = guard(s, id, 0, local(1,hidden ? 1390 : 1150));
      updateVision(s);
      assert.equal(visible(s,1,gun), !hidden);
      step(s, 1/30);
      assert.equal(!!s.teams[1].drop, hidden, difficulty + " vs " + id);
    }
  }
});

test("the iron curtain protects the actual incoming raid instead of distant high-health allies", () => {
  for (const difficulty of [1, 2, 3, 4]) {
    const s = decision(difficulty, 66);
    for (const x of [1100, 1110]) guard(s, "apocalypse", 1, local(1,x));
    guard(s, "tank", 1, local(1,1400));
    const targets = [1570, 1600].map(x => guard(s,"bunker",1,local(1,x)));
    const right = local(1,1470);
    s.teams[0].strike = { start:s.time, left:right - Sim.SCREEN, right };
    step(s, 1/30);
    const shield = s.teams[1].shield;
    assert.equal(!!shield, difficulty >= 2);
    if (shield) {
      assert.ok(targets.every(u => shield.ids.includes(u.uid)));
      assert.ok(!s.units.some(u => u.id === "apocalypse" && shield.ids.includes(u.uid)));
    }
  }
});

test("a veteran shields against a real incoming dive but ignores a parked jet", () => {
  for (const active of [false,true]) {
    const s = decision(3,66);
    const column = [1570,1600].map(x => guard(s,"tank",1,local(1,x)));
    const jet = guard(s,"kamikaze",0,local(1,1750));
    Object.assign(jet,{ramming:active,holding:!active,moving:active,guard:false});
    updateVision(s);
    assert.ok(visible(s,1,jet));
    step(s,1/30);
    const shield = s.teams[1].shield;
    assert.equal(!!shield,active);
    if (shield) assert.ok(column.every(u=>shield.ids.includes(u.uid)));
  }
});

test("EMP targets guns in reach of an ally, ignoring the unengaged rear column", () => {
  const s = decision(3, 80);
  guard(s,"tank",1,local(1,1400));
  guard(s,"drone",1,local(1,2020));
  const targets = [1530, 1580].map(x => guard(s,"battery",0,local(1,x)));
  for (const x of [1990,2010,2030]) guard(s,"tank",0,local(1,x));
  step(s, 1/30);
  assert.ok(s.units.every(u => visible(s,1,u)));
  assert.deepEqual(s.teams[1].emp.ids, targets.map(u => u.uid));
});

test("a displaced supply crate gets a mirrored runner order and a replacement after a loss", () => {
  const s = decision(3, 20), x = WIDTH / 2 + 2 * Sim.SCREEN;
  s.supply = { kind:"gold", start:11, landAt:13.5, expiresAt:48.5, x, y:205,
    blockedSide:null, side:null, contested:false, progress:0 };
  const first = guard(s,"smg",1,x+490), backup = guard(s,"rifle",1,x+620);
  for (const u of [first,backup]) { u.holding = true; u.guard = false; }
  first.squadId = first.uid;
  step(s, 1/30);
  assert.equal(s.ai.supplyOrder, s.supply.start);
  assert.equal(s.ai.runnerKey, Sim.unitKey(first));
  assert.equal(first.destination,x);
  assert.ok(backup.holding);
  first.hp = 0;
  step(s,.5);
  assert.equal(s.ai.runnerKey, Sim.unitKey(backup));
  assert.equal(backup.destination,x);
  step(s,10);
  assert.equal(s.supplyPlan.lastSide,1);
  assert.equal(s.ai.runnerKey,undefined);
});

for(const side of [0,1])test("cruise point, delay, falloff, target cap and mirrored warning "+side,()=>{
  const s=match(),team=s.teams[side],foe=1-side;
  s.units=[];
  const pos=700,x=local(side,pos);
  const friendly=guard(s,"maus",side,x);
  const air=guard(s,"heli",foe,x);
  const laser=guard(s,"aegis",foe,local(side,pos+160));laser.cooldown=0;
  const escape=guard(s,"volley",foe,x);
  const incoming=guard(s,"howitzer",foe,local(side,pos+140));
  const others=[10,25,45,60].map(d=>guard(s,"breaker",foe,local(side,pos+d)));
  team.energy=80;
  updateVision(s);
  const cast=position=>command(s,side,{type:"skill",id:"cruise",position});
  for(const bad of [undefined,NaN,-2,Sim.WIDTH])assert.ok(cast(bad));
  assert.equal(team.energy,80);
  assert.equal(cast(pos),"");
  assert.equal(team.energy,0);
  assert.equal(team.stats.skills.cruise,1);
  assert.equal(Tactics.cooldown(s,side,"cruise"),32);
  assert.equal(Sim.playerView(s,foe).cruises[0].x,x);
  step(s,53/30);
  assert.equal(escape.hp,escape.maxHp);
  escape.x=local(side,pos+110);incoming.x=x;
  step(s,1/30);
  assert(!s.cruises);
  assert(!laser.blocks);
  for(const u of [friendly,air,escape,others[3]])assert.equal(u.hp,u.maxHp);
  assert.equal(incoming.hp,incoming.maxHp-135);
  const lost=others.map(u=>u.maxHp-u.hp);
  assert(lost[0]>lost[1] && lost[1]>lost[2] && lost[2]>0);
  assert.equal(team.stats.byUnit.cruise,135+lost.reduce((a,b)=>a+b));
  team.energy=100;
  assert.ok(cast(pos));
  assert.equal(team.energy,100);
  assert(s.events.some(e=>e.id==="cruise" && e.radius===100));
});

test("cruise is ground-only, respects shield and cannot splash beyond the chosen front",()=>{
  const s=match();s.units=[];
  guard(s,"maus",0,700);
  const x=Sim.strikeZone(s,0).right;
  const edge=guard(s,"volley",1,x+1);
  const tower=guard(s,"tower",1,x);
  const tank=guard(s,"maus",1,x-5);
  tank.shieldHp=180;tank.shieldUntil=5;
  const truck=guard(s,"apc",1,x);truck.convoy=true;
  updateVision(s);
  assert.equal(Tactics.plan(s,0,"cruise").position,undefined);
  s.teams[0].energy=100;
  assert.equal(command(s,0,{type:"skill",id:"cruise",position:x}),"");
  step(s,1.8);
  assert.equal(tower.maxHp-tower.hp,68);
  assert(tank.shieldHp<180);
  for(const u of [tank,edge,truck])assert.equal(u.hp,u.maxHp);
});

test("automatic counter-battery uses spotted clusters and reacts to public warnings with a shield",()=>{
  for(const side of [0,1]){
    const s=match(),foe=1-side;
    s.units=[];
    s.teams[side].energy=s.teams[foe].energy=100;
    guard(s,"maus",side,local(side,700));
    const guns=[1010,1030].map(x=>guard(s,"volley",foe,local(side,x)));
    updateVision(s);
    assert.equal(Tactics.artilleryOrder(Sim.playerView(s,side),side),undefined);
    for(const u of guns){u.firedUntil=4;u.firedAt=local(side,700);}
    updateVision(s);
    const salvo=Tactics.artilleryOrder(Sim.playerView(s,side),side);
    assert.equal(salvo.id,"cruise");
    assert.equal(command(s,side,salvo),"");
    step(s,.5);
    const protection=Tactics.artilleryOrder(Sim.playerView(s,foe),foe);
    assert.equal(protection.id,"shield");
    assert.equal(command(s,foe,protection),"");
    step(s,1.3);
    for(const u of guns)assert(u.hp>u.maxHp-100);
  }
});
