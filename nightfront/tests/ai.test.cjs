const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim: sim, Tactics: tactics } = globalThis;
const names = ["简单", "中等", "困难", "精英", "噩梦"];
const match = (difficulty, ai = true) => sim.create({ difficulty, ai, seed: 84 });

test("five AI levels start with the same bases, budgets and troops as LAN players", () => {
  assert.deepEqual(sim.difficulties.map(d => d.name), names);
  assert(sim.difficulties.every(d => d.hint.trim()));
  const lan = match(1, false);
  for (const difficulty of names.keys()) {
    const s = match(difficulty);
    assert.equal(s.difficulty, difficulty);
    assert(s.ai);
    assert.deepEqual(s.teams, lan.teams);
    assert.deepEqual(s.units, lan.units);
    assert.deepEqual(s.supplyPlan, lan.supplyPlan);
  }
});

test("LAN disables purchases, attacks and tactical orders regardless of selected difficulty", () => {
  for (const difficulty of names.keys()) {
    const s = match(difficulty, false);
    const initial = s.units.map(u => [u.uid, u.x]);
    sim.step(s, 60);
    assert.equal(s.ai, null);
    assert.deepEqual(s.units.map(u => [u.uid, u.x]), initial);
    assert(s.units.every(u => u.holding));
    for (const team of s.teams) {
      assert.equal(team.gold, 500 + 60 * 12);
      assert.equal(team.energy, 60);
      assert.equal(team.queue.length, 0);
      assert.deepEqual(team.buyReady, {});
    }
  }
});

test("changing an unseen garrison into aircraft and changing hidden funds cannot affect AI orders", () => {
  for (const difficulty of names.keys()) {
    const ground = match(difficulty), air = match(difficulty);
    air.teams[0].gold += 1500;
    for (const u of air.units.filter(u => !u.side)) {
      const d = sim.catalog.heli;
      Object.assign(u, { id: d.id, hp: d.hp, maxHp: d.hp, y: d.altitude });
    }
    for (let i = 0; i < 12; i++) {
      for (const s of [ground, air]) {
        sim.step(s, 1);
        assert(s.units.every(u => u.side || !sim.visible(s, 1, u)), "Fixture revealed enemy troops");
      }
      assert.deepEqual(sim.playerView(air, 1), sim.playerView(ground, 1), names[difficulty]);
    }
    assert(Object.keys(ground.teams[1].buyReady).length > 0, "Expected purchase decisions under fog");
  }
});

test("higher levels can react to a scouted helicopter before it fires", () => {
  for (const difficulty of [2, 3, 4]) {
    const orders = spotted => {
      const s = match(difficulty);
      const scout = s.units.find(u => !u.side), d = sim.catalog.heli;
      Object.assign(scout, { id: d.id, hp: d.hp, maxHp: d.hp, y: d.altitude, cooldown: 99 });
      if (spotted) scout.x = sim.WIDTH - 650;
      sim.updateVision(s);
      assert.equal(sim.visible(s, 1, scout), spotted);
      sim.step(s, 6);
      return Object.keys(s.teams[1].buyReady);
    };
    const hidden = orders(false);
    assert(orders(true).some(id => !hidden.includes(id) && (sim.catalog[id].airOnly || sim.catalog[id].air > 1)),
      "Scouting aircraft did not trigger an air defense purchase");
  }
});

test("AI tanks receive the same damage and reload on the same clock as human tanks", () => {
  function exchange(s) {
    s.units = s.units.filter(u => u.id === "tank");
    for (const u of s.units) u.x = sim.WIDTH / 2 + (u.side ? 90 : -90);
    sim.step(s, 1);
    return s.units.filter(u => u.id === "tank").map(u => [u.hp, u.cooldown]);
  }
  const human = exchange(match(1, false));
  assert(human[0][0] < sim.catalog.tank.hp && human[0][1] > 0);
  assert.deepEqual(human[0], human[1]);
  for (const difficulty of names.keys()) assert.deepEqual(exchange(match(difficulty)), human);
});

// Track payments and cooldowns through the public queue, without consulting AI plans.
function audit(s) {
  const team = s.teams[1];
  const paid = new Set(), cooldowns = {}, skills = {};
  let gold = team.gold;
  return function advance() {
    const previous = s.seq, income = team.income;
    const head = team.queue[0], remaining = head?.left;
    const rate = sim.productionRate(s, 1);
    sim.step(s, 1 / 30);
    if (s.tick % 30 === 0) gold += income;
    for (const e of s.events) {
      if (e.seq <= previous || e.side !== 1) continue;
      if (e.type === "sell" || (e.type === "supply" && e.kind === "gold")) gold += e.amount;
    }
    const orders = team.queue.filter(q => !paid.has(q));
    for (const order of orders) {
      paid.add(order);
      const d = sim.catalog[order.id];
      assert((cooldowns[d.id] || 0) <= s.time, "AI bought a card before its cooldown ended");
      assert.equal(order.time, d.time);
      gold -= d.cost;
      cooldowns[d.id] = team.buyReady[d.id];
      assert(Math.abs(cooldowns[d.id] - s.time - d.cooldown) < 1e-8);
    }
    assert.equal(team.gold, gold, names[s.difficulty] + " gold at " + s.time);
    assert(gold >= 0);
    assert.deepEqual(team.buyReady, cooldowns);
    if (remaining > rate / 30 + 1e-8) {
      assert.equal(team.queue[0]?.id, head.id);
      assert(Math.abs(team.queue[0].left - remaining + rate / 30) < 1e-8);
    }
    for (const [id, d] of Object.entries(tactics.skills)) {
      const ready = id === "strike" ? team.strikeReadyAt : team.skillReadyAt[id];
      if (ready === (skills[id] || 0)) continue;
      assert((skills[id] || 0) <= s.time, "AI cast a skill on cooldown");
      assert(Math.abs(ready - s.time - d.cooldown) < 1e-8);
      skills[id] = ready;
    }
    let expectedIncome = 12, expectedRate = 1;
    for (const u of s.units) {
      if (u.side !== 1) continue;
      const d = sim.catalog[u.id];
      assert.equal(u.maxHp, d.hp);
      assert(u.hp <= d.hp);
      expectedIncome += d.income || 0;
      expectedRate += d.productionBonus || 0;
    }
    assert.equal(team.income, expectedIncome);
    assert.equal(sim.productionRate(s, 1), expectedRate);
    return orders;
  };
}

