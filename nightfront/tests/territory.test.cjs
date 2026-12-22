const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const { BUILD_MIN, WIDTH, MAX_ARMY, MAX_VIEW_UNITS, catalog, command, create, playerView,
  previewSite, reason, spacing, step, visible } = globalThis.Sim;
// The isolated firing range has a single 890-wide strip without a garrison.
const BUILD_MAX = 890;
const match = () => create({ sandbox: true, ai: false, seed: 27 });
const mirror = (side, x) => side ? WIDTH - x : x;
const unit = (s, side, id) => s.units.find(u => u.side === side && u.id === id);
const buy = (s, side, id, position) => command(s, side, { type: "buy", id, position });
const move = (s, u, position) => command(s, u.side, { type: "move", ids: [u.uid], position });
const snapshot = (s, side) => JSON.parse(JSON.stringify(playerView(s, side)));
const frame = 1 / 30;
const borderGap = 90;

function checkGap(s) {
  assert.ok(WIDTH - s.teams[0].buildEdge - s.teams[1].buildEdge >= borderGap);
}

// In contested positions isolate the territory rules from the tanks' weapons.
function guard(s, side, position) {
  const tank = unit(s, side, "tank");
  Object.assign(tank, { x: mirror(side, position), holding: false, guard: true, cooldown: 1000 });
  return tank;
}

test("both opening strips fit at least fifteen partly overlapping mines and support exact replacement", () => {
  const s = match();
  const gap = spacing("mine", "mine");
  assert.equal(gap, Math.ceil(catalog.mine.width * .65));
  const count = Math.floor((BUILD_MAX - BUILD_MIN) / gap) + 1;
  assert.ok(count >= 15);
  for (let i = 0; i < count; i++) {
    const position = BUILD_MIN + i * gap;
    for (const side of [0, 1]) {
      assert.equal(previewSite(s, side, "mine", position), position);
      assert.equal(buy(s, side, "mine", position), "");
      assert.ok(reason(s, side, "wall", position));
      assert.equal(s.teams[side].queue[0].position, position);
    }
    step(s, catalog.mine.cooldown);
  }
  const hole = BUILD_MIN + Math.floor(count / 2) * gap;
  for (const side of [0, 1]) {
    const team = s.teams[side];
    const mines = s.units.filter(u => u.side === side && u.id === "mine");
    assert.equal(team.buildEdge, BUILD_MAX);
    assert.equal(team.income, Sim.incomeFor(count,0));
    assert.equal(mines.length, count);
    mines.forEach((u, i) => assert.equal(u.x, mirror(side, BUILD_MIN + i * gap)));
    assert.equal(previewSite(snapshot(s, side), side, "mine"), null);
    const full = JSON.stringify(s);
    assert.ok(buy(s, side, "mine", hole));
    assert.ok(buy(s, side, "mine", hole + gap - 1));
    assert.equal(JSON.stringify(s), full);

    const old = mines.find(u => u.slot === hole);
    assert.equal(command(s, side, { type: "sell", uid: old.uid }), "");
    assert.equal(previewSite(snapshot(s, side), side, "mine"), hole);
    assert.ok(buy(s, side, "mine", hole - 1));
    assert.ok(buy(s, side, "mine", hole + 1));
    assert.equal(buy(s, side, "mine", hole), "");
    assert.equal(previewSite(snapshot(s, side), side, "mine"), null);
  }
  step(s, catalog.mine.time);
  for (const side of [0, 1]) {
    const rebuilt = s.units.filter(u => u.side === side && u.slot === hole);
    assert.equal(rebuilt.length, 1);
    assert.equal(rebuilt[0].x, mirror(side, hole));
    assert.equal(s.teams[side].income, Sim.incomeFor(count,0));
  }
});

