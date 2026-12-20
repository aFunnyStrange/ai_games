const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { create, step, catalog, visible, playerView, WIDTH } = globalThis.Sim;
const tick = 1 / 30;

function battlefield() {
  const s = create({ ai: false, seed: 83 });
  s.units = [];
  for (const hq of s.teams) hq.cooldown = 999;
  return s;
}

// Set up stationary targets, then use the simulator's own aiming, flight and impact logic.
function place(s, id, side, x) {
  const d = catalog[id];
  const u = { uid: s.nextUid++, id, side, x, y: d.altitude, hp: d.hp, maxHp: d.hp,
    holding: !!d.flyby, guard: true, moving: false, cooldown: 999 };
  s.units.push(u);
  return u;
}

function fire(s, gun) {
  gun.holding = gun.guard = false;
  gun.cooldown = 0;
  step(s, tick);
  gun.cooldown = 999;
  const shot = s.events.find(e => e.type === "shot" && e.uid === gun.uid);
  assert.ok(shot, gun.id);
  assert.ok(!Object.hasOwn(shot, "surface"));
  return shot;
}

function impacts(s, shot) {
  // Stop on the first impact frame, including when more bombs follow this one.
  for (let i = 0; i < 40; i++) {
    step(s, tick);
    const hits = s.events.filter(e => e.type === "hit" && e.id === shot.id);
    if (!hits.length) continue;
    assert.ok(s.time >= shot.time + shot.duration - 1e-9);
    assert.ok(s.time < shot.time + shot.duration + tick + 1e-9);
    return hits;
  }
  assert.fail("No impact for " + shot.id);
}

test("automatic rounds label the actual target class, including elite units, aircraft and HQ", () => {
  for (const [id, surface] of [["prismTank", "armor"], ["pyro", "inf"], ["drone", "air"],
    ["airship", "air"], ["mine", "build"], ["base", "build"]]) {
    const s = battlefield();
    const target = id === "base" ? s.teams[0] : place(s, id, 0, 1320);
    const gun = place(s, "tower", 1, target.x + 150);
    const hits = impacts(s, fire(s, gun));
    assert.equal(hits.length, 1);
    assert.equal(hits[0].surface, surface, id);
    assert.equal(hits[0].automatic, true);
    const damage = Math.round(catalog.tower.damage * (catalog.tower[surface] || 1));
    assert.equal(target.maxHp - target.hp, damage);
    const view = playerView(s, 1);
    assert.equal(view.events.find(e => e.seq === hits[0].seq).surface, surface);
    assert.deepEqual(Object.keys(hits[0]).sort(),
      ["automatic", "id", "seq", "side", "surface", "time", "type", "uid", "x", "y"]);
  }
});

test("a lethal round has a surface, a second round reaching the corpse on the same tick does not", () => {
  const s = battlefield();
  const target = place(s, "rifle", 1, 1150);
  target.hp = 1;
  const first = place(s, "tower", 0, 980);
  const second = place(s, "tower", 0, 1050);
  first.cooldown = 0;
  const shot = fire(s, second);
  const hits = impacts(s, shot);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].surface, "inf");
  assert.ok(!Object.hasOwn(hits[1], "surface"));
  assert.equal(s.teams[0].kills, 1);
});

test("projectiles reaching a removed target or returning aircraft omit surface", () => {
  for (const id of ["tank", "fighter"]) {
    const s = battlefield();
    const target = place(s, id, 1, 1150);
    const shot = fire(s, place(s, "tower", 0, 1000));
    if (id === "fighter") {
      target.returning = true;
      target.returnAt = s.time + 3;
    } else target.hp = 0;
    const hits = impacts(s, shot);
    assert.equal(hits.length, 1);
    assert.ok(!Object.hasOwn(hits[0], "surface"));
    if (id === "fighter") assert.equal(target.hp, target.maxHp);
    else assert.ok(!s.units.includes(target));
  }
});

