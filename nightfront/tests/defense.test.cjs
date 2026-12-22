const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const { catalog, command, create, step, updateVision, visible, WIDTH, SCREEN } = globalThis.Sim;
const match = () => create({ sandbox: true, ai: false, seed: 43 });
const mirror = (side, x) => side ? WIDTH - x : x;
const distance = u => mirror(u.side, u.x);
const move = (s, u, position) => command(s, u.side, { type: "move", ids: [u.uid], position });
const attack = (s, u, target) => command(s, u.side, { type: "attack", ids: [u.uid], target });
const frame = 1 / 30;

function until(s, seconds, done, message) {
  for (let i = 0; i < seconds * 30 && !done(); i++) step(s, frame);
  assert.ok(done(), message);
}

function recruit(s, side, id) {
  const previous = new Set(s.units);
  assert.equal(command(s, side, { type: "buy", id }), "");
  step(s, catalog[id].time);
  const fresh = s.units.filter(u => !previous.has(u) && u.side === side && u.id === id);
  assert.equal(fresh.length, catalog[id].squad || 1);
  return fresh;
}

// Isolate the defender, but leave aiming, damage, visibility and movement to the simulation.
function loneTank(s, side) {
  const tank = s.units.find(u => u.side === side && u.id === "tank");
  s.units = [tank];
  updateVision(s);
  return tank;
}

function opponent(s, defender, id, ahead) {
  const d = catalog[id];
  const x = mirror(defender.side, distance(defender) + ahead);
  const u = { uid: s.nextUid++, side: 1 - defender.side, id, x, y: d.altitude,
    hp: d.hp, maxHp: d.hp, cooldown: 0, holding: false, guard: true, moving: false };
  if (!d.speed) u.slot = distance(u);
  s.units.push(u);
  updateVision(s);
  return u;
}

