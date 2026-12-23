const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const { create, step, command, catalog, armyCount, WIDTH } = globalThis.Sim;
const fps = 30;
const local = (side, x) => side ? WIDTH - x : x;

function range() {
  const s = create({ sandbox: true, ai: false, seed: 41 });
  s.units = [];
  for (const team of s.teams) team.cooldown = 999;
  return s;
}

// Fixtures stand still and hold fire unless the test explicitly arms them.
function place(s, id, side, x, cooldown = 999) {
  const d = catalog[id];
  const u = {
    uid: s.nextUid++, id, side, x, y: d.altitude, hp: d.hp, maxHp: d.hp,
    holding: false, guard: true, moving: false, cooldown,
  };
  s.units.push(u);
  return u;
}

// The network event history expires in 1.5 s. Collect unique events across full reloads.
function trace(s, ticks) {
  const events = [];
  for (let i = 0; i < ticks; i++) {
    const previous = s.seq;
    step(s, 1 / fps);
    for (const e of s.events) if (e.seq > previous) events.push(e);
  }
  return events;
}

function recruit(id, side = 0) {
  const s = range();
  assert.equal(command(s, side, { type: "buy", id }), "");
  step(s, catalog[id].time);
  const squad = [...s.units];
  assert.equal(squad.length, catalog[id].squad);
  assert.equal(new Set(squad.map(u => u.uid)).size, squad.length);
  assert.ok(squad.every(u => u.holding && u.id === id && u.squadId === squad[0].squadId));
  assert.equal(armyCount(s, side), 1);
  const energy = s.teams[side].energy;
  for (const member of squad) {
    assert.equal(command(s, side, { type: "attack", ids: [member.uid] }), "");
    assert.equal(s.teams[side].energy, energy + 7, "a deployment awards energy only once per squad");
  }
  assert.ok(squad.every(u => !u.holding));
  for (const [i, u] of squad.entries()) {
    u.guard = true;
    u.x = local(side, 1000 + 64 * i / (squad.length - 1));
  }
  return { s, squad };
}

test("line, support and specialist squads have separate full strengths", () => {
  for (const [size, ids] of [[5,["rifle","smg"]],[4,["rocket","heavy"]],
    [3,["sniper","medic","mortarCrew","sapper","psychic","pyro","grenadier","hunter"]]]) {
    for (const id of ids) assert.equal(catalog[id].squad, size);
  }
});

for (const d of Object.values(catalog).filter(d => d.kind === "inf" && d.damage && !d.suicide)) {
  test(d.id + " squad fires from independent weapons with separate clocks and health", () => {
    const { s, squad } = recruit(d.id);
    const target = place(s, "tank", 1, 1108);
    const shots = trace(s, 16 + 3 * (d.squad - 3)).filter(e => e.type === "shot" && e.id === d.id);
    const first = squad.map(u => shots.find(e => e.uid === u.uid));
    assert.ok(first.every(Boolean), "every soldier must fire");
    assert.equal(new Set(first.map(e => e.time)).size, d.squad, "initial shots should be staggered");
    for (const [i, shot] of first.entries()) {
      assert.equal(shot.x, squad[i].x + d.width * d.offset);
      assert.equal(shot.y, d.muzzle);
      if (d.effect !== "flame") assert.equal(shot.tx, target.x);
    }
    assert.ok(squad.every(u => u.hp === d.hp));
    // An enemy rifle hits the closest soldier. The others retain full HP.
    place(s, "rifle", 1, 1100, 0);
    step(s, .2);
    assert.deepEqual(squad.map(u => u.hp), [...Array(d.squad - 1).fill(d.hp), d.hp - Math.round(catalog.rifle.damage*(d.id==="engineer"?.7:1))]);
  });
}

test("each medic treats patients independently instead of firing", () => {
  const { s, squad } = recruit("medic");
  const patient = place(s, "heavy", 0, 1100);
  patient.hp = 1;
  const actions = trace(s, 16);
  assert.ok(!actions.some(e => e.type === "shot"));
  assert.deepEqual(actions.filter(e => e.type === "heal").map(e => e.uid), squad.map(u => u.uid));
  assert.equal(patient.hp, 1 + 3 * catalog.medic.heal);
});