test("a finite LAN snapshot limit admits two full armies and densely built home territories", () => {
  const s = match();
  s.units = [];
  for (const team of s.teams) team.gold = 50000;
  const gap = spacing("tower", "tower");
  const towers = Math.floor((BUILD_MAX - BUILD_MIN) / gap) + 1;
  for (let i = 0; i < towers; i++) {
    for (const side of [0, 1]) assert.equal(buy(s, side, "tower", BUILD_MIN + i * gap), "");
    step(s, catalog.tower.cooldown);
  }
  const largest = Object.values(catalog).filter(d => d.squad).sort((a, b) => b.squad - a.squad)[0];
  for (let i = 0; i < MAX_ARMY; i++) {
    // Exercise real orders and spawns without simulating minutes of idle guard duty.
    for (const team of s.teams) {
      team.buyReady[largest.id] = 0;
      assert.equal(buy(s, team.side, largest.id), "");
      team.queue[0].left = frame;
    }
    step(s, frame);
  }
  const each = towers + MAX_ARMY * largest.squad;
  assert.equal(s.units.length, 2 * each);
  for (const side of [0, 1]) {
    assert.equal(Sim.armyCount(s, side), MAX_ARMY);
    assert.match(buy(s, side, "tank"), /兵力已达上限/);
    assert.equal(snapshot(s, side).units.length, each);
  }
  // A final frame reveals both rosters. No legal snapshot may exceed the
  // conservative bound from packing the entire center strip with narrow towers.
  s.teams[0].hp = 0;
  step(s, frame);
  const troops = 2 * MAX_ARMY * largest.squad;
  const span = WIDTH - 2 * BUILD_MIN;
  const packedFronts = troops + 2 + Math.floor((span - borderGap) / gap);
  const upper = troops + 1 + Math.floor(span / gap);
  assert.ok(Number.isSafeInteger(MAX_VIEW_UNITS));
  assert.ok(MAX_VIEW_UNITS >= packedFronts && MAX_VIEW_UNITS <= upper);
  // Pack both strips to the neutral border, then serialize the entire end-of-match
  // report and both rosters in the same message used by the Android host.
  const perSide = 1 + Math.floor((span - borderGap) / (2 * gap));
  for (const team of s.teams) {
    const tower = unit(s, team.side, "tower");
    team.buildEdge = (WIDTH - borderGap) / 2;
    for (let i = towers; i < perSide; i++) {
      const slot = BUILD_MIN + i * gap;
      s.units.push({ ...tower, uid: s.nextUid++, slot, x: mirror(team.side, slot) });
    }
  }
  for (const side of [0, 1]) {
    const view = snapshot(s, side);
    assert.equal(view.winner, 1);
    assert.equal(view.units.length, troops + 2 * perSide);
    assert.ok(view.units.length <= MAX_VIEW_UNITS);
    const bytes = Buffer.byteLength(JSON.stringify({ type: "state", s: view }));
    assert.ok(bytes <= 1024 * 1024, "LAN frame exceeds 1 MiB (" + bytes + " bytes)");
  }
});