test("a penetrating round labels each original contact without adding a second explosion", () => {
  const s = battlefield();
  const gun = place(s, "rail", 0, 1000);
  const targets = ["tank", "heavy", "wall"].map((id, i) => place(s, id, 1, 1070 + i * 70));
  const aircraft = place(s, "heli", 1, 1140);
  const hits = impacts(s, fire(s, gun));
  assert.deepEqual(hits.map(e => e.uid), targets.map(u => u.uid));
  assert.deepEqual(hits.map(e => e.surface), ["armor", "inf", "build"]);
  assert.ok(targets.every(u => u.hp < u.maxHp));
  assert.equal(aircraft.hp, aircraft.maxHp);
});

test("the nearest hull under the blast center wins, even when the original target moved", () => {
  for (const side of [0, 1]) {
    const s = battlefield();
    const gun = place(s, "tank", side, side ? WIDTH - 1000 : 1000);
    const tank = place(s, "tank", 1 - side, side ? WIDTH - 1170 : 1170);
    const shot = fire(s, gun);
    tank.x += 15;
    const wall = place(s, "wall", 1 - side, shot.tx + 4);
    const aircraft = place(s, "drone", 1 - side, shot.tx);
    const hits = impacts(s, shot);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].surface, "build");
    assert.equal(hits[0].radius, catalog.tank.splash);
    assert.equal(hits[0].x, shot.tx);
    assert.ok(tank.hp < tank.maxHp && wall.hp < wall.maxHp);
    assert.equal(aircraft.hp, aircraft.maxHp);
  }
});

test("shells, area weapons and bombs distinguish contact at the hull edge from nearby splash", () => {
  for (const id of ["mortar", "tank", "acid", "bomber", "zeppelin"]) {
    for (const extra of [0, 1]) {
      const s = battlefield();
      const gun = place(s, id, 0, 1000);
      const target = place(s, "tank", 1, id === "zeppelin" ? 1080 : 1188);
      const shot = fire(s, gun);
      target.x = shot.tx + catalog.tank.width / 2 + extra;
      const hits = impacts(s, shot);
      assert.equal(hits.length, 1, id);
      assert.ok(target.hp < target.maxHp, id);
      if (!extra) assert.equal(hits[0].surface, "armor", id);
      else assert.ok(!Object.hasOwn(hits[0], "surface"), id);
    }
  }
});

test("an empty landing point keeps a single ground explosion when the intended vehicle escapes", () => {
  const s = battlefield();
  const target = place(s, "tank", 1, 1160);
  const shot = fire(s, place(s, "mortar", 0, 1000));
  target.x = shot.tx + catalog.mortar.splash + 1;
  const ally = place(s, "tank", 0, shot.tx);
  const hits = impacts(s, shot);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].x, shot.tx);
  assert.equal(hits[0].radius, catalog.mortar.splash);
  assert.ok(!Object.hasOwn(hits[0], "surface"));
  assert.equal(ally.hp, ally.maxHp);
  assert.equal(target.hp, target.maxHp);
});

test("a shell landing in fog does not disclose a target's material in the attacker's LAN snapshot", () => {
  const s = battlefield();
  const gun = place(s, "howitzer", 1, 1700);
  const spotter = place(s, "drone", 1, 1490);
  const target = place(s, "tank", 0, 1370);
  const shot = fire(s, gun);
  spotter.x = 2300;
  step(s, tick);
  assert.ok(!visible(s, 1, target));
  const [hit] = impacts(s, shot);
  assert.ok(target.hp < target.maxHp);
  assert.ok(!Object.hasOwn(hit, "surface"));
  step(s, .7);
  const view = playerView(s, 1);
  assert.ok(!view.units.some(u => u.uid === target.uid));
  const event = view.events.find(e => e.seq === hit.seq);
  assert.ok(event && !Object.hasOwn(event, "surface"));
});