test("each mortar casualty removes that gunner's next shell and the last one releases the slot", () => {
  for (const side of [0, 1]) {
    const { s, squad } = recruit("mortarCrew", side);
    squad.forEach((u, i) => { u.x = local(side, 1000 + 48 * i); });
    const sniper = place(s, "sniper", 1 - side, local(side, 1180));
    sniper.hp = sniper.maxHp = 5000;
    const foe = s.teams[1 - side];
    const volley = events => events.filter(e => e.type === "shot" && e.id === "mortarCrew");
    let shots = volley(trace(s, 18));
    assert.deepEqual(shots.map(e => e.uid), squad.map(u => u.uid));
    assert.ok(shots.every(e => e.arc > 0));
    for (let remaining = 2; remaining >= 0; remaining--) {
      const lost = squad[remaining];
      // Keep the casualty order explicit even after the sniper is hit by a mortar.
      assert.equal(command(s, 1 - side, {type:"attack", ids:[sniper.uid], target:lost.uid}), "");
      sniper.cooldown = 0;
      const firstTick = trace(s, 1);
      sniper.cooldown = 999;
      const cycle = firstTick.concat(trace(s, Math.round(catalog.mortarCrew.reload * fps) - 1));
      const deaths = cycle.filter(e => e.type === "death");
      assert.deepEqual(deaths.map(e => e.uid), [lost.uid]);
      assert.ok(lost.hp <= 0);
      shots = volley(cycle);
      assert.deepEqual(shots.map(e => e.uid), squad.slice(0, remaining).map(u => u.uid));
      assert.equal(s.shots.filter(p => p.id === "mortarCrew").length, remaining);
      assert.equal(armyCount(s, side), remaining ? 1 : 0);
      assert.equal(foe.kills, 3 - remaining);
      assert.equal(foe.energy - Math.floor(s.time) - foe.stats.dealtEnergy - foe.stats.hurtEnergy, remaining ? 0 : 4);
    }
  }
});

test("destroying the entire rifle squad in one explosion awards one elimination bonus", () => {
  const { s, squad } = recruit("rifle");
  for (const u of squad) u.cooldown = 999;
  place(s, "medic", 1, 1160);
  place(s, "howitzer", 1, 1240, 0);
  const events = trace(s, fps);
  assert.equal(events.filter(e => e.type === "hit").length, 1);
  assert.deepEqual(events.filter(e => e.type === "death").map(e => e.uid), squad.map(u => u.uid));
  assert.equal(s.teams[1].kills, squad.length);
  assert.equal(s.teams[1].stats.dealtEnergy, 2);
  assert.equal(s.teams[1].energy - Math.floor(s.time), 4 + 2);
  assert.equal(armyCount(s, 0), 0);
});

test("the entire mortar squad needs a spotter to engage beyond its own sight", () => {
  const { s, squad } = recruit("mortarCrew");
  const target = place(s, "wall", 1, 1320);
  for (const u of squad) {
    const gap = target.x - u.x;
    assert.ok(gap > catalog.mortarCrew.sight && gap < catalog.mortarCrew.range);
  }
  assert.ok(!trace(s, fps).some(e => e.type === "shot"));
  place(s, "medic", 0, 1220);
  const shots = trace(s, 4).filter(e => e.type === "shot");
  assert.deepEqual(shots.map(e => e.uid), squad.map(u => u.uid));
  assert.ok(shots.every(e => e.tx === target.x && e.arc > 0));
});

test("tank guns fire on a direct line while mortar, howitzer and rocket rounds arc over the ground", () => {
  for (const side of [0, 1]) {
    const straight = ["tank", "behemoth", "apocalypse", "cannon"];
    const indirect = ["mortarCrew", "mortar", "howitzer", "grenadier", "volley", "battery"];
    for (const id of [...straight, ...indirect]) {
      const s = range();
      const gun = place(s, id, side, local(side, 990));
      const target = place(s, "tank", 1 - side, local(side, 1150));
      place(s, "medic", side, local(side, 1120));
      step(s, 1 / fps);
      gun.cooldown = 0;
      const shot = trace(s, 1).find(e => e.type === "shot" && e.uid === gun.uid);
      assert.ok(shot, id);
      assert.equal(shot.tx, target.x);
      assert.equal(s.shots[0].x, shot.tx);
      assert.equal(s.shots[0].y, shot.ty);
      if (straight.includes(id)) {
        assert.equal(shot.arc ?? 0, 0, id);
        assert.ok(shot.ty > 0 && shot.ty <= shot.y && shot.duration < .35, id);
      } else {
        assert.ok(shot.arc > 40 && shot.ty <= 6 && shot.duration > .39, id);
      }
    }
  }
});

