const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { create, command, step, catalog, visible, eventVisible, playerView, sight, updateVision,
  WIDTH, MAX_ARMY } = globalThis.Sim;
const { SQUAD } = globalThis.Tactics;

const match = () => create({ sandbox: true, ai: false, seed: 27 });
const squad = (s, side) => s.units.filter(u => u.side === side);
const world = (side, x) => side ? WIDTH - x : x;
const ids = group => group.map(u => u.uid);
const move = (s, side, group, position) =>
  command(s, side, { type: "move", ids: ids(group), position });
const attack = (s, side, group, target) =>
  command(s, side, { type: "attack", ids: group && ids(group), target });

function produce(s, side, id) {
  assert.equal(command(s, side, { type: "buy", id }), "");
  step(s, catalog[id].time);
  const unit = s.units.at(-1);
  assert.equal(unit.id, id);
  return unit;
}

test("moving a selection preserves front-to-back spacing, stops on guard and can reverse", () => {
  const s = match();
  const [tank, a, b] = squad(s, 0);
  const reserve = b.x;
  assert.equal(move(s, 0, [a, tank], 850), "");
  assert.ok(tank.destination < a.destination);
  assert.ok(a.destination - tank.destination >= (catalog.tank.width + catalog.rifle.width) / 2);
  const goals = [tank.destination, a.destination];
  const start = tank.x;
  step(s, 1);
  assert.ok(tank.x > start && tank.x < goals[0]);
  assert.equal(tank.moving, true);
  step(s, 12);
  assert.deepEqual([tank.x, a.x], goals);
  for (const u of [tank, a]) {
    assert.ok(u.guard && !u.moving && !u.holding);
    assert.equal(u.destination, undefined);
  }
  assert.ok(b.holding && b.x === reserve);
  assert.equal(move(s, 0, [tank], 300), "");
  step(s, 15);
  assert.equal(tank.x, 300);
  assert.ok(tank.guard);
  assert.equal(a.x, goals[1]);
  assert.equal(attack(s, 0, [tank]), "");
  step(s, 1);
  assert.ok(!tank.guard && tank.moving && tank.x > 300);
  assert.ok(a.guard && b.holding);
});

test("local orders mirror the two armies at either map edge and in transit", () => {
  const s = match();
  const left = squad(s, 0), right = squad(s, 1);
  for (const position of [0, WIDTH, 870]) {
    assert.equal(move(s, 0, left, position), "");
    assert.equal(move(s, 1, [...right].reverse(), position), "");
    left.forEach((u, i) => {
      const half = catalog[u.id].width / 2;
      assert.ok(u.destination >= half && u.destination <= WIDTH - half);
      assert.equal(u.destination + right[i].destination, WIDTH);
    });
  }
  step(s, 3);
  left.forEach((u, i) => assert.ok(Math.abs(u.x + right[i].x - WIDTH) < 1e-8));
  step(s, 10);
  left.forEach((u, i) => {
    assert.equal(u.x + right[i].x, WIDTH);
    assert.ok(u.guard && right[i].guard);
  });
});

test("full attack cancels individual orders and awards deployment energy once per reserve", () => {
  const s = match();
  const troops = squad(s, 0);
  const [tank, rifle] = troops;
  const team = s.teams[0];
  assert.equal(move(s, 0, [tank, tank], tank.x), "");
  step(s, 1 / 30);
  assert.ok(tank.guard);
  assert.equal(move(s, 0, [rifle], 800), "");
  assert.equal(team.energy, 14);
  assert.equal(attack(s, 0), "");
  assert.equal(team.energy, 21);
  assert.ok(troops.every(u => !u.holding && !u.guard && u.destination === undefined));
  assert.ok(attack(s, 0));
  for (let i = 0; i < 5; i++) {
    assert.equal(move(s, 0, troops, 700), "");
    assert.equal(attack(s, 0, troops), "");
  }
  assert.equal(team.energy, 21);
  assert.equal(s.teams[1].energy, 0);
  assert.ok(squad(s, 1).every(u => u.holding));
  s.teams[1].energy = 98;
  assert.equal(attack(s, 1), "");
  assert.equal(s.teams[1].energy, 100);
});