for (const side of [0, 1]) {
  test("side " + side + " fills its home sites, attacks, then builds beyond midfield", () => {
    const s = match();
    const team = s.teams[side];
    assert.equal(team.buildEdge, BUILD_MAX);
    assert.equal(reason(s, side, "tower", BUILD_MIN), "");
    assert.equal(reason(s, side, "tower", BUILD_MAX), "");
    assert.ok(reason(s, side, "tower", BUILD_MIN - 1));
    assert.ok(reason(s, side, "tower", BUILD_MAX + 1));

    // Two batches block all home gaps even for the narrowest tower.
    const buildings = ["mine", "wall", "bunker", "flame", "sam", "radar", "factory", "frost", "laser", "mortar"];
    for (const first of [0, 5]) {
      const batch = buildings.slice(first, first + 5);
      const cost = batch.reduce((sum, id) => sum + catalog[id].cost, 0);
      if (cost > team.gold) step(s, Math.ceil((cost - team.gold) / team.income));
      batch.forEach((id, i) => assert.equal(buy(s, side, id, 245 + 70 * (first + i)), ""));
      step(s, batch.reduce((total, id) => total + catalog[id].time, 0));
      assert.equal(team.queue.length, 0);
    }
    assert.ok(buildings.every(id => unit(s, side, id)));
    assert.equal(previewSite(s, side, "tower"), null);
    assert.ok(reason(s, side, "tower"));
    const site = WIDTH / 2 + 100;
    const gold = team.gold;
    assert.ok(buy(s, side, "tower", site));
    assert.equal(team.gold, gold);
    assert.equal(team.queue.length, 0);

    const tank = unit(s, side, "tank");
    assert.equal(command(s, side, { type: "attack", ids: [tank.uid] }), "");
    for (let i = 0; i < 16 && team.buildEdge === BUILD_MAX; i++) step(s, 1);
    assert.ok(team.buildEdge > BUILD_MAX && team.buildEdge < site);
    assert.equal(team.buildEdge, Math.floor(mirror(side, tank.x)));
    assert.equal(move(s, tank, site), "");
    step(s, Math.ceil((site-BUILD_MAX)/catalog.tank.speed)+1);
    assert.ok(tank.guard);
    assert.equal(team.buildEdge, site);
    checkGap(s);

    const view = snapshot(s, side);
    assert.equal(view.teams[side].buildEdge, site);
    assert.ok(!Object.hasOwn(view.teams[1 - side], "buildEdge"));
    assert.equal(previewSite(view, side, "tower", site), site);
    assert.equal(reason(view, side, "tower"), "");
    assert.equal(reason(view, side, "tower", site), "");
    assert.ok(reason(view, side, "tower", site + 1));
    assert.ok(buy(s, side, "tower", site + 1));
    assert.equal(buy(s, side, "tower", site), "");
    assert.ok(reason(snapshot(s, side), side, "wall", site - 1));
    step(s, catalog.tower.time);
    const tower = unit(s, side, "tower");
    assert.equal(tower.slot, site);
    assert.equal(tower.x, mirror(side, site));
  });
}

test("captured ground survives withdrawal and casualties until enemy troops retake it", () => {
  const s = match();
  const [left, right] = s.teams;
  const tank = unit(s, 0, "tank");
  assert.equal(move(s, tank, 1390), "");
  step(s, 16);
  assert.equal(left.buildEdge, 1390);
  assert.equal(move(s, tank, 650), "");
  step(s, 11);
  assert.equal(tank.x, 650);
  assert.equal(left.buildEdge, 1390);
  assert.equal(reason(s, 0, "wall", 1300), "");

  const enemy = unit(s, 1, "tank");
  assert.equal(move(s, enemy, (WIDTH-1130)), "");
  step(s, Math.ceil(WIDTH/catalog.tank.speed));
  assert.equal(right.buildEdge, (WIDTH-1130));
  assert.ok(left.buildEdge < 1300);
  assert.ok(reason(snapshot(s, 0), 0, "wall", 1300));
  checkGap(s);
  enemy.hp = 0;
  step(s, 1);
  assert.ok(!s.units.includes(enemy));
  assert.equal(right.buildEdge, (WIDTH-1130));
  assert.equal(move(s, tank, 1300), "");
  step(s, 10);
  assert.equal(left.buildEdge, 1300);
  assert.ok(right.buildEdge < (WIDTH-1130));
  checkGap(s);
});