function observe(difficulty) {
  const s = match(difficulty), advance = audit(s);
  const seen = new Set(), advancing = new Set(), fresh = new Set(), deployments = [];
  let firstAttack, recruits = 0;
  while (s.winner == null && s.time < 75) {
    const orders = advance();
    if (firstAttack) recruits += orders.filter(q => sim.catalog[q.id].speed).length;
    // One runner taking a supply crate is not an assault. Count whole squads once.
    for (const u of s.units) {
      if (!u.side || !sim.catalog[u.id].speed) continue;
      const key = sim.unitKey(u);
      if (firstAttack && !seen.has(key) && u.holding) fresh.add(key);
      seen.add(key);
      if (u.holding || u.guard || u.destination != null || advancing.has(key)) continue;
      advancing.add(key);
      deployments.push([s.time, u.id]);
    }
    if (!firstAttack && advancing.size >= 2) firstAttack = s.time;
  }
  const replay = match(difficulty);
  sim.step(replay, s.time);
  assert.deepEqual(replay, s, "Same seed produced a different match at " + names[difficulty]);
  const reinforced = [...fresh].some(key => advancing.has(key));
  return { firstAttack, deployments, recruits, reinforced };
}

test("five seeded AI strategies respect the normal economy and reinforce their assaults", () => {
  const results = names.map((_, difficulty) => observe(difficulty));
  assert(results.every(r => r.firstAttack));
  const strategies = results.map(r => JSON.stringify(r.deployments));
  assert.equal(new Set(strategies).size, names.length);
  const waves = results.map(r => new Set(r.deployments.map(([time]) => time)).size);
  assert(waves[4] > waves[0], "Nightmare should send more waves than beginner");
  for (const r of results.slice(2)) {
    assert(r.recruits >= 2, "High difficulty stopped recruiting after the opening assault");
    assert(r.reinforced, "Newly recruited units never joined the assault");
  }
});

test("even a large cash surplus cannot skip the elite and nightmare investment schedules", () => {
  for (const level of [3, 4]) {
    const s = match(level);
    // Stress the surplus, idle queue and full-army branches with excess cash.
    s.teams[1].gold += 10000;
    const advance = audit(s);
    const ordered = { mine: 0, factory: 0 };
    while (s.time < 90 && s.winner === null) {
      for (const { id } of advance()) {
        if (id in ordered) ordered[id]++;
      }
      if (s.time <= 60) {
        assert.ok(ordered.mine <= 4);
        assert.ok(ordered.factory <= 2);
      }
      assert.ok(ordered.mine <= 5);
      assert.ok(ordered.factory <= (level === 3 ? 2 : 3));
    }
    assert.ok(ordered.mine >= 2 && ordered.factory >= 1);
  }
});

for (const level of [3, 4]) {
  test(names[level] + " keeps a reserve and recovers from a lost attack and damaged industry", () => {
    const s = match(level);
    const own = () => s.units.filter(u => u.side === 1);
    const advancing = u => sim.catalog[u.id].speed && !u.holding && !u.guard &&
      u.destination == null && !u.returning;
    const tank = { ...s.units.find(u => !u.side && u.id === "tank") };
    sim.step(s, 42);
    assert(own().some(u => u.id === "factory"));
    assert(own().some(u => !sim.catalog[u.id].speed && sim.catalog[u.id].damage));
    assert(own().some(advancing));
    assert(own().some(u => sim.catalog[u.id].speed && !advancing(u) && u.x > sim.WIDTH-1050));

    // Destroy the attacking column and the finished buildings in one tick.
    // Keep reserves, outstanding orders, remaining funds and normal income.
    for (const u of own()) if (!sim.catalog[u.id].speed || advancing(u)) u.hp = 0;
    const raider = { ...tank, uid: s.nextUid++, x: 2200, guard: true, holding: false, cooldown: 8 };
    s.units.push(raider);
    const existing = new Set(s.units);
    sim.step(s, 1);
    assert(s.teams[1].income <= 22);
    assert(own().every(u => !advancing(u)));
    let renewed = false;
    for (let i = 0; i < 70 && s.winner === null; i++) {
      sim.step(s, 1);
      if (raider.hp <= 0 && own().some(u => !existing.has(u) && advancing(u))) renewed = true;
    }
    assert(raider.hp <= 0 && s.teams[1].hp > 0, "Raid should be repelled");
    assert(own().some(u => u.id === "mine") && own().some(u => u.id === "factory"));
    assert(renewed, "New troops must resume attacking after the emergency");
  });
}
