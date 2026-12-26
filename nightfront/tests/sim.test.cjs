const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { create, step, catalog, command, reason, buyCooldown, targetClass, spacing, strikeZone, strikeReason, WIDTH, BUILD_MIN,
  armyCount, unitKey, sight, updateVision, visible, productionRate, MAX_QUEUE, MAX_ARMY, OVERTIME, SCREEN } = globalThis.Sim;
// The isolated firing range has a single 890-wide strip without a garrison.
const BUILD_MAX = 890;

const buy = (s, id, side = 0) => command(s, side, { type: "buy", id });
const place = (s, id, position, side = 0) => command(s, side, { type: "buy", id, position });
const attack = (s, side = 0) => command(s, side, { type: "attack" });

// Single-weapon fixtures use one surviving soldier per infantry order. Keep
// repeated purchases distinct and leave the starting garrison untouched.
function keepOnePerOrder(s) {
  const seen = new Set();
  s.units = s.units.filter(u => {
    const key = unitKey(u);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

test("a helicopter destroys an isolated tank but loses to mobile AA on either flank",()=>{
  assert.equal(catalog.heli.priority,"armor");
  for(const x of [110,300])for(const side of [0,1])for(const id of ["tank","flak","lancer","fighter"]){
    const rows=["heli",id].map(id=>[{id,x,count:1}]);
    const s=Sim.training(side?rows.reverse():rows,30);
    step(s,30);
    assert.equal(s.winner,id==="tank"?side:1-side,id);
  }
});

test("all 71 cards have distinct ids, real counters and produce the advertised units", () => {
  const cards = Object.values(catalog);
  assert.equal(cards.length, 71);
  assert.deepEqual(cards.filter(c => c.group === "build").map(c => c.id), ["mine", "factory", "bunker", "wall", "radar", "landmine", "scrambler"]);
  assert.ok(!cards.some(c => !c.speed && c.heal));
  assert.equal(catalog.mortarCrew.group, "inf");
  assert.equal(catalog.mortarCrew.name, "迫击炮兵");
  for (const [group, expected] of Object.entries({inf:13,armor:4,vehicle:11,air:8,fleet:6,elite:3,build:7,turret:9,special:10})) {
    assert.equal(cards.filter(c => c.group === group).length, expected);
  }
  for (const card of cards) {
    const s = create({ sandbox: true, ai: false });
    s.teams[0].gold = 1000;
    assert.ok(card.name && card.desc && card.cost > 0 && card.hp > 0 && card.cooldown > 0);
    for (const name of card.counter.split("、")) assert.ok(cards.some(c => c.name === name));
    assert.equal(buy(s, card.id), "");
    assert.equal(s.teams[0].gold, 1000 - card.cost);
    assert.equal(buyCooldown(s, 0, card.id), card.cooldown);
    const before = s.units.length;
    step(s, card.time);
    assert.equal(s.units.length - before, card.squad || 1);
    const built = s.units.at(-1);
    assert.equal(built.id, card.id);
    assert.equal(built.hp, card.hp);
    assert.equal(sight(built), card.sight, card.id);
    assert.equal(built.y > 0, card.group === "air" || card.group === "fleet");
    assert.equal(built.holding, card.speed > 0);
    assert.equal(s.teams[0].queue.length, 0);
  }
});

test("invalid requests and insufficient funds leave authoritative state untouched", () => {
  const s = create({ sandbox: true, ai: false });
  assert.equal(buy(s, "airship"), "");
  const before = JSON.stringify(s);
  assert.ok(buy(s, "tank"));
  for (const bad of [null, {}, [], "base", "toString", "__proto__", ["rifle"], ""]) {
    assert.ok(buy(s, bad));
  }
  assert.ok(command(s, 0, null));
  assert.ok(command(s, 0, { type: "cheat", gold: 1000 }));
  for (const badSide of [-1, 2, "0", true, null]) assert.ok(attack(s, badSide));
  assert.equal(JSON.stringify(s), before);
});

test("order cooldowns are per card and per side, start on payment, and survive snapshots", () => {
  const s = create({ sandbox: true, ai: false });
  assert.ok(buy(s, "apocalypse"));
  assert.equal(buyCooldown(s, 0, "apocalypse"), 0);
  assert.equal(catalog.apocalypse.cooldown, 30);
  for (const team of s.teams) team.gold = 3000;
  assert.equal(buy(s, "factory"), "");
  assert.equal(buy(s, "apocalypse"), "");
  assert.equal(buyCooldown(s, 0, "apocalypse"), 30);
  assert.equal(buyCooldown(s, 1, "apocalypse"), 0);
  assert.equal(buy(s, "apocalypse", 1), "");
  assert.equal(buy(s, "tank"), "");
  const paid = JSON.stringify(s);
  assert.ok(reason(s, 0, "apocalypse"));
  assert.ok(buy(s, "apocalypse"));
  assert.equal(JSON.stringify(s), paid);
  step(s, 12);
  assert.ok(s.units.some(u => !u.side && u.id === "apocalypse"));
  assert.equal(buyCooldown(s, 0, "apocalypse"), 18);
  const copy = JSON.parse(JSON.stringify(s));
  step(copy, 17.9);
  assert.ok(buy(copy, "apocalypse"));
  step(copy, .1);
  assert.equal(buyCooldown(copy, 0, "apocalypse"), 0);
  assert.equal(buy(copy, "apocalypse"), "");
  assert.equal(buy(copy, "rifle"), "");
  assert.ok(buy(copy, "rifle"));
  assert.equal(buy(copy, "smg"), "");
  step(copy, catalog.rifle.cooldown);
  assert.equal(buy(copy, "rifle"), "");
});

test("selling does not erase construction cooldown and invalid placement does not start it", () => {
  const s = create({ sandbox: true, ai: false });
  assert.ok(place(s, "prism", 0));
  assert.equal(buyCooldown(s, 0, "prism"), 0);
  assert.equal(place(s, "prism", BUILD_MAX), "");
  step(s, catalog.prism.time);
  assert.equal(command(s, 0, { type: "sell", uid: s.units.at(-1).uid }), "");
  assert.ok(place(s, "prism", BUILD_MAX));
  step(s, catalog.prism.cooldown - catalog.prism.time);
  assert.equal(place(s, "prism", BUILD_MAX), "");
});

test("a fifth defense can be built once queue space opens, without affecting the army cap", () => {
  const s = create({ sandbox: true, ai: false });
  s.teams[0].gold = 10000;
  for (const id of ["mine", "factory", "tower", "sam", "wall", "laser"]) assert.equal(buy(s, id), "");
  assert.equal(s.teams[0].queue.length, MAX_QUEUE);
  const full = JSON.stringify(s);
  assert.match(place(s, "cannon", 465), /队列/);
  assert.ok(buy(s, "rifle"));
  assert.equal(JSON.stringify(s), full);
  step(s, 20);
  const sites = s.units.filter(u => u.slot !== undefined);
  assert.equal(new Set(sites.map(u => u.x)).size, 6);
  assert.equal(sites.find(u => u.id === "wall").x, Math.max(...sites.map(u => u.x)));
  assert.equal(place(s, "cannon", 465), "");
  step(s, catalog.cannon.time);
  assert.equal(s.units.filter(u => u.slot !== undefined && !catalog[u.id].income).length, 5);
  for (let i = 3; i < MAX_ARMY; i++) {
    assert.equal(buy(s, "rifle"), "");
    assert.equal(armyCount(s, 0), i + 1);
    step(s, 2);
    assert.equal(armyCount(s, 0), i + 1);
  }
  assert.ok(buy(s, "rifle"));
});

test("identical towers can fill the whole build strip until no legal footprint remains", () => {
  const s = create({ sandbox: true, ai: false });
  const side = 1;
  s.teams[side].gold = 5000;
  const gap = spacing("tower", "tower");
  const slots = Math.floor((BUILD_MAX - BUILD_MIN) / gap) + 1;
  assert.ok(slots > MAX_QUEUE);
  for (let i = 0; i < slots; i++) {
    const x = BUILD_MIN + i * gap;
    assert.equal(place(s, "tower", x, side), "");
    step(s, catalog.tower.cooldown);
  }
  const towers = s.units.filter(u => u.id === "tower");
  assert.equal(towers.length, slots);
  const full = JSON.stringify(s);
  assert.ok(buy(s, "tower", side));
  assert.ok(place(s, "tower", BUILD_MAX, side));
  assert.equal(JSON.stringify(s), full);
  const middle = towers[Math.floor(slots / 2)];
  assert.equal(command(s, side, { type: "sell", uid: middle.uid }), "");
  assert.equal(buy(s, "tower", side), "");
  assert.equal(s.teams[side].queue[0].position, middle.slot);
  step(s, catalog.tower.time);
  assert.equal(s.units.at(-1).x, middle.x);
});

test("local building limits include both edges and reject malformed positions without charging", () => {
  const s = create({ sandbox: true, ai: false });
  assert.deepEqual([WIDTH, BUILD_MIN, BUILD_MAX], [15*SCREEN, 230, 890]);
  assert.deepEqual(s.teams.map(t => t.x), [95, WIDTH - 95]);
  for (const side of [0, 1]) {
    const before = JSON.stringify(s);
    for (const pos of [229.9, 890.01, -100, NaN, Infinity, "400", null, {}, [450]]) {
      const hint = reason(s, side, "mine", pos);
      assert.ok(hint);
      assert.equal(place(s, "mine", pos, side), hint);
    }
    assert.equal(JSON.stringify(s), before);
    assert.equal(place(s, "mine", BUILD_MIN, side), "");
    assert.equal(place(s, "factory", BUILD_MAX, side), "");
    assert.deepEqual(s.teams[side].queue.map(q => q.position), [BUILD_MIN, BUILD_MAX]);
  }
  step(s, 8);
  assert.deepEqual(s.units.filter(u => u.id === "mine").map(u => u.x), [230, WIDTH-230]);
  assert.deepEqual(s.units.filter(u => u.id === "factory").map(u => u.x), [890, WIDTH-890]);
  assert.ok(s.teams.every(t => t.income === 26));
});

test("completed structures and queued orders reserve identical width-based spacing", () => {
  const s = create({ sandbox: true, ai: false });
  const x = 635.75;
  const gap = spacing("tower", "rail");
  assert.equal(gap, spacing("rail", "tower"));
  assert.equal(gap, Math.ceil((catalog.rail.width + catalog.tower.width) * .325));
  for (const side of [0, 1]) {
    assert.equal(place(s, "tower", x, side), "");
    const before = JSON.stringify(s);
    for (const dx of [0, gap - .05, .05 - gap]) assert.ok(place(s, "rail", x + dx, side));
    assert.equal(JSON.stringify(s), before);
  }
  step(s, catalog.tower.time);
  for (const side of [0, 1]) {
    assert.ok(place(s, "rail", x - gap + .01, side));
    assert.equal(place(s, "rail", x - gap, side), "");
    assert.equal(s.teams[side].queue[0].position, x - gap);
  }
  step(s, catalog.rail.time);
  for (const side of [0, 1]) {
    const sites = s.units.filter(u => u.side === side && u.slot !== undefined);
    assert.deepEqual(sites.map(u => side ? WIDTH - u.x : u.x), [x, x - gap]);
    assert.ok(Math.abs(sites[0].x - sites[1].x) < (catalog.rail.width + catalog.tower.width) / 2);
  }
});

test("placement survives a snapshot, later construction, a sale and replacement", () => {
  const s = create({ sandbox: true, ai: false });
  s.teams[1].gold = 5000;
  const plan = [["wall", 352], ["mine", 791], ["radar", 638.5], ["factory", 890],
    ["frost", 521], ["flame", 230]];
  for (const [id, position] of plan) assert.equal(place(s, id, position, 1), "");
  step(s, 1);
  const copy = JSON.parse(JSON.stringify(s));
  step(copy, 30);
  const sites = copy.units.filter(u => u.side === 1 && !catalog[u.id].speed);
  assert.deepEqual(sites.map(u => [u.id, WIDTH - u.x]), plan);
  const old = sites.find(u => u.id === "frost");
  assert.equal(command(copy, 1, { type: "sell", uid: old.uid }), "");
  assert.equal(place(copy, "mortar", 521, 1), "");
  step(copy, 6);
  assert.equal(copy.units.at(-1).x, WIDTH - 521);
  for (const [id, position] of plan) {
    if (id !== "frost") assert.equal(sites.find(u => u.id === id).x, WIDTH - position);
  }
});

test("reserves walk clear of nearby construction but stay put for a distant site", () => {
  const s = create({ sandbox: true, ai: false });
  for (const side of [0, 1]) assert.equal(place(s, "wall", BUILD_MAX, side), "");
  const army = s.units.slice();
  const starts = army.map(u => u.x);
  step(s, 2);
  assert.deepEqual(army.map(u => u.x), starts);
  const local = army[0].x;
  for (const side of [0, 1]) assert.equal(place(s, "mine", local, side), "");
  assert.deepEqual(army.map(u => u.x), starts);
  step(s, .5);
  assert.ok(army[0].moving && army[0].holding);
  assert.ok(Math.abs(army[0].x - local) < 60);
  step(s, 3.5);
  for (const u of army) {
    assert.ok(u.holding && !u.moving);
    const x = u.side ? WIDTH - u.x : u.x;
    assert.ok(x <= BUILD_MAX && x > 190);
    for (const v of s.units) {
      if (v === u || v.side !== u.side) continue;
      assert.ok(Math.abs(v.x - u.x) >= (catalog[u.id].width + catalog[v.id].width) / 2);
    }
  }
});

test("mine income and factory speed track the presence of the buildings", () => {
  const s = create({ sandbox: true, ai: false });
  const team = s.teams[0];
  assert.equal(buy(s, "mine"), "");
  assert.equal(buy(s, "factory"), "");
  assert.equal(buy(s, "rifle"), "");
  step(s, 4);
  assert.equal(team.income, 22);
  const saved = team.gold;
  step(s, 4);
  assert.equal(team.gold - saved, 4 * 22);
  assert.ok(s.events.some(e => e.type === "income" && e.id === "mine" && e.amount === 10));
  assert.equal(team.income, 26);
  step(s, 1.1);
  assert.equal(team.queue.length, 0);
  for (const u of s.units) if (u.id === "mine" || u.id === "factory") u.hp = 0;
  step(s, 1 / 30);
  assert.equal(team.income, 12);
  assert.equal(buy(s, "mine"), "");
});

test("repeated economic orders reserve sites but add income only on completion, one building at a time", () => {
  const s = create({ sandbox: true, ai: false });
  const team = s.teams[1];
  team.gold = 5000;
  // Keep both initial buildings in the queue beyond their purchase cooldowns.
  assert.equal(buy(s, "apocalypse", 1), "");
  for (const [id, x] of [["mine", 230], ["factory", 320]]) {
    assert.equal(place(s, id, x, 1), "");
    assert.match(place(s, id, x + 180, 1), /冷却/);
  }
  step(s, 5);
  assert.equal(team.income, 12);
  for (const [id, x] of [["mine", 230], ["factory", 320]]) {
    assert.ok(place(s, id, x, 1));
    assert.equal(place(s, id, x + 180, 1), "");
  }
  assert.deepEqual(team.queue.slice(1).map(q => q.position), [230, 320, 410, 500]);
  step(s, 3);
  for (const [seconds, income] of [[4, 22], [4, 26], [2.6, 36], [2.6, 40]]) {
    const before = team.income;
    step(s, seconds - 1 / 30);
    assert.equal(team.income, before);
    step(s, 1 / 30);
    assert.equal(team.income, income);
  }
  const saved = team.gold;
  step(s, 3);
  assert.equal(team.gold - saved, 3 * 40);
  const deposits = s.events.filter(e => e.type === "income" && e.time === Math.floor(s.time));
  assert.deepEqual(deposits.map(e => e.amount).sort((a,b) => a-b), [4, 4, 10, 10]);
  assert.equal(s.teams[0].income, 12);

  for (const [slot, income] of [[230, 30], [320, 26], [410, 16], [500, 12]]) {
    const site = s.units.find(u => u.slot === slot);
    site.hp = 0;
    step(s, 1 / 30);
    assert.equal(team.income, income);
    assert.ok(command(s, 1, { type: "sell", uid: site.uid }));
  }
  const afterLoss = team.gold;
  step(s, 1);
  assert.equal(team.gold - afterLoss, 12);
});

test("a second factory still requires its full price after cooldown", () => {
  const s = create({ sandbox: true, ai: false });
  assert.equal(place(s, "factory", 230), "");
  assert.equal(place(s, "tower", 650), "");
  assert.equal(buy(s, "smg"), "");
  step(s, catalog.factory.cooldown);
  const team = s.teams[0];
  assert.equal(buyCooldown(s, 0, "factory"), 0);
  assert.ok(team.gold < catalog.factory.cost);
  const before = JSON.stringify(s);
  assert.match(place(s, "factory", 330), /金币/);
  assert.equal(JSON.stringify(s), before);
  step(s, 1);
  const gold = team.gold;
  assert.equal(place(s, "factory", 330), "");
  assert.equal(team.gold, gold - catalog.factory.cost);
});

test("each finished factory adds production speed and a sale or loss slows work already in progress", () => {
  const s = create({ sandbox: true, ai: false });
  const team = s.teams[0];
  team.gold = 5000;
  const checkSpeed = count => {
    const order = team.queue[0];
    const left = order.left;
    const rate = 1 + Math.min(count,2)*.35/.65 + Math.max(0,count-2)*.26;
    assert.ok(Math.abs(productionRate(s, 0) - rate) < 1e-8);
    assert.equal(productionRate(s, 1), 1);
    step(s, .5);
    assert.ok(Math.abs(left - order.left - .5 * rate) < 1e-8, count + " active factories");
  };
  for (let n = 0; n < 3; n++) {
    assert.equal(place(s, "factory", 230 + n * 100), "");
    checkSpeed(n);
    step(s, catalog.factory.cooldown - .5);
    assert.equal(team.income, 12 + 4 * (n + 1) - (n === 2 ? 1 : 0));
  }
  const factories = s.units.filter(u => u.id === "factory");
  assert.equal(factories.length, 3);
  for (const side of [0, 1]) assert.equal(buy(s, "apocalypse", side), "");
  const start = s.time;
  checkSpeed(3);
  assert.equal(command(s, 0, { type: "sell", uid: factories[0].uid }), "");
  assert.equal(team.income, 20);
  checkSpeed(2);
  factories[1].hp = 0;
  step(s, 1 / 30);
  assert.equal(team.income, 16);
  checkSpeed(1);
  assert.equal(command(s, 0, { type: "sell", uid: factories[2].uid }), "");
  assert.equal(team.income, 12);
  checkSpeed(0);
  assert.ok(Math.abs(s.teams[1].queue[0].left - (catalog.apocalypse.time - (s.time - start))) < 1e-8);
});

test("only mustered troops attack, later reinforcements take defensive posts until ordered out", () => {
  const s = create({ sandbox: true, ai: false });
  const initial = s.units[0];
  const starts = s.units.map(u => u.x);
  step(s, 2);
  assert.deepEqual(s.units.map(u => u.x), starts);
  assert.ok(s.units.every(u => u.holding && !u.moving && u.post === undefined));
  assert.equal(buy(s, "scout"), "");
  assert.equal(attack(s), "");
  assert.ok(attack(s));
  step(s, 3);
  assert.ok(initial.moving && initial.x > starts[0]);
  const scout = s.units.at(-1);
  assert.equal(scout.id, "scout");
  assert.ok(scout.holding && scout.moving && scout.post > scout.x);
  assert.equal(s.teams[0].energy, 5 + 3 * 7);
  assert.equal(attack(s), "");
  assert.ok(!scout.holding && scout.post === undefined);
  assert.equal(s.teams[0].energy, 5 + 4 * 7);
  assert.ok(attack(s));
  assert.equal(s.teams[0].energy, 5 + 4 * 7);
  assert.ok(s.units.filter(u => u.side === 1).every(u => u.holding));
});

test("medic restores injured infantry and destroyed APC deploys two active rifles", () => {
  const s = create({ sandbox: true, ai: false });
  assert.equal(buy(s, "medic"), "");
  assert.equal(buy(s, "apc"), "");
  step(s, 6);
  keepOnePerOrder(s);
  const soldier = s.units[2];
  const medic = s.units.find(u => u.id === "medic");
  assert.equal(command(s, 0, { type: "move", ids: [soldier.uid], position: medic.post + 25 }), "");
  step(s, 4);
  assert.ok(soldier.guard && Math.abs(soldier.x - medic.x) <= catalog.medic.range);
  soldier.hp -= 30;
  step(s, .5);
  assert.equal(soldier.hp, soldier.maxHp - 30 + catalog.medic.heal);
  assert.ok(s.events.some(e => e.type === "heal"));
  assert.equal(attack(s), "");
  s.units.find(u => u.id === "apc").hp = 0;
  step(s, 1 / 30);
  assert.equal(s.units.filter(u => u.id === "rifle" && !u.holding).length, 4);
  assert.equal(s.teams[1].kills, 1);
});

test("SAM only engages air, ground armor cannot fire back and projectiles take time", () => {
  const s = create({ sandbox: true, ai: false });
  s.units = [];
  assert.equal(buy(s, "sam"), "");
  assert.equal(buy(s, "tank", 1), "");
  assert.equal(buy(s, "heli", 1), "");
  step(s, 8);
  const [sam, tank, heli] = s.units;
  tank.x = sam.x + 280;
  heli.x = sam.x + 320;
  attack(s, 1);
  step(s, .1);
  assert.equal(s.shots.length, 1);
  assert.equal(s.shots[0].uid, heli.uid);
  assert.equal(heli.hp, heli.maxHp);
  step(s, .7);
  assert.equal(heli.hp, heli.maxHp - catalog.sam.damage);
  assert.equal(tank.hp, tank.maxHp);
  assert.ok(s.events.some(e => e.type === "hit" && e.id === "sam"));
  tank.side = 0;
  tank.x = heli.x - 100;
  step(s, .5);
  assert.ok(!s.shots.some(p => p.id === "tank"));
});

test("a mid-battle snapshot replays identically with different client frame rates", () => {
  const s = create({ difficulty: 1, seed: 84 });
  assert.equal(buy(s, "mine"), "");
  assert.equal(attack(s), "");
  step(s, 20);
  const copy = JSON.parse(JSON.stringify(s));
  step(s, 20);
  for (let i = 0; i < 1200; i++) step(copy, 1 / 60);
  assert.deepEqual(copy, s);
  assert.ok(s.events.every(e => e.time >= s.time - 1.5));
});

test("two player orders use independent budgets and both fronts advance toward the center", () => {
  const s = create({ sandbox: true, ai: false });
  assert.equal(buy(s, "mine", 1), "");
  assert.equal(s.teams[0].gold, 500);
  assert.equal(s.teams[1].gold, 500 - catalog.mine.cost);
  assert.equal(buy(s, "mine", 0), "");
  step(s, 5);
  const [left, right] = s.units.filter(u => u.id === "tank");
  const initialGap = right.x - left.x;
  assert.equal(attack(s, 1), "");
  assert.ok(left.holding && !right.holding);
  assert.equal(attack(s, 0), "");
  step(s, 4);
  assert.ok(right.x - left.x < initialGap);
  assert.ok(Math.abs(left.x + right.x - WIDTH) < 1e-8);
  assert.equal(s.teams[0].gold, s.teams[1].gold);
  assert.equal(s.ai, null);
});

// Use the real queue, then position the two formations inside the firing range.
function skirmish(friendly, hostile) {
  const s = create({ sandbox: true, ai: false });
  s.units = [];
  for (const side of [0, 1]) {
    s.teams[side].gold = 10000;
    for (const id of side ? hostile : friendly) {
      const wait = buyCooldown(s, side, id);
      if (wait) step(s, wait);
      assert.equal(buy(s, id, side), "");
    }
  }
  step(s, 30);
  keepOnePerOrder(s);
  // This fixture places both formations by hand. Discard the previous home
  // posts so a unit at the firing range does not march back across the map.
  for (const u of s.units) {
    delete u.post;
    u.moving = false;
  }
  const own = s.units.filter(u => u.side === 0);
  const foes = s.units.filter(u => u.side === 1);
  assert.deepEqual(own.map(u => u.id), friendly);
  assert.deepEqual(foes.map(u => u.id), hostile);
  own.forEach((u, i) => { u.x = 540 - i * 68; });
  foes.forEach((u, i) => {
    u.x = 615 + i * 34;
    u.cooldown = 10;
  });
  updateVision(s);
  return { s, own, foes };
}

test("sales refund owned defenses and economic buildings once and free their exact sites", () => {
  const s = create({ sandbox: true, ai: false });
  for (const side of [0, 1]) {
    s.teams[side].gold = 2000;
    for (const id of ["mine", "factory", "wall", "flame", "radar", "rail"]) assert.equal(buy(s, id, side), "");
  }
  step(s, 30);
  const team = s.teams[0];
  const sell = u => command(s, 0, { type: "sell", uid: u.uid });
  const before = JSON.stringify(s);
  for (const u of [...s.teams, ...s.units.filter(u => u.side || catalog[u.id].speed)]) assert.ok(sell(u));
  assert.equal(JSON.stringify(s), before);
  const flame = s.units.find(u => !u.side && u.id === "flame");
  const refund = u => {
    const gold = team.gold;
    const amount = Math.floor(catalog[u.id].cost / 2);
    assert.equal(sell(u), "");
    assert.ok(sell(u));
    assert.equal(team.gold - gold, amount);
    assert.equal(s.events.at(-1).type, "sell");
    assert.equal(s.events.at(-1).amount, amount);
    assert.ok(!s.units.includes(u));
  };
  assert.ok(reason(s, 0, "bunker", flame.slot));
  refund(flame);
  assert.equal(place(s, "bunker", flame.slot), "");
  step(s, 3);
  const line = s.units.filter(u => !u.side && u.slot !== undefined).sort((a, b) => a.x - b.x);
  assert.deepEqual(line.map(u => u.id), ["mine", "factory", "radar", "rail", "bunker", "wall"]);
  assert.equal(new Set(line.map(u => u.slot)).size, 6);
  refund(line[0]);
  assert.equal(team.income, 16);
  refund(line[1]);
  assert.equal(team.income, 12);
  const saved = team.gold;
  step(s, 1);
  assert.equal(team.gold - saved, 12);
  assert.equal(s.teams[1].income, 26);
  assert.equal(s.teams[1].kills, 0);
  for (const u of line.slice(0, 2)) assert.equal(place(s, u.id, u.slot), "");
  step(s, 8);
  assert.equal(team.income, 26);
});

test("two completed radars grant a single damage bonus against special armor", () => {
  const { s, own, foes } = skirmish(["rocket", "radar", "radar"], ["inferno"]);
  assert.equal(targetClass(foes[0]), "armor");
  assert.equal(own.filter(u => u.id === "radar").length, 2);
  step(s, .45);
  assert.equal(foes[0].maxHp - foes[0].hp, Math.round(catalog.rocket.damage * 1.8 * 1.15));
});

test("radars contribute sight from their own sites and losing one leaves the other's coverage", () => {
  for (const side of [0, 1]) {
    const s = create({ sandbox: true, ai: false });
    s.units = [];
    const team = s.teams[side];
    const edge = () => team.sightBands.at(-1).right;
    for (const slot of [230, 800]) {
      assert.equal(place(s, "radar", slot, side), "");
      step(s, catalog.radar.cooldown);
      assert.equal(edge(), slot + catalog.radar.sight);
    }
    const [rear, front] = s.units;
    assert.equal(command(s, side, { type: "sell", uid: front.uid }), "");
    step(s, 1 / 30);
    assert.equal(edge(), rear.slot + catalog.radar.sight);
    rear.hp = 0;
    step(s, 1 / 30);
    assert.equal(edge(), 95 + sight(team));
  }
});

test("elite categories use the correct targeting multipliers and medical support", () => {
  for (const id of ["psychic", "pyro", "grenadier", "hunter"]) assert.equal(targetClass({ id }), "inf");
  for (const id of ["prismTank", "apocalypse", "coil"]) assert.equal(targetClass({ id }), "armor");
  for (const card of Object.values(catalog).filter(d => ["turret","special"].includes(d.group))) assert.equal(targetClass(card), "build");
  assert.equal(catalog.coil.name, "磁暴坦克");
  const { s, own: [medic, hunter, tank] } = skirmish(["medic", "hunter", "apocalypse"], []);
  hunter.hp -= 30;
  tank.hp -= 80;
  assert.ok(Math.abs(medic.x - tank.x) <= catalog.medic.range);
  step(s, .3);
  assert.equal(hunter.hp, hunter.maxHp - 30 + catalog.medic.heal);
  assert.equal(tank.hp, tank.maxHp - 80);
});

test("mental interference suspends fire without blocking a move, while pulse towers affect only machinery", () => {
  const { s, foes } = skirmish(["psychic"], ["tank"]);
  const tank = foes[0];
  attack(s);
  step(s, .3);
  assert.ok(tank.disabledUntil > s.time);
  tank.cooldown = 0;
  const position = WIDTH - tank.x - 48;
  assert.equal(command(s, 1, { type: "move", ids: [tank.uid], position }), "");
  step(s, .8);
  assert.equal(tank.x, WIDTH - position);
  assert.ok(!s.events.some(e => e.type === "shot" && e.id === "tank"));
  step(s, .9);
  assert.ok(s.events.some(e => e.type === "shot" && e.id === "tank"));
  const pulse = skirmish(["jammer"], ["tank", "heli", "heavy"]);
  step(pulse.s, .3);
  assert.ok(pulse.foes[0].disabledUntil > pulse.s.time && pulse.foes[1].disabledUntil > pulse.s.time);
  assert.equal(pulse.foes[2].disabledUntil, undefined);
});

test("prism beams fork simultaneously from the impact and cannot recursively split", () => {
  for (const id of ["prism", "prismTank"]) {
    const { s, foes } = skirmish([id], Array(6).fill("heavy"));
    step(s, .8);
    const shots = s.events.filter(e => e.type === "shot" && e.id === id);
    assert.equal(shots.length, 5);
    assert.ok(shots.slice(1).every(shot => shot.time === shots[1].time && shot.x === shots[0].tx));
    assert.ok(foes[0].hp < foes[1].hp && foes[1].hp < foes[1].maxHp);
    assert.equal(foes[1].hp, foes[2].hp);
    assert.ok(foes[3].hp > foes[2].hp && foes[3].hp < foes[3].maxHp);
    assert.equal(foes[3].hp, foes[4].hp);
    assert.equal(foes[5].hp, foes[5].maxHp);
    const armor = skirmish([id], Array(5).fill("tank"));
    step(armor.s, .8);
    assert.equal(armor.foes.filter(u => u.hp < u.maxHp).length, 3);
  }
});

test("superheavy fires two alternating barrels, and armor hunters prioritize it over infantry", () => {
  const others = Object.values(catalog).filter(d => d.speed && !d.altitude && d.id !== "apocalypse");
  assert.ok(others.every(d => (d.id==="maus" || d.hp < catalog.apocalypse.hp) && d.cost < catalog.apocalypse.cost));
  const duel = skirmish(["apocalypse"], ["wall"]);
  step(duel.s, .7);
  const shots = duel.s.events.filter(e => e.id === "apocalypse" && e.type === "shot");
  assert.equal(shots.length, 2);
  assert.notEqual(shots[0].y, shots[1].y);
  assert.ok(shots[1].time - shots[0].time < .2);
  for (const id of ["hunter", "antitank"]) {
    const { s, foes } = skirmish([id], ["rifle", "apocalypse"]);
    step(s, .35);
    assert.equal(foes[0].hp, foes[0].maxHp);
    assert.equal(foes[1].hp, foes[1].maxHp - 2 * catalog[id].damage);
  }
});

test("corrosion amplifies follow-up damage and nets slow only aircraft", () => {
  const { s, own, foes } = skirmish(["acid", "antitank"], ["tank"]);
  own[1].cooldown = .6;
  step(s, .4);
  const hp = foes[0].hp;
  assert.ok(foes[0].corrodedUntil > s.time);
  step(s, .5);
  assert.equal(hp - foes[0].hp, Math.round(catalog.antitank.damage * 2 * 1.35));
  const net = skirmish(["harpoon"], ["tank", "heli", "fortress"]);
  step(net.s, .4);
  assert.equal(net.foes[0].slowUntil, undefined);
  assert.ok(net.foes.slice(1).every(u => u.slowUntil > net.s.time));
});

test("flamethrowers ignite every ground target in the cone, with damage after the initial hit", () => {
  for (const id of ["flame", "inferno", "pyro"]) {
    const { s, foes } = skirmish([id], ["rifle", "heavy", "heli"]);
    step(s, .32);
    const before = foes[0].hp;
    assert.ok(foes[0].burnUntil > s.time && foes[1].burnUntil > s.time);
    assert.equal(foes[2].hp, foes[2].maxHp);
    step(s, .2);
    assert.ok(foes[0].hp < before);
  }
});

test("electric arcs jump to at most three distinct enemies with falloff", () => {
  for (const id of ["tesla", "coil"]) {
    const { s, foes } = skirmish([id], ["heavy", "heavy", "heavy", "heavy"]);
    step(s, .6);
    assert.ok(foes[0].hp < foes[1].hp && foes[1].hp < foes[2].hp && foes[2].hp < foes[3].hp);
    assert.equal(foes[3].hp, foes[3].maxHp);
    assert.equal(s.events.filter(e => e.type === "shot" && e.id === id).length, 3);
  }
});

test("rail weapons spend two penetration points on each main, heavy or Apocalypse tank", () => {
  for (const id of ["rail", "breaker"]) for (const tank of ["tank", "behemoth", "apocalypse"]) {
    const { s, foes } = skirmish([id], [tank, "drone", "cryo", "flak"]);
    step(s, .25);
    const d = catalog[id];
    assert.deepEqual(foes.map(u => u.maxHp - u.hp), [
      Math.round(d.damage * d.armor), 0, Math.round(d.damage * .35 * d.armor), 0
    ], id + " vs " + tank);
  }
});

test("frost affects both movement and rate of fire, shockwaves push infantry farther than armor", () => {
  for (const id of ["frost", "cryo"]) {
    const { s, foes } = skirmish([id], ["smg", "smg"]);
    for (const u of foes) { u.x += 125; u.holding = false; }
    step(s, .3);
    if(id==="cryo"){
      const before=foes.map(u=>[u.x,u.cooldown]);
      step(s,.25);
      assert.deepEqual(foes.map(u=>[u.x,u.cooldown]),before);
      step(s,.2);
    }
    const [x, cooldown] = [foes[0].x, foes[1].cooldown];
    assert.ok(foes.every(u => u.slowUntil > s.time));
    step(s, .4);
    assert.ok(Math.abs(x - foes[0].x - .4 * .45 * catalog.smg.speed) < 1e-6);
    assert.ok(Math.abs(cooldown - foes[1].cooldown - .4 * .65) < 1e-6);
  }
  const { s, foes } = skirmish(["sonic"], ["heavy", "tank"]);
  const starts = foes.map(u => u.x);
  step(s, .25);
  assert.ok(foes[0].x - starts[0] > foes[1].x - starts[1]);
  assert.ok(foes[1].x > starts[1]);
});

test("guided dual-purpose missiles pick visible fire support behind a Maus, preserving manual focus",()=>{
  for(const id of ["lancer","missile"])for(const rear of ["howitzer","volley","breaker"]){
    for(const mode of ["normal","manual","hidden","far","silent","exposed"]){
      const {s,own:[gun],foes:[tank,art]}=skirmish([id],["maus",rear]);
      tank.x=gun.x+120;
      art.x=gun.x+235;
      if(mode==="silent" || mode==="exposed"){
        art.x=gun.x+(catalog[id].groundRange||catalog[id].range)*.9;
        if(mode==="exposed"){art.firedUntil=s.time+4;art.firedAt=gun.x;}
      }
      if(mode==="manual")gun.focusUid=tank.uid;
      if(mode==="hidden")gun.keepSight=150;
      if(mode==="far"){
        art.x=gun.x+(catalog[id].groundRange||catalog[id].range)+1;
        gun.keepSight=600;
      }
      gun.cooldown=0;
      step(s,1/30);
      assert.equal(s.shots.find(p=>p.id===id)?.uid,["normal","exposed"].includes(mode)?art.uid:tank.uid,[id,rear,mode].join("/"));
    }
  }
});

test("homing missiles follow moving targets and laser heat resets on a new target", () => {
  for (const id of ["missile", "lancer"]) {
    const { s, foes } = skirmish([id], ["smg"]);
    foes[0].x = 785;
    foes[0].holding = false;
    step(s, .25);
    const flight = s.events.find(e => e.type === "shot");
    assert.ok(flight.tx < 785);
    assert.equal(flight.tx, foes[0].x);
    step(s, .35);
    assert.ok(foes[0].hp < foes[0].maxHp);
  }
  const { s, own, foes } = skirmish(["laser"], ["tank", "tank"]);
  step(s, 2);
  assert.equal(own[0].focus, 6);
  foes[0].x += 150;
  step(s, .34);
  assert.equal(own[0].focus, 1);
});

test("artillery and rockets bombard arrays of buildings, flak is restricted to aircraft", () => {
  for (const id of ["volley", "howitzer", "mortar", "battery", "grenadier", "mortarCrew"]) {
    const { s, foes } = skirmish([id], ["wall", "tower", "heli"]);
    step(s, 1.1);
    const shots = s.events.filter(e => e.type === "shot" && e.id === id);
    const rounds = catalog[id].effect === "volley" ? 5 : 1;
    assert.equal(shots.length, rounds, id);
    assert.equal(new Set(shots.map(e => e.tx)).size, rounds, id);
    assert.ok(foes[0].hp < foes[0].maxHp && foes[1].hp < foes[1].maxHp);
    assert.equal(foes[2].hp, foes[2].maxHp);
  }
  const { s, foes } = skirmish(["flakTower"], ["tank", "heli", "gunship"]);
  step(s, .9);
  assert.ok(foes[1].hp < foes[1].maxHp && foes[2].hp < foes[2].maxHp);
  assert.equal(foes[0].hp, foes[0].maxHp);
});

test("a mortar acquires distant targets only after its radar finishes and loses them on sale", () => {
  for (const side of [0, 1]) {
    const s = create({ sandbox: true, ai: false });
    s.units = [];
    assert.equal(place(s, "mortar", 800, side), "");
    assert.equal(buy(s, "tank", 1 - side), "");
    step(s, 5);
    const gun = s.units.find(u => u.id === "mortar");
    const tank = s.units.find(u => u.id === "tank");
    tank.x = side ? WIDTH - 1180 : 1180;
    const holdPosition = () => command(s, 1 - side, { type: "move", ids: [tank.uid], position: WIDTH - 1180 });
    assert.equal(holdPosition(), "");
    const gap = Math.abs(tank.x - gun.x);
    assert.ok(gap > sight(gun) && gap < catalog.mortar.range);
    updateVision(s);
    assert.equal(place(s, "radar", 640, side), "");
    step(s, catalog.radar.time - .1);
    assert.ok(!visible(s, side, tank));
    assert.equal(s.shots.length, 0);
    step(s, .2);
    assert.ok(visible(s, side, tank));
    assert.ok(tank.guard && !tank.moving);
    assert.deepEqual(s.shots.map(p => p.id), ["mortar"]);
    assert.equal(s.shots[0].x, tank.x, "a stationary guard needs no leading shot");

    const radar = s.units.find(u => u.id === "radar");
    assert.equal(command(s, side, { type: "sell", uid: radar.uid }), "");
    updateVision(s);
    assert.ok(!visible(s, side, tank));
    // Keep the tank outside the mortar's own sight by recalling it after the
    // first impact. Otherwise it can close the gap to counterattack.
    step(s, 1);
    assert.ok(tank.hp < tank.maxHp);
    assert.equal(holdPosition(), "");
    step(s, 2 * catalog.mortar.reload);
    assert.ok(tank.guard && !tank.moving);
    assert.equal(Math.abs(tank.x - gun.x), gap);
    assert.equal(tank.maxHp - tank.hp, Math.round(catalog.mortar.damage * catalog.mortar.armor * 1.15));
    assert.ok(!visible(s, side, tank));
  }
});

test("automatic weapons produce separate high-rate projectiles instead of single large hits", () => {
  for (const id of ["tower", "heavy", "bunker", "smg", "gunship", "flak", "flakTower"]) {
    const { s, foes } = skirmish([id], [id === "flakTower" ? "fortress" : "behemoth"]);
    step(s, 1);
    const shots = s.events.filter(e => e.type === "shot" && e.id === id);
    assert.ok(catalog[id].automatic && shots.every(e => e.automatic));
    assert.ok(shots.length >= 7, id);
    if (id === "tower") assert.equal(shots.length, 10);
    assert.ok(foes[0].hp < foes[0].maxHp);
  }
});

test("both bomber directions release six inertial bombs per pass, then leave and re-enter", () => {
  for (const side of [0, 1]) {
    const s = create({ sandbox: true, ai: false });
    s.units = [];
    assert.equal(buy(s, "bomber", side), "");
    step(s, 6);
    const jet = s.units[0];
    const hq = s.teams[1 - side];
    assert.ok(jet.holding && !jet.moving);
    assert.equal(attack(s, side), "");
    const bombs = [];
    for (let i = 0; i < Math.ceil(WIDTH / catalog.bomber.speed * 30) && !jet.returning; i++) {
      const start = jet.x;
      step(s, 1 / 30);
      if (!jet.returning) {
        assert.ok(jet.moving);
        assert.equal(Math.abs(jet.x - start), catalog.bomber.speed / 30);
      }
      bombs.push(...s.events.filter(e => e.type === "shot" && e.id === "bomber" && e.time === s.time));
    }
    assert.ok(jet.returning && !jet.moving);
    assert.equal(jet.x, side ? 0 : WIDTH);
    assert.equal(bombs.length, 6);
    assert.equal(new Set(bombs.map(e => e.tx)).size, 6);
    for (const b of bombs) {
      assert.equal(b.ty, 0);
      assert.equal((b.tx - b.x) * (side ? -1 : 1), b.duration * catalog.bomber.speed);
    }
    assert.ok(hq.hp < hq.maxHp);
    const hp = jet.hp;
    const reentry = jet.returnAt;
    step(s, 4.5);
    assert.ok(jet.returning && s.time < reentry);
    assert.equal(jet.hp, hp);
    assert.equal(s.events.length, 0);
    step(s, .7);
    assert.ok(!jet.returning && jet.moving);
    assert.ok((side ? WIDTH - jet.x : jet.x) < 110);
    step(s, WIDTH / catalog.bomber.speed - .2);
    assert.equal(s.events.filter(e => e.type === "shot" && e.id === "bomber").length, 6);
  }
});

test("passing fighters strafe aircraft while moving and do not attract missiles across the wrap", () => {
  const { s, own, foes } = skirmish(["fighter"], ["fortress", "sam"]);
  own[0].x = WIDTH - 720;
  foes[0].x = WIDTH - 385;
  foes[1].x = WIDTH - 35;
  foes[1].cooldown = 1.67;
  attack(s);
  step(s, .7);
  const shots = s.events.filter(e => e.type === "shot" && e.id === "fighter");
  assert.ok(shots.length >= 6);
  assert.ok(shots.every((e, i) => e.automatic && (!i || e.x > shots[i - 1].x)));
  assert.ok(foes[0].hp < foes[0].maxHp);
  step(s, 1.2);
  assert.ok(own[0].returning);
  const missile = s.events.find(e => e.id === "sam" && e.type === "shot");
  assert.ok(missile && missile.tx > WIDTH - 100);
  const hp = own[0].hp;
  step(s, .5);
  assert.equal(own[0].hp, hp);
  step(s, own[0].returnAt - s.time - 1/30);
  assert.ok(own[0].returning);
  step(s, 2/30);
  assert.ok(!own[0].returning && own[0].x < 300);
  assert.ok(Math.abs(missile.tx - missile.x) < 120);
});

test("specialized anti-air gets a short interception window and tracks crossing aircraft", () => {
  for (const id of ["tower", "flakTower", "sam"]) {
    const { s, own, foes } = skirmish([id], ["bomber"]);
    const jet = foes[0];
    jet.x = 1300;
    own[0].hp = 5000;
    attack(s, 1);
    const shots = [];
    for (let i = 0; i < 108; i++) {
      step(s, 1 / 30);
      shots.push(...s.events.filter(e => e.time === s.time && e.type === "shot" && e.id === id));
    }
    assert.ok(shots.length >= 2);
    assert.ok(shots.at(-1).time - shots[0].time < 2.35);
    if (id === "sam") assert.equal(shots.length, 2);
    else assert.ok(shots.length >= 15);
    assert.ok(jet.hp < jet.maxHp);
  }
});

test("fortress fires its primary and auxiliary independently, and airborne repairs work", () => {
  const { s, own, foes } = skirmish(["fortress", "support"], ["tank", "bastion"]);
  own[0].hp -= 60;
  step(s, .9);
  assert.equal(own[0].hp, own[0].maxHp - 28);
  const shots = s.events.filter(e => e.type === "shot" && e.id === "fortress");
  assert.equal(shots.filter(e => !e.automatic).length, 1);
  assert.ok(shots.filter(e => e.automatic).length >= 6);
  assert.ok(foes.every(u => u.hp < u.maxHp));
});

test("air fleet weapons specialize in hovering bombing, drones, chain lightning and interception", () => {
  const bomb = skirmish(["zeppelin"], ["wall"]);
  const x = bomb.own[0].x;
  attack(bomb.s);
  step(bomb.s, 2.4);
  assert.ok(bomb.own[0].x>x && Math.abs(bomb.own[0].x-bomb.foes[0].x)<=12);
  step(bomb.s,1);
  assert.ok(bomb.foes[0].hp < bomb.foes[0].maxHp / 2);
  const drones = skirmish(["carrier"], ["tank"]);
  step(drones.s, .5);
  assert.equal(drones.foes[0].hp, drones.foes[0].maxHp);
  step(drones.s, .5);
  assert.ok(drones.foes[0].hp < drones.foes[0].maxHp);
  const electric = skirmish(["storm"], ["flak", "tank", "heavy"]);
  step(electric.s, .65);
  assert.ok(electric.foes.every(u => u.hp < u.maxHp));
  const interceptor = skirmish(["bastion"], ["tank", "fortress"]);
  step(interceptor.s, .9);
  assert.equal(interceptor.foes[0].hp, interceptor.foes[0].maxHp);
  assert.equal(interceptor.s.events.filter(e => e.id === "bastion" && e.type === "shot").length, 3);
  assert.ok(interceptor.foes[1].hp < interceptor.foes[1].maxHp);
});

test("energy grows on elapsed seconds, first deployments and kills, never on rejected orders or sales", () => {
  const s = create({ sandbox: true, ai: false });
  const [blue, red] = s.teams;
  assert.equal(blue.energy, 0);
  assert.equal(blue.strikeReadyAt, 0);
  assert.equal(blue.strike, null);
  const rejected = JSON.stringify(s);
  assert.ok(command(s, 0, { type: "strike", energy: 100 }));
  assert.ok(strikeReason(s, -1));
  assert.equal(JSON.stringify(s), rejected);
  assert.equal(buy(s, "wall"), "");
  step(s, 2);
  assert.deepEqual([blue.energy, red.energy], [2, 2]);
  const sale = { type: "sell", uid: s.units.at(-1).uid };
  assert.equal(command(s, 0, sale), "");
  assert.ok(command(s, 0, sale));
  assert.deepEqual([blue.energy, red.energy], [2, 2]);
  const gold = blue.gold;
  assert.equal(attack(s), "");
  for (let i = 0; i < 20; i++) assert.ok(attack(s));
  assert.equal(blue.energy, 23);
  s.units.find(u => u.side === 1).hp = 0;
  step(s, .5);
  assert.equal(blue.energy, 27);
  assert.equal(blue.gold, gold);
  red.energy = 98;
  assert.equal(attack(s, 1), "");
  step(s, 1);
  assert.equal(red.energy, 100);
});

test("strike previews mirror across the map, ignore air sorties, and follow deployed ground first", () => {
  const s = create({ sandbox: true, ai: false });
  s.units = [];
  for (const side of [0, 1]) {
    s.teams[side].gold = 3000;
    assert.equal(place(s, "wall", 850, side), "");
    for (const id of ["tank", "fighter", "bomber", "fortress"]) assert.equal(buy(s, id, side), "");
  }
  step(s, 25);
  for (const side of [0, 1]) {
    const front = s.units.find(u => u.side === side && u.id === "tank");
    const expected = x => ({ left: side ? WIDTH - x - 1040 : x, right: side ? WIDTH - x : x + 1040 });
    assert.deepEqual(strikeZone(s, side), expected(490));
    attack(s, side);
    for (const aircraft of s.units.filter(u => u.side === side && u.y)) aircraft.x = side ? 42 : WIDTH - 42;
    front.x = side ? WIDTH - 445 : 445;
    assert.deepEqual(strikeZone(s, side), expected(85));
    front.x = side ? WIDTH - 210 : 210;
    assert.deepEqual(strikeZone(s, side), expected(0));
    front.x = side ? 300 : WIDTH - 300;
    assert.deepEqual(strikeZone(s, side), expected(WIDTH - 1040));
  }
});

test("13-strip airstrike freezes the zone, sweeps in both directions and never hits the same unit twice", () => {
  for (const side of [0, 1]) {
    const { s } = skirmish(["tank", "wall", "rifle", "bomber"], ["tank", "wall", "rifle", "bomber"]);
    const local = x => side ? WIDTH - x : x;
    const team = s.teams[side];
    const [lead, friend, spotter, reserveJet] = s.units.filter(u => u.side === side);
    const [outside, first, last, aircraft] = s.units.filter(u => u.side !== side);
    for (const u of s.units) u.cooldown = 500;
    lead.holding = false;
    lead.x = local(1100);
    friend.x = local(1200);
    spotter.x = local(790);
    reserveJet.x = local(290);
    first.x = local(740);
    last.x = local(1780);
    last.hp = 8;
    outside.x = local(1781);
    aircraft.x = local(1000);
    updateVision(s);
    assert.ok(visible(s, side, first));
    assert.ok(!visible(s, side, last));
    team.energy = 100;
    const zone = strikeZone(s, side);
    assert.equal(strikeReason(s, side), "");
    assert.equal(command(s, side, { type: "strike", left: 0, right: WIDTH }), "");
    assert.deepEqual(team.strike, { start: 30, ...zone });
    assert.equal(team.energy, 0);
    assert.equal(team.strikeReadyAt, 70);
    assert.equal(team.kills, 0);
    step(s, 41 / 30);
    assert.equal(first.hp, first.maxHp);
    assert.notDeepEqual(strikeZone(s, side), zone);
    assert.deepEqual(team.strike, { start: 30, ...zone });
    step(s, 1 / 30);
    assert.equal(first.hp, first.maxHp - 70);
    first.x = local(1300);
    const copy = JSON.parse(JSON.stringify(s));
    step(s, 47 / 30);
    assert.equal(last.hp, 8);
    step(s, 1 / 30);
    step(copy, 48 / 30);
    assert.deepEqual(copy, s);
    assert.equal(first.hp, first.maxHp - 70);
    assert.equal(last.hp, 1);
    for (const unit of [outside, friend, lead, aircraft, ...s.teams]) assert.equal(unit.hp, unit.maxHp);
    assert.ok(!s.events.some(e => e.type === "shot" || e.type === "hit"));
    assert.equal(team.kills, 0);
    step(s, .8);
    assert.equal(team.strike, null);
    assert.equal(team.energy, 3);
  }
});

test("out-of-range ground, aircraft and enemy HQ cannot unlock a strike or consume resources", () => {
  const { s, own, foes } = skirmish(["tank", "drone"], ["tank", "heli"]);
  for (const u of [...s.units, ...s.teams]) u.cooldown = 500;
  own[0].x = WIDTH - 290;
  own[1].x = 1600;
  foes[0].x = 1600;
  foes[1].x = WIDTH - 220;
  const team = s.teams[0];
  team.energy = 100;
  updateVision(s);
  assert.ok(foes.every(u => visible(s, 0, u)));
  assert.ok(visible(s, 0, s.teams[1]));
  const attempt = () => command(s, 0, { type: "strike" });
  const before = JSON.stringify(s);
  assert.ok(strikeReason(s, 0));
  assert.equal(attempt(), strikeReason(s, 0));
  assert.equal(JSON.stringify(s), before);
  foes[0].x = WIDTH - 310;
  updateVision(s);
  assert.equal(attempt(), "");
  step(s, 4);
  assert.equal(foes[0].hp, foes[0].maxHp - Math.round(foes[0].maxHp * .16));
  assert.equal(s.teams[1].hp, s.teams[1].maxHp);
  team.energy = 100;
  step(s, 35);
  assert.ok(attempt());
  assert.equal(team.energy, 100);
  step(s, 1);
  assert.ok(visible(s, 0, foes[0]));
  assert.equal(attempt(), "");
});

test("AI uses the same strike rules at standard and difficult levels, beginner holds fire", () => {
  for (const difficulty of [0, 1, 2]) {
    const s = create({ sandbox:true, difficulty, seed: 789 });
    for (const u of s.units) {
      u.x += (u.side ? -1 : 1) * (WIDTH / 2 - 525);
      u.cooldown = 500;
    }
    const ai = s.teams[1];
    ai.energy = 100;
    updateVision(s);
    assert.equal(strikeReason(s, 1), "");
    step(s, 1);
    assert.equal(!!ai.strike, difficulty !== 0);
    if (difficulty) {
      assert.equal(ai.strikeReadyAt, 41);
      assert.ok(ai.energy <= 1);
      assert.ok(strikeReason(s, 1));
    } else assert.equal(ai.energy, 100);
  }
});

function assertScore(s, winner, hp) {
  assert.equal(s.winner, winner);
  assert.deepEqual(s.teams.map(t => t.hp), hp);
  for (const side of [0, 1]) {
    const view = JSON.parse(JSON.stringify(Sim.playerView(s, side)));
    assert.equal(view.winner, winner);
    assert.deepEqual(view.teams.map(t => t.hp), hp);
  }
}

test("passive bases stay at full health beyond the former 3:49 draw", () => {
  const s = create({ sandbox: true, ai: false, seed: 42 });
  const full = s.teams.map(t => t.maxHp);
  step(s, 230);
  assert.equal(s.time, 230);
  assertScore(s, null, full);
  assert.ok(!s.events.some(e => e.type === "death" && e.id === "base"));
});

test("an overtime second cannot decide a match between unequally damaged bases", () => {
  for (const hp of [[1, 26], [26, 1]]) {
    const s = create({ sandbox: true, ai: false, seed: 42 });
    step(s, OVERTIME);
    s.teams.forEach((team, side) => { team.hp = hp[side]; });
    step(s, 29 / 30);
    assertScore(s, null, hp);
    step(s, 1 / 30);
    assert.equal(s.time, OVERTIME + 1);
    assertScore(s, null, hp);
  }
});

// Each tank fires at the opposing HQ on the same tick. Change the firing
// distance to vary actual time of flight without synthesizing projectiles.
function duelAtBases(distances, reverse, winner) {
  const s = create({ sandbox: true, ai: false, seed: 42 });
  const hp = [11, 23];
  s.units = s.units.filter(u => u.id === "tank");
  for (const tank of s.units) {
    const side = tank.side;
    s.teams[side].hp = hp[side];
    s.teams[side].cooldown = 999;
    tank.x = s.teams[1 - side].x + (side ? 1 : -1) * distances[side];
    tank.holding = false;
    tank.cooldown = 0;
  }
  step(s, 1 / 30);
  assert.equal(s.shots.length, 2);
  const due = s.teams.map(({ side }) => {
    const shot = s.shots.find(p => p.side === side);
    assert.equal(shot.uid, s.teams[1 - side].uid);
    assert.ok(shot.power >= hp[1 - side]);
    return shot.due;
  });
  if (winner === 2) assert.equal(due[0], due[1]);
  else assert.ok(due[winner] < due[1 - winner]);
  const impactTick = Math.ceil(due[0] * 30);
  assert.equal(Math.ceil(due[1] * 30), impactTick);
  if (reverse) s.shots.reverse();
  step(s, (impactTick - s.tick - 1) / 30);
  assertScore(s, null, hp);
  step(s, 1 / 30);
  assert.equal(s.tick, impactTick);
  assertScore(s, winner, hp.map((value, side) => winner === side ? value : 0));
  const destroyed = s.events.filter(e => e.type === "death" && e.id === "base");
  assert.equal(destroyed.length, winner === 2 ? 2 : 1);
  if (winner !== 2) assert.equal(destroyed[0].side, 1 - winner);

  const finished = JSON.stringify(s);
  step(s, 3);
  for (const side of [0, 1]) {
    assert.ok(buy(s, "rifle", side));
    assert.ok(attack(s, side));
  }
  assert.equal(JSON.stringify(s), finished);
}

test("the earlier lethal shell wins within one 30 Hz tick regardless of side or shot order", () => {
  for (const reverse of [false, true]) {
    duelAtBases([150, 160], reverse, 0);
    duelAtBases([160, 150], reverse, 1);
    // A tiny but representable difference in arrival time is still an ordering.
    duelAtBases([150, 150.000001], reverse, 0);
    duelAtBases([150.000001, 150], reverse, 1);
  }
});

test("only simultaneous lethal impacts on both bases produce a draw", () => {
  for (const reverse of [false, true]) duelAtBases([150, 150], reverse, 2);
});

test("complete match: all AI levels can capture an unattended base", () => {
  for (const difficulty of Sim.difficulties.keys()) {
    const s = create({ difficulty, seed: 123 });
    step(s, OVERTIME + 660);
    assert.equal(s.winner, 1);
    assert.equal(s.teams[0].line, 4);
    assert.equal(Sim.report(s).events.filter(e => e.text.startsWith("攻破")).length,3);
    assert.equal(s.teams[0].hp, 0);
    assert.ok(s.teams[1].kills >= 3);
  }
});

test("complete match: investment followed by mixed assault waves beats the beginner AI", () => {
  const { player, plans } = require("./ai-benchmark.cjs");
  const strategy = player(Sim, plans.industry);
  const s = create({ difficulty: 0, seed: 0x9e3779b9 });
  for (let sec = 0; sec < OVERTIME + 720 && s.winner === null; sec++) {
    const order = strategy.decide(Sim.playerView(s, 0));
    if (order) assert.equal(command(s,0,order),"");
    step(s, 1);
    assert.ok(s.teams.every(t => t.gold >= 0));
  }
  assert.equal(s.winner, 0);
  assert.equal(s.teams[1].hp, 0);
  assert.equal(s.teams[1].line, 4);
  assert.ok(strategy.stats.waves > 1);
  const record=Sim.report(s);
  assert.deepEqual(JSON.parse(JSON.stringify(Sim.playerView(s,1))).report,record);
  assert.equal(record.history.at(-1).time,s.time);
  assert.equal(record.teams[0].damage,Object.values(record.teams[0].byUnit).reduce((sum,n)=>sum+n,0));
  assert.ok(s.events.some(e => e.type === "death" && e.id === "base"));
});