for (const side of [0, 1]) {
  test("side " + side + " spreads reinforcements along the changing front without deploying reserves", () => {
    const s = match();
    const team = s.teams[side];
    const opening = s.units.filter(u => u.side === side);
    const start = opening.map(u => u.x);
    assert.equal(opening.length, 3);
    step(s, 24);
    assert.deepEqual(opening.map(u => u.x), start);
    const squad = recruit(s, side, "rifle");
    const spawn = squad.map(distance);
    const edge = team.buildEdge;
    const [tank] = recruit(s, side, "tank");
    const [drone] = recruit(s, side, "drone");
    const troops = [...squad, tank, drone];
    const jets = ["fighter", "bomber"].flatMap(id => recruit(s, side, id));
    const runway = jets.map(u => u.x);
    step(s, 10);
    const idle = match();
    step(idle, s.time);
    assert.equal(team.energy, idle.teams[side].energy, "automatic defense grants no deployment energy");
    assert.deepEqual(opening.map(u => u.x), start);
    assert.ok(opening.every(u => u.holding));
    assert.equal(team.buildEdge, edge);
    assert.ok(squad.every((u, i) => distance(u) > spawn[i]));
    const line = troops.map(distance);
    assert.ok(Math.max(...line) > edge - 200);
    assert.ok(Math.max(...squad.map(distance)) - Math.min(...squad.map(distance)) >= catalog.rifle.width);
    for (const u of troops) {
      assert.ok(u.holding && !u.moving && Number.isFinite(u.post));
      assert.equal(u.x, u.post);
      assert.ok(distance(u) <= edge);
    }
    step(s, 3);
    assert.deepEqual(troops.map(distance), line);
    const leader = opening.find(u => u.id === "tank");
    const destination = edge + 400;
    assert.equal(move(s, leader, destination), "");
    for (let i = 0; i < 25; i++) {
      step(s, 1);
      assert.ok(troops.every(u => u.holding && distance(u) <= team.buildEdge));
    }
    assert.equal(team.buildEdge, destination);
    assert.ok(troops.every((u, i) => distance(u) > line[i] && u.x === u.post && !u.moving));
    assert.ok(jets.every(u => u.holding && !u.moving && !Number.isFinite(u.post)));
    assert.deepEqual(jets.map(u => u.x), runway);
  });

  test("side " + side + " can take over a marching squad and an established sentry only once for energy", () => {
    const s = match();
    const team = s.teams[side];
    const squad = recruit(s, side, "smg");
    step(s, .5);
    assert.ok(squad.some(u => u.moving && Number.isFinite(u.post)));
    let energy = team.energy;
    assert.equal(move(s, squad[1], 340), "");
    assert.equal(team.energy, energy + 7);
    assert.ok(squad.every(u => !u.holding && !Number.isFinite(u.post)));
    assert.equal(attack(s, squad[0]), "");
    assert.equal(move(s, squad[2], 340), "");
    assert.equal(team.energy, energy + 7);
    const [tank] = recruit(s, side, "tank");
    step(s, 12);
    assert.ok(squad.every(u => u.guard && distance(u) < 450));
    assert.ok(tank.holding && tank.x === tank.post);
    energy = team.energy;
    assert.equal(attack(s, tank), "");
    assert.equal(attack(s, tank), "");
    assert.equal(team.energy, energy + 7);
    assert.ok(!tank.holding && !Number.isFinite(tank.post));
    step(s, 6);
    assert.ok(distance(tank) > team.buildEdge - 1 && tank.moving);
    assert.ok(squad.every(u => u.guard && distance(u) < 450));
  });

  test("side " + side + " vacates a new construction site and fills the gap after demolition", () => {
    const s = match();
    const [tank] = recruit(s, side, "tank");
    step(s, 10);
    const post = tank.x;
    assert.equal(command(s, side, { type: "buy", id: "bunker", position: distance(tank) }), "");
    step(s, frame);
    assert.ok(tank.moving && tank.post !== post, "a paid site should redirect the sentry");
    step(s, catalog.bunker.time);
    const bunker = s.units.find(u => u.side === side && u.id === "bunker");
    assert.equal(bunker.x, post);
    assert.ok(Math.abs(tank.x - bunker.x) >= (catalog.bunker.width + catalog.tank.width) / 2);
    assert.equal(command(s, side, { type: "sell", uid: bunker.uid }), "");
    step(s, 2);
    assert.equal(tank.x, post);
    assert.ok(tank.holding && !tank.moving);
  });

  test("side " + side + " can secure a central crate with automatic defenders on captured ground", () => {
    const s = match();
    s.teams[side].buildEdge = WIDTH / 2;
    const squad = recruit(s, side, "rifle");
    until(s, 125, () => s.supplyPlan.lastSide === side, "an uncontested squad should take the box");
    assert.ok(squad.every(u => u.holding && u.x === u.post));
    assert.equal(s.teams[side].buildEdge, WIDTH / 2);
  });

  for (const mode of ["opening reserve", "automatic post", "manual guard"]) {
    test("side " + side + " " + mode + " closes on an actual shooter and returns after destroying it", () => {
      const s = match();
      let tank = loneTank(s, side);
      if (mode === "automatic post") {
        s.units = [];
        [tank] = recruit(s, side, "tank");
        step(s, 12);
        assert.equal(tank.x, tank.post);
      } else if (mode === "manual guard") {
        assert.equal(move(s, tank, 1080), "");
        step(s, 12);
        assert.ok(tank.guard);
      }
      const home = tank.x;
      const sniper = opponent(s, tank, "sniper", 290);
      assert.ok(!visible(s, side, sniper));
      until(s, 1, () => tank.hp < tank.maxHp, "the sniper must land the first hit");
      assert.ok(visible(s, side, sniper));
      assert.ok(Math.abs(tank.x - sniper.x) > catalog.tank.range);
      until(s, 3, () => Math.abs(tank.x - sniper.x) <= catalog.tank.range,
        "an out-ranged defender must approach its attacker");
      until(s, 3, () => !s.units.includes(sniper), "the defender should eliminate the shooter");
      assert.ok(tank.hp > 0 && sniper.hp <= 0);
      until(s, 5, () => tank.x === home && !tank.moving, "the defender should return to its post");
      step(s, 1);
      assert.equal(tank.x, home);
      assert.equal(tank.holding, mode !== "manual guard");
      if (mode === "manual guard") assert.ok(tank.guard);
    });
  }
}

test("a visible opponent outside range triggers pursuit only after a hit", () => {
  const s = match();
  const tank = loneTank(s, 0);
  const home = tank.x;
  const sniper = opponent(s, tank, "sniper", 240);
  sniper.cooldown = 2;
  assert.ok(visible(s, 0, sniper));
  step(s, 1.5);
  assert.equal(tank.x, home);
  assert.equal(tank.hp, tank.maxHp);
  step(s, 1);
  assert.ok(tank.hp < tank.maxHp && tank.x > home);
});

test("a faster attacker escaping into fog makes the defender break off and return", () => {
  const s = match();
  const tank = loneTank(s, 1);
  const home = tank.x;
  const sniper = opponent(s, tank, "sniper", 290);
  until(s, 1, () => tank.hp < tank.maxHp && tank.x < home, "the tank must be pursuing");
  sniper.cooldown = 100;
  assert.equal(move(s, sniper, WIDTH - 1500), "");
  until(s, 6, () => !visible(s, 1, sniper), "the shooter should disappear after its last shot");
  assert.ok(tank.x < home && sniper.hp === sniper.maxHp);
  until(s, 6, () => tank.x === home && !tank.moving, "the tank should return without a kill");
});