test("invalid selection, destination and focus requests do not change match state", () => {
  const s = match();
  const tower = produce(s, 0, "tower");
  const [own] = squad(s, 0), [enemy] = squad(s, 1);
  const valid = [own.uid];
  const before = structuredClone(s);
  for (const selection of [null, [], {}, own.uid, ["1"], [1.2], [NaN], [Infinity],
    [Number.MAX_SAFE_INTEGER + 1], [9999], [tower.uid], [enemy.uid], Array(MAX_ARMY + 1).fill(own.uid)]) {
    for (const type of ["move", "attack"]) {
      assert.ok(command(s, 0, { type, position: 880, ids: selection }));
    }
  }
  assert.ok(command(s, 0, { type: "move", position: 400 }));
  for (const position of [-1, WIDTH + 1, "600", [600], NaN, Infinity, undefined, null]) {
    assert.ok(command(s, 0, { type: "move", ids: valid, position }));
  }
  for (const target of [own.uid, enemy.uid, null, "1", 9999]) {
    assert.ok(command(s, 0, { type: "attack", ids: valid, target }));
    assert.ok(command(s, 0, { type: "move", ids: valid, position: 600, target }));
  }
  assert.deepEqual(s, before);
});

test("high-speed aircraft can launch but cannot be parked or recalled mid-turnaround", () => {
  const s = match();
  const fighter = produce(s, 1, "fighter");
  const energy = s.teams[1].energy;
  assert.ok(move(s, 1, [fighter], 900));
  assert.ok(fighter.holding);
  assert.equal(attack(s, 1, [fighter]), "");
  assert.equal(s.teams[1].energy, energy + 7);
  step(s, 1);
  assert.ok(fighter.moving);
  // Isolate the aircraft's sight from the four-second reveal of defending guns.
  for (const u of [s.teams[0], ...squad(s, 0)]) u.cooldown = 10;
  fighter.x = 1;
  updateVision(s);
  assert.ok(visible(s, 1, s.teams[0]));
  step(s, 1 / 30);
  assert.ok(fighter.returning);
  assert.ok(attack(s, 1, [fighter]));
  assert.ok(!playerView(s, 0).units.some(u => u.uid === fighter.uid));
  assert.ok(playerView(s, 1).units.some(u => u.uid === fighter.uid));
  assert.ok(!visible(s, 1, s.teams[0]));
});

test("detection radii cover every unit independently of weapon range", () => {
  for (const d of Object.values(catalog)) {
    assert.ok(Number.isFinite(d.sight) && d.sight > 0, d.id);
    assert.equal(sight({ id: d.id }), d.sight, d.id);
  }
  for (const [id, expected] of Object.entries({
    base: 390, scout: 460, drone: 410, mortarCrew: 190, howitzer: 225, radar: 590, tank: 255,
  })) assert.equal(sight({ id }), expected, id);
  for (const id of ["howitzer", "mortarCrew"]) assert.ok(catalog[id].range > sight({ id }));
});

test("the initial sight bands include the base and reserves before the first tick", () => {
  const s = match();
  for (const side of [0, 1]) {
    const team = s.teams[side];
    const expected = Math.max(...[team, ...squad(s, side)].map(u => world(side, u.x) + sight(u)));
    assert.deepEqual(team.sightBands, [{ left: 0, right: expected }]);
    assert.equal(team.vision, expected);
    assert.ok(!visible(s, side, s.teams[1 - side]));
  }
});

for(const side of [0,1])test("HQ scouts through the last defense even after its guns fall on side "+side,()=>{
  for(const attacker of [undefined,1-side]){
    const s=create({ai:false,attacker});
    const last=s.units.find(u=>u.side===side && u.line===3);
    const contact={uid:s.nextUid++,id:"drone",hp:50,maxHp:50,side:1-side,x:world(side,720),y:130};
    const hidden={...contact,uid:s.nextUid++,x:world(side,2600)};
    s.units.push(contact,hidden);
    updateVision(s);
    assert.ok(visible(s,side,contact));
    assert.ok(!visible(s,side,hidden));
    assert.ok(!visible(s,1-side,last));
    const projected=playerView(s,side);
    assert.ok(projected.units.some(u=>u.uid===contact.uid));
    assert.ok(!projected.units.some(u=>u.uid===hidden.uid));
    s.units=s.units.filter(u=>u.side!==side || u.line!==3 || u===last);
    updateVision(s);
    assert.ok(visible(s,side,contact));
    last.hp=0;
    updateVision(s);
    assert.ok(visible(s,side,contact));
    assert.equal(sight(s.teams[side])+95,Sim.LINES[2]);
    assert.ok(!visible(s,side,hidden));
    const guard={...contact,uid:s.nextUid++,side};
    s.units.push(guard);
    s.units=s.units.filter(u=>u!==contact);
    updateVision(s);
    assert.equal(Sim.keepEdge(playerView(s,1-side),side),Sim.LINES[2]);
    assert.ok(!playerView(s,1-side).units.some(u=>u.uid===guard.uid));
  }
});