test("a flanking column cannot push past a packed front while its sites are queued or built", () => {
  for (const side of [0, 1]) {
    const s = match();
    const owner = s.teams[side], rival = s.teams[1 - side];
    const defender = guard(s, side, 1430);
    step(s, frame);
    assert.equal(owner.buildEdge, 1430);
    guard(s, 1 - side, WIDTH-1100);
    step(s, frame);
    assert.equal(owner.buildEdge, 1430);
    assert.ok(rival.buildEdge > BUILD_MAX);
    checkGap(s);

    const front = 1390;
    const rear = front - spacing("mine", "wall");
    assert.equal(buy(s, side, "mine", rear), "");
    assert.equal(buy(s, side, "wall", front), "");
    assert.ok(front - rear < (catalog.wall.width + catalog.mine.width) / 2);
    defender.hp = 0;
    step(s, frame);
    assert.ok(!s.units.includes(defender));
    assert.deepEqual(owner.queue.map(q => q.position), [rear, front]);
    assert.ok(owner.buildEdge >= front);
    checkGap(s);
    step(s, catalog.mine.time);
    assert.equal(owner.queue[0].position, front);
    assert.ok(owner.buildEdge >= front);
    checkGap(s);
    step(s, catalog.wall.time);
    assert.equal(owner.queue.length, 0);
    assert.ok(owner.buildEdge >= front);
    checkGap(s);
    const wall = unit(s, side, "wall");
    assert.equal(command(s, side, { type: "sell", uid: wall.uid }), "");
    step(s, frame);
    assert.equal(owner.buildEdge, rear);
    checkGap(s);
    const mine = unit(s, side, "mine");
    assert.equal(command(s, side, { type: "sell", uid: mine.uid }), "");
    step(s, frame);
    assert.equal(rival.buildEdge, WIDTH-1100);
    assert.ok(owner.buildEdge < 1390);
    checkGap(s);
  }
});

test("reserves, static structures, aircraft and descending paratroopers cannot claim land", () => {
  const s = match();
  const team = s.teams[0];
  const reserve = unit(s, 0, "rifle");
  reserve.x = 1400;
  assert.ok(reserve.holding);
  assert.equal(buy(s, 0, "wall", BUILD_MAX), "");
  assert.equal(buy(s, 0, "drone"), "");
  step(s, catalog.wall.time + catalog.drone.time);
  // An isolated structure ahead of friendly lines must not project new territory.
  const wall = unit(s, 0, "wall");
  wall.x = wall.slot = 1300;
  const drone = unit(s, 0, "drone");
  assert.equal(move(s, drone, 1600), "");
  step(s, 10);
  assert.equal(drone.x, 1600);
  assert.equal(team.buildEdge, BUILD_MAX);

  guard(s, 0, 980);
  step(s, frame);
  assert.equal(team.buildEdge, 980);
  team.energy = 100;
  assert.equal(command(s, 0, { type: "skill", id: "drop" }), "");
  const landing = Math.max(...team.drop.units.map(u => u.x));
  assert.ok(landing > team.buildEdge);
  step(s, team.drop.landAt - s.time - frame);
  assert.ok(team.drop.units.every(u => u.y > 0));
  assert.equal(team.buildEdge, 980);
  step(s, 2 * frame);
  assert.equal(team.drop, null);
  assert.ok(team.buildEdge >= landing && team.buildEdge < wall.x);
});

test("a forward cannon can hit a building in the enemy half once radar spots it", () => {
  for (const side of [0, 1]) {
    const s = match();
    const gunSite = WIDTH / 2 + 100;
    const targetSite = WIDTH - gunSite - 300;
    const a = guard(s, side, gunSite);
    const b = guard(s, 1 - side, targetSite);
    step(s, frame);
    assert.equal(buy(s, side, "cannon", gunSite), "");
    assert.equal(buy(s, 1 - side, "wall", targetSite), "");
    a.hp = b.hp = 0;
    step(s, catalog.cannon.time + 2);
    const cannon = unit(s, side, "cannon");
    const wall = unit(s, 1 - side, "wall");
    assert.ok(Math.abs(cannon.x - wall.x) <= catalog.cannon.range);
    assert.ok(!visible(s, side, wall));
    assert.equal(wall.hp, wall.maxHp);
    assert.equal(buy(s, side, "radar", gunSite - 130), "");
    step(s, catalog.radar.time + 1);
    assert.ok(visible(s, side, wall));
    assert.ok(s.events.some(e => e.type === "shot" && e.uid === cannon.uid));
    assert.ok(wall.hp < wall.maxHp);
  }
});