test("one tank blast damages structures from 100% to 25% at the edge and spares air and allies", () => {
  for (const side of [0, 1]) {
    const s = range();
    const d = catalog.tank;
    const center = 1170;
    const x = fraction => local(side, center + fraction * d.splash);
    const gun = place(s, "tank", side, local(side, 1000));
    const walls = [0, .2, .6, 1, 1.01].map(r => place(s, "wall", 1 - side, x(r)));
    const armor = place(s, "tank", 1 - side, x(0));
    const foot = place(s, "rifle", 1 - side, x(1));
    const safe = [place(s, "rifle", side, x(0)), place(s, "wall", side, x(.1)),
      place(s, "heli", 1 - side, x(0)), place(s, "drone", side, x(.1))];
    step(s, 1 / fps);
    gun.cooldown = 0;
    step(s, 1 / fps);
    assert.equal(s.shots.length, 1);
    assert.ok(walls.every(w => w.hp === w.maxHp));
    const hits = trace(s, 12).filter(e => e.type === "hit");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].radius, d.splash);
    assert.equal(hits[0].x, x(0));
    assert.deepEqual(walls.map(w => w.maxHp - w.hp),
      [1, 1, .625, .25, 0].map(f => Math.round(d.damage * f)));
    assert.equal(armor.maxHp - armor.hp, Math.round(d.damage * 1.25));
    assert.equal(foot.maxHp - foot.hp, Math.round(d.damage * .25));
    assert.ok(safe.every(u => u.hp === u.maxHp));
  }
});

test("the headquarters takes blast damage when a neighboring structure is shelled", () => {
  const s = range();
  const hq = s.teams[1];
  const wall = place(s, "wall", 1, hq.x - catalog.tank.splash);
  const tank = place(s, "tank", 0, wall.x - 170);
  step(s, 1 / fps);
  tank.cooldown = 0;
  step(s, .5);
  assert.equal(wall.maxHp - wall.hp, catalog.tank.damage);
  assert.equal(hq.maxHp - hq.hp, Math.round(catalog.tank.damage * .25));
});

test("a mortar leads a moving target but explodes at the fixed landing point after a reversal or death", () => {
  for (const reverse of [true, false]) {
    const s = range();
    const gun = place(s, "mortarCrew", 0, 900);
    const spotter = place(s, "medic", 0, 1140);
    const target = place(s, "scout", 1, 1180);
    const move = x => command(s, 1, { type: "move", position: WIDTH - x, ids: [target.uid] });
    assert.equal(move(950), "");
    step(s, 1 / fps);
    const initialX = target.x;
    gun.cooldown = 0;
    const shot = trace(s, 1).find(e => e.type === "shot" && e.uid === gun.uid);
    assert.ok(shot.arc > 60 && shot.tx < initialX);
    assert.ok(Math.abs(initialX - shot.tx - catalog.scout.speed * shot.duration) < 1e-6);
    if (reverse) assert.equal(move(1600), "");
    else target.hp = 0;
    const replacement = place(s, "wall", 1, shot.tx);
    const hit = trace(s, fps).find(e => e.type === "hit" && e.id === gun.id);
    assert.equal(hit.x, shot.tx);
    assert.equal(hit.y, shot.ty);
    assert.equal(replacement.maxHp - replacement.hp, Math.round(catalog.mortarCrew.damage * catalog.mortarCrew.build));
    assert.equal(spotter.hp, spotter.maxHp);
    if (reverse) assert.equal(target.hp, target.maxHp);
    else assert.ok(!s.units.includes(target));
  }
});

test("haste raises actual automatic fire throughout eight seconds, then returns to baseline", () => {
  function fireRate(id, boosted) {
    const s = range();
    const gun = place(s, id, 0, 1100, catalog[id].reload);
    const wall = place(s, "wall", 1, 1190);
    wall.hp = wall.maxHp = 20000;
    s.teams[0].energy = 100;
    if (boosted) assert.equal(command(s, 0, { type: "skill", id: "haste" }), "");
    return Array.from({ length: 16 }, () => trace(s, fps)
      .filter(e => e.type === "shot" && e.uid === gun.uid).length);
  }
  const sum = values => values.reduce((a, b) => a + b, 0);
  for (const id of ["smg", "heavy", "flak", "gunship"]) {
    const normal = fireRate(id, false);
    const boosted = fireRate(id, true);
    assert.ok(normal.every(n => n > 0), id);
    assert.ok(boosted.slice(0, 8).every((n, i) => n > normal[i]), id);
    assert.ok(Math.abs(sum(boosted.slice(0, 8)) - sum(normal.slice(0, 8)) * 1.35) <= 2, id);
    assert.ok(Math.abs(sum(boosted.slice(8)) - sum(normal.slice(8))) <= 1, id);
  }
});