test("the shooter takes priority over a nearer, harmless target", () => {
  const s = match();
  const tank = loneTank(s, 0);
  const shooter = opponent(s, tank, "sniper", 290);
  tank.cooldown = 1.8;
  until(s, 1, () => tank.hp < tank.maxHp, "the sniper must inflict damage");
  const decoy = opponent(s, tank, "wall", 110);
  until(s, 3, () => !s.units.includes(shooter), "a closer wall must not distract the tank");
  assert.equal(decoy.hp, decoy.maxHp);
});

test("a move order overrides a pursuit and cannot be interrupted by a new hit en route", () => {
  const s = match();
  const tank = loneTank(s, 0);
  const home = tank.x;
  const sniper = opponent(s, tank, "sniper", 290);
  until(s, 1, () => tank.hp < tank.maxHp && tank.x > home, "the reserve should already be pursuing");
  const energy = s.teams[0].energy;
  assert.equal(move(s, tank, 220), "");
  assert.equal(s.teams[0].energy, energy + 7);
  const hp = tank.hp;
  sniper.cooldown = 0;
  step(s, .5);
  assert.ok(tank.hp < hp && tank.x < home);
  step(s, 3);
  assert.ok(tank.guard && tank.x === 220 && !tank.moving);
});

test("manual focus remains in force while another opponent hits the unit", () => {
  const s = match();
  const tank = loneTank(s, 1);
  const sniper = opponent(s, tank, "sniper", 240);
  const wall = opponent(s, tank, "wall", 120);
  const home = tank.x;
  assert.equal(attack(s, tank, wall.uid), "");
  step(s, 3);
  assert.ok(tank.hp < tank.maxHp && wall.hp < wall.maxHp);
  assert.equal(sniper.hp, sniper.maxHp);
  assert.equal(tank.x, home);
  assert.equal(tank.focusUid, wall.uid);
});

test("buildings, medics and tanks hit by an aircraft do not pursue impossible targets", () => {
  for (const [id, foe, gap] of [["bunker", "sniper", 290], ["medic", "rocket", 215], ["tank", "gunship", 235]]) {
    const s = match();
    s.units = [];
    const [defender] = recruit(s, 0, id);
    s.units = [defender];
    step(s, 14);
    const home = defender.x;
    const attacker = opponent(s, defender, foe, gap);
    step(s, 1.5);
    assert.ok(defender.hp > 0 && defender.hp < defender.maxHp, id + " should take a real hit");
    assert.equal(defender.x, home, id + " must hold position");
    assert.equal(attacker.hp, attacker.maxHp);
  }
});