test("a moving aircraft scouts locally and the fog closes behind it", () => {
  const s = match();
  const team = s.teams[0];
  const home = team.vision;
  const drone = produce(s, 0, "drone");
  assert.equal(move(s, 0, [drone], 1500), "");
  step(s, 13);
  assert.ok(drone.guard && drone.x === 1500);
  assert.deepEqual(team.sightBands, [{ left: 0, right: home }, { left: 1090, right: 1910 }]);
  assert.equal(team.vision, home);
  assert.equal(move(s, 0, [drone], 450), "");
  step(s, 12);
  assert.ok(drone.guard && drone.x === 450);
  assert.deepEqual(team.sightBands, [{ left: 0, right: Math.max(home, 860) }]);
});

for (const side of [0, 1]) {
  test(`side ${side}: sight bands merge at a touching edge and split when the link is lost`, () => {
    const s = match(), team = s.teams[side];
    const [tank] = squad(s, side);
    s.units = [tank];
    const baseEdge = world(side, team.x) + sight(team);
    tank.x = world(side, baseEdge + sight(tank));
    updateVision(s);
    assert.deepEqual(team.sightBands, [{ left: 0, right: baseEdge + 2 * sight(tank) }]);
    assert.equal(team.vision, team.sightBands[0].right);
    tank.x = world(side, WIDTH - 60);
    updateVision(s);
    assert.deepEqual(team.sightBands, [
      { left: 0, right: baseEdge }, { left: WIDTH - 60 - sight(tank), right: WIDTH },
    ]);
    assert.equal(team.vision, baseEdge);
    assert.ok(visible(s, side, s.teams[1 - side]));
    tank.hp = 0;
    updateVision(s);
    assert.deepEqual(team.sightBands, [{ left: 0, right: baseEdge }]);
    assert.ok(!visible(s, side, s.teams[1 - side]));
  });

  test(`side ${side}: a remote scout does not expose enemies, events or orders in the intervening gap`, () => {
    const s = match(), drone = produce(s, side, "drone");
    const [gap, contact, beyond] = squad(s, 1 - side);
    const [tank] = squad(s, side);
    drone.x = world(side, 1600);
    gap.x = world(side, 1030);
    contact.x = world(side, 1190);
    beyond.x = world(side, 2011);
    updateVision(s);
    assert.ok(visible(s, side, contact));
    for (const u of [gap, beyond]) {
      assert.ok(!visible(s, side, u));
      assert.ok(!eventVisible(s, side, { ...u, type: "spawn" }));
      assert.ok(attack(s, side, [tank], u.uid));
    }
    assert.equal(attack(s, side, [tank], contact.uid), "");
    const view = playerView(s, side);
    assert.deepEqual(view.teams[side].sightBands, s.teams[side].sightBands);
    assert.deepEqual(ids(squad(view, 1 - side)), [contact.uid]);
    assert.ok(!("sightBands" in view.teams[1 - side]));
    drone.x = world(side, 510);
    updateVision(s);
    assert.ok(!visible(s, side, contact));
    assert.equal(tank.focusUid, undefined);
  });

  test(`side ${side}: focus targets the requested contact, can change during attack and clears in fog`, () => {
    const s = match();
    const [tank, rifle] = squad(s, side);
    const [near, far] = squad(s, 1 - side);
    near.x = world(side, 1090);
    far.x = world(side, 1180);
    updateVision(s);
    assert.ok(attack(s, side, [tank], far.uid));
    tank.x = world(side, 1000);
    updateVision(s);
    assert.equal(attack(s, side, [tank]), "");
    step(s, 1 / 30);
    assert.ok(visible(s, side, far));
    assert.equal(attack(s, side, [tank], far.uid), "");
    assert.equal(tank.focusUid, far.uid);
    assert.ok(rifle.holding && !rifle.focusUid);
    step(s, .3);
    const shot = s.events.find(e => e.type === "shot" && e.uid === tank.uid);
    assert.equal(shot.tx, far.x);
    assert.equal(attack(s, side), "");
    assert.ok(squad(s, side).every(u => !u.focusUid && !u.holding));
    assert.equal(attack(s, side, undefined, near.uid), "");
    assert.ok(squad(s, side).every(u => u.focusUid === near.uid));
    assert.equal(move(s, side, [tank], 850), "");
    assert.equal(tank.focusUid, undefined);
    // Withdraw the contact and let the four-second combat reveal expire.
    near.x = world(side, WIDTH - 520);
    updateVision(s);
    step(s, 5);
    assert.ok(!visible(s, side, near));
    assert.ok(squad(s, side).every(u => u.focusUid === undefined));
    assert.ok(attack(s, side, [rifle], near.uid));
  });

  test(`side ${side}: rear guns require a spotter, then reveal the line to the closest sight band for 4s`, () => {
    const s = match();
    const gun = produce(s, 1 - side, "howitzer");
    const scout = produce(s, 1 - side, "scout");
    const [tank] = squad(s, side);
    const [, middle, rear] = squad(s, 1 - side);
    tank.x = world(side, 1400);
    gun.x = world(side, 1750);
    middle.x = world(side, 1690);
    rear.x = world(side, 1940);
    middle.cooldown = 20;
    // The unit in front of the gun must not itself be a spotter in this setup.
    assert.ok(sight(middle) < 290);
    assert.equal(move(s, side, [tank], 1400), "");
    assert.equal(move(s, 1 - side, [gun], WIDTH - 1750), "");
    updateVision(s);
    assert.ok(!visible(s, 1 - side, tank));
    assert.ok(Math.abs(gun.x - tank.x) < catalog.howitzer.range);
    step(s, 1);
    assert.ok(!s.events.some(e => e.type === "shot" && e.uid === gun.uid));
    const before = s.teams[side].vision;
    assert.ok(!visible(s, side, gun) && !visible(s, side, middle));
    scout.x = world(side, 1820);
    assert.equal(move(s, 1 - side, [scout], WIDTH - 1820), "");
    updateVision(s);
    assert.ok(visible(s, 1 - side, tank));
    step(s, 1 / 30);
    const shot = s.events.find(e => e.type === "shot" && e.uid === gun.uid);
    assert.ok(shot && eventVisible(s, side, shot));
    assert.ok(visible(s, side, gun) && visible(s, side, middle));
    assert.ok(!visible(s, side, rear));
    assert.equal(s.teams[side].vision, before);
    const exposed = ids(playerView(s, side).units);
    assert.ok(exposed.includes(gun.uid) && exposed.includes(middle.uid) && !exposed.includes(rear.uid));
    gun.cooldown = 20;
    // Recall the tank after impact. Chasing the gun would bring it into direct sight.
    step(s, 1);
    assert.ok(tank.counterUid === gun.uid && Math.abs(tank.x - gun.x) < 350);
    assert.equal(move(s, side, [tank], 1400), "");
    step(s, 2.9);
    assert.ok(visible(s, side, gun));
    step(s, .2);
    assert.ok(!visible(s, side, gun) && !visible(s, side, middle));
    assert.equal(s.teams[side].vision, before);
  });

  test(`side ${side}: an impact exposes the victim for 0.6s without granting lasting fire control`, () => {
    const s = match(), gun = produce(s, side, "howitzer");
    const scout = produce(s, side, "scout");
    const [victim] = squad(s, 1 - side);
    gun.x = world(side, 1170);
    victim.x = world(side, 1510);
    scout.x = world(side, 1090);
    assert.equal(move(s, side, [gun], 1170), "");
    updateVision(s);
    step(s, 1 / 30);
    const shot = s.events.find(e => e.type === "shot" && e.uid === gun.uid);
    assert.ok(shot);
    s.units = s.units.filter(u => u !== scout);
    updateVision(s);
    assert.ok(!visible(s, side, victim));
    step(s, Math.ceil(shot.duration * 30) / 30);
    const hp = victim.hp;
    assert.ok(hp < victim.maxHp && hp > 0);
    assert.ok(visible(s, side, victim));
    // The test measures hit reveal in isolation from retaliation and its muzzle flash.
    assert.equal(victim.counterUid, gun.uid);
    assert.equal(move(s, 1 - side, [victim], WIDTH - 1510), "");
    step(s, 17 / 30);
    assert.ok(visible(s, side, victim));
    step(s, 2 / 30);
    assert.ok(!visible(s, side, victim));
    step(s, catalog.howitzer.reload + 1);
    assert.equal(victim.hp, hp);
  });

  test(`side ${side}: player snapshot excludes enemy reserves, production, skill state and hidden events`, () => {
    const s = match();
    const theirs = 1 - side;
    const mine = produce(s, theirs, "mine");
    assert.equal(command(s, theirs, { type: "buy", id: "sniper" }), "");
    assert.equal(command(s, theirs, { type: "buy", id: "medic" }), "");
    assert.equal(command(s, side, { type: "buy", id: "tank" }), "");
    // A complete squad and its spawn events must be hidden along with the next order.
    step(s, catalog.sniper.time);
    const snipers = squad(s, theirs).filter(u => u.id === "sniper");
    assert.equal(snipers.length, catalog.sniper.squad);
    assert.ok(snipers.every(u => u.holding && s.events.some(e => e.type === "spawn" && e.uid === u.uid)));
    assert.equal(s.teams[theirs].queue[0].id, "medic");
    s.teams[theirs].energy = 100;
    assert.equal(command(s, theirs, { type: "skill", id: "drop" }), "");
    assert.deepEqual(s.teams[theirs].drop.units.map(u => u.id), SQUAD);
    assert.ok(s.events.some(e => e.uid === mine.uid && e.type === "income"));
    assert.ok(s.events.every(e => e.side !== theirs || !eventVisible(s, side, e)));
    const before = structuredClone(s);
    const view = JSON.parse(JSON.stringify(playerView(s, side)));
    assert.deepEqual(s, before);
    assert.deepEqual(ids(view.units), ids(squad(s, side)));
    assert.ok(view.events.every(e => e.side !== theirs));
    assert.equal(view.teams[side].queue[0].id, "tank");
    assert.equal(view.teams[side].gold, s.teams[side].gold);
    assert.equal(view.teams[theirs].hp, s.teams[theirs].hp);
    assert.deepEqual(view.teams[theirs].queue, []);
    assert.ok(!view.teams[theirs].gold && !view.teams[theirs].drop);
    for (const key of ["energy", "income", "skillReadyAt", "buyReady", "vision", "sightBands"]) {
      assert.ok(!(key in view.teams[theirs]));
    }
    for (const key of ["shots", "ai", "seed", "supplyPlan", "nextUid"]) assert.ok(!(key in view));
  });

  test(`side ${side}: partial sightings show only visible parachutes and hide enemy move orders`, () => {
    const s = match(), theirs = 1 - side;
    const [unit] = squad(s, theirs);
    const team = s.teams[theirs];
    team.energy = 100;
    assert.equal(command(s, theirs, { type: "skill", id: "drop" }), "");
    const falling = [...team.drop.units].sort((a, b) => world(side, a.x) - world(side, b.x));
    const [observer] = squad(s, side);
    observer.x = world(side, world(side, falling[1].x) - sight(observer));
    unit.x = observer.x;
    updateVision(s);
    assert.equal(move(s, theirs, [unit], 400), "");
    assert.ok(unit.destination !== undefined);
    const view = playerView(s, side);
    const seen = view.units.find(u => u.uid === unit.uid);
    assert.equal(seen.x, unit.x);
    assert.equal(seen.destination, undefined);
    assert.equal(playerView(s, theirs).units.find(u => u.uid === unit.uid).destination, unit.destination);
    const drop = view.teams[theirs].drop;
    assert.equal(drop.units.length, 2);
    assert.deepEqual(ids(drop.units).sort(), ids(falling.slice(0, 2)).sort());
    assert.deepEqual(team.drop.units.map(u => u.id), SQUAD);
    const own = playerView(s, theirs);
    assert.deepEqual(own.teams[theirs].drop.units.map(u => u.id), SQUAD);
    assert.ok(![view, own].some(v => v.units.some(u => falling.some(f => f.uid === u.uid))),
      "A parachute was also listed among deployed troops");
  });
}