for (const side of [0,1]) {
  test("side " + side + " keeps retreat ranks and automatic posts with a field line straddling two screens", () => {
    const s = create({ai:false,seed:9});
    const sector = 6, edge = sector * SCREEN;
    const troops = s.units.filter(u=>u.side===side && catalog[u.id].speed);
    const lead = troops.find(u=>u.id==="tank");
    assert.equal(move(s,lead,edge+140),"");
    step(s,22);
    let front;
    for (const [i,id] of ["tower","sam","bunker"].entries()) {
      const position = edge+10+i*65;
      assert.equal(command(s,side,{type:"buy",id,position}),"");
      step(s,catalog[id].time);
      front = s.units.find(u=>u.side===side && u.slot===position);
    }
    assert.equal(command(s,side,{type:"retreat"}),"");
    step(s,22);
    assert.ok(troops.every(u=>u.retreatLine===-sector && !u.retreating));
    assert.ok(troops.some(u=>distance(u)<edge) && troops.some(u=>distance(u)>edge));
    const [reinforcement] = recruit(s,side,"tank");
    step(s,10);
    assert.ok(reinforcement.x===reinforcement.post && distance(reinforcement)<edge);
    for (const u of s.units) u.cooldown = 99;
    const gun = opponent(s,front,"sniper",330);
    step(s,1);
    assert.ok(front.hp < front.maxHp);
    assert.ok([...troops,reinforcement].every(u=>u.moving && u.counterUid===gun.uid));
  });

  test("side " + side + " responds as one sector when a tower is struck and returns together", () => {
    const s = match();
    const anchor = 2 * SCREEN + 360;
    // Place the firing line in an open sector, away from all preset towers.
    s.units = [];
    function place(id, offset) {
      const d = catalog[id];
      const u = {side, id, uid:s.nextUid++, x:mirror(side,anchor+offset), y:d.altitude,
        hp:d.hp, maxHp:d.hp, cooldown:99, holding:!!d.speed, moving:false};
      if (!d.speed) u.slot = distance(u);
      s.units.push(u);
      return u;
    }
    const tower = place("tower",0);
    const tank = place("tank",-100), rifle = place("rifle",-150);
    rifle.holding = false;
    rifle.guard = true;
    const other = place("tank",-450), sapper = place("sapper",-110), jet = place("fighter",-220);
    const moving = place("tank",-150);
    assert.equal(move(s,moving,anchor-520),"");
    const gun = opponent(s,tower,"sniper",290);
    step(s,1);
    assert.ok(tower.hp < tower.maxHp);
    for (const u of [tank,rifle]) {
      assert.equal(u.hp,u.maxHp);
      assert.equal(u.counterUid,gun.uid);
      assert.ok(u.moving && distance(u) > mirror(side,u.returnX));
    }
    for (const u of [other,sapper,jet,moving]) assert.equal(u.counterUid,undefined);
    assert.ok(moving.moving && distance(moving)<anchor-150);
    assert.ok(!other.moving && !sapper.moving && !jet.moving);
    gun.hp = 0;
    step(s,2);
    for (const u of [tank,rifle]) assert.ok(!u.counterUid && !u.moving);
    assert.equal(distance(tank),anchor-100);
    assert.equal(distance(rifle),anchor-150);
  });

  test("side " + side + " stops at a hostile screen, then tracks the nearest live shooter", () => {
    const s = match();
    const tank = loneTank(s,side);
    const gun = opponent(s,tank,"sniper",330);
    until(s,1,()=>tank.counterUid===gun.uid,"the long-range hit should start a response");
    const screen = opponent(s,tank,"rifle",150);
    screen.cooldown = 99;
    const here = tank.x;
    tank.cooldown = 0;
    step(s,frame);
    assert.equal(tank.x,here);
    assert.ok(!tank.moving);
    assert.ok(s.shots.some(p=>p.sourceUid===tank.uid && p.uid===screen.uid));
    screen.hp = screen.maxHp = 500;
    screen.cooldown = 0;
    until(s,1,()=>tank.counterUid===screen.uid,"the closer attacker should take priority");
    gun.cooldown = 0;
    step(s,.6);
    assert.equal(tank.counterUid,screen.uid,"a later distant hit cannot steal priority");
    gun.x = mirror(side,distance(tank)+90);
    updateVision(s);
    assert.equal(tank.counterUid,gun.uid,"re-evaluate distance between hits");
    gun.hp = 0;
    step(s,frame);
    assert.equal(tank.counterUid,screen.uid,"fall back to the other shooter");
  });
}

test("the two screens of the final defensive line share alarms across the battery and HQ", () => {
  const s = create({ai:false,seed:43});
  s.units = s.units.filter(u => u.side || !u.line || u.line === 3);
  s.teams[0].line = 3;
  for (const u of s.units) u.cooldown = 99;
  const tower = s.units.find(u => u.side === 0 && u.line === 3);
  const tank = s.units.find(u => u.side === 0 && u.id === "tank");
  tank.x = SCREEN-150;
  const gun = opponent(s,tower,"sniper",300);
  step(s,1);
  assert.ok(tower.hp < tower.maxHp);
  assert.ok(tank.moving && tank.counterUid === gun.uid && tank.x > SCREEN-150);
});

test("a tank calling for help against a gunship dispatches only the nearby anti-air unit", () => {
  const s = match();
  const tank = loneTank(s,0);
  const escort = {...tank, uid:s.nextUid++, id:"flak", x:tank.x-190,
    hp:catalog.flak.hp, maxHp:catalog.flak.hp};
  s.units.push(escort);
  const gun = opponent(s,tank,"gunship",235);
  step(s,.6);
  assert.ok(tank.hp < tank.maxHp && !tank.counterUid && !tank.moving);
  assert.ok(escort.counterUid === gun.uid && escort.moving);
});

test("a visible gun that stops firing releases the response after six seconds", () => {
  const s = match();
  const tank = loneTank(s,0);
  const home = tank.x;
  tank.cooldown = 99;
  const gun = opponent(s,tank,"sniper",240);
  step(s,1);
  assert.ok(tank.x > home && tank.counterUid === gun.uid);
  gun.cooldown = 99;
  step(s,7);
  assert.ok(visible(s,0,gun));
  assert.ok(tank.x === home && !tank.counterUid && !tank.moving);
  assert.ok(!s.counterFire);
});
