const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { create, step, catalog, visible, playerView, WIDTH } = globalThis.Sim;
const tick = 1 / 30;

function battlefield() {
  const s = create({ sandbox: true, ai: false, seed: 83 });
  s.units = [];
  for (const hq of s.teams) hq.cooldown = 999;
  return s;
}

test("combat charges the attacker twice as fast as the defender for actual HP lost, in either direction",()=>{
  for (const side of [0,1]) for (const rounds of [1,40]) {
    const s=battlefield(), own=s.teams[side], other=s.teams[1-side];
    const victim=place(s,"wall",1-side,5600);
    victim.hp=victim.maxHp=5000;
    const hit=(power,n=1)=>{
      for(let i=0;i<n;i++) s.shots.push({id:"rifle",side,uid:victim.uid,x:victim.x,y:20,power,air:false,due:(s.tick+1)/30});
      step(s,tick);
    };
    victim.shieldHp=300;victim.shieldUntil=10;
    hit(300);
    assert.deepEqual([own.energy,other.energy],[0,0]);
    hit(200/rounds,rounds);
    assert.deepEqual([own.energy,other.energy],[2,1]);
    hit(1100);
    assert.deepEqual([own.energy,other.energy],[4,2]);
    step(s,1);
    hit(99);
    assert.deepEqual([own.energy,other.energy],[5,3]);
    hit(1);
    assert.deepEqual([own.energy,other.energy],[6,3]);
    victim.hp=99;
    hit(900);
    assert.equal(own.energy,10); // only the elimination bonus
    assert.equal(other.energy,3);
    const report=Sim.report(s);
    assert.equal(report.teams[side].dealtEnergy,5);
    assert.equal(report.teams[1-side].hurtEnergy,2);
  }
});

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

test("mobile flak tracks fast aircraft at full power within the usual pass", () => {
  for (const id of ["fighter","bomber"]) for (const side of [0,1]) {
    const s=battlefield();
    const car=place(s,"flak",side,5700);
    const jet=place(s,id,1-side,5700+(side?-170:170));
    jet.holding=false;
    const shot=fire(s,car);
    assert.ok(jet.passEnd);
    impacts(s,shot);
    assert.equal(jet.maxHp-jet.hp,8);
  }
});

test("only the preset tower overtime bonus fades, with original firepower intact", () => {
  function damage(second,preset) {
    const s=battlefield();
    s.time=second;
    s.tick=second*30;
    const gun=place(s,"tower",0,5700);
    const airplane=place(s,"fortress",1,5850);
    if(preset) gun.line=3;
    gun.power=1.96;
    const shot=fire(s,gun);
    assert.equal(!!s.shots[0].fixedTower,preset);
    impacts(s,shot);
    return airplane.maxHp-airplane.hp;
  }
  assert.equal(damage(959,true),damage(959,false));
  assert.equal(damage(1080,false),damage(959,false));
  assert.ok(damage(1020,true)<damage(959,true));
  assert.ok(damage(1020,true)>damage(1080,true));
  assert.equal(damage(1080,true),damage(0,true));
});

test("review credits lethal damage, individual squad losses, stacked industry and burning to their source",()=>{
  const s=battlefield();
  const a=place(s,"rifle",1,5700);
  a.hp=1;
  a.burnSource="pyro";
  a.burnUntil=1;
  const b=place(s,"mine",1,6500);
  Object.assign(b,{slot:WIDTH-b.x,stacks:4,level:2,hp:2,maxHp:catalog.mine.hp*4});
  s.shots.push({id:"tank",side:0,uid:b.uid,x:b.x,y:10,air:false,power:100,due:tick});
  step(s,.5);
  const data=Sim.report(s);
  const [us,enemy]=data.teams;
  assert.deepEqual(us.killsByUnit,{tank:1,pyro:1});
  assert.deepEqual(us.byUnit,{tank:2,pyro:1});
  assert.equal(us.dealtValueByUnit.pyro,catalog.rifle.cost/catalog.rifle.squad);
  assert.equal(us.dealtValueByUnit.tank,catalog.mine.cost*4);
  assert.equal(enemy.lostValueByUnit.mine,us.dealtValueByUnit.tank);
  assert.deepEqual(enemy.lossesByUnit,{mine:1,rifle:1});
  assert.deepEqual(us.kills,2);
  assert.equal(Sim.playerView(s,1).report,undefined);
  s.teams[0].stats.killsByUnit.tank++;
  assert.equal(us.killsByUnit.tank,1);
});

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

test("rail penetration follows distance on either side, labels each contact and ends after three points", () => {
  for (const id of ["rail", "breaker"]) for (const side of [0, 1]) {
    const s = battlefield(), d = catalog[id];
    const x = distance => WIDTH / 2 + (side ? -distance : distance);
    const gun = place(s, id, side, x(0));
    // Deliberately scramble both creation order and distance from the muzzle.
    const third = place(s, "wall", 1 - side, x(190));
    const fourth = place(s, "scout", 1 - side, x(240));
    const first = place(s, "cryo", 1 - side, x(70));
    const aircraft = place(s, "heli", 1 - side, x(90));
    const ally = place(s, "wall", side, x(110));
    const second = place(s, "heavy", 1 - side, x(130));
    const shot = fire(s, gun);
    assert.equal(shot.tx, third.x, "the first frame terminates at the predicted last contact");
    const hits = impacts(s, shot);
    const targets = [first, second, third];
    assert.deepEqual(hits.map(e => e.uid), targets.map(u => u.uid));
    assert.deepEqual(hits.map(e => e.surface), ["armor", "inf", "build"]);
    assert.deepEqual(targets.map(u => u.maxHp - u.hp), [
      Math.round(d.damage * d.armor), Math.round(d.damage * .65 * d.inf), Math.round(d.damage * .35 * (d.build || 1))
    ]);
    assert.equal(shot.tx, third.x);
    for (const u of [fourth, aircraft, ally]) assert.equal(u.hp, u.maxHp);
  }
});

test("rail rounds spend their remaining points on the last tank, leaving the next target untouched", () => {
  for (const id of ["rail", "breaker"]) for (const [lead, factor] of [["scout", .65], ["tank", .35]]) {
    const s = battlefield(), d = catalog[id];
    const gun = place(s, id, 0, 1000);
    const rear = place(s, "wall", 1, 1240);
    const tank = place(s, "apocalypse", 1, 1160);
    const front = place(s, lead, 1, 1080);
    const shot = fire(s, gun);
    assert.deepEqual(impacts(s, shot).map(e => e.uid), [front.uid, tank.uid]);
    assert.equal(tank.maxHp - tank.hp, Math.round(d.damage * factor * d.armor));
    assert.equal(rear.hp, rear.maxHp);
    assert.equal(shot.tx, tank.x);
  }
});

test("rail rounds cannot initiate fire on aircraft, and unused penetration leaves the full tracer", () => {
  for (const id of ["rail", "breaker"]) {
    const s = battlefield();
    const gun = place(s, id, 0, 1000);
    const air = place(s, "heli", 1, 1080);
    gun.cooldown = 0;
    gun.guard = false;
    step(s, tick);
    assert.ok(!s.events.some(e => e.type === "shot" && e.uid === gun.uid));
    const tank = place(s, "tank", 1, 1150);
    const shot = fire(s, gun);
    assert.deepEqual(impacts(s, shot).map(e => e.uid), [tank.uid]);
    assert.equal(air.hp, air.maxHp);
    assert.equal(shot.tx, gun.x + catalog[id].range);
  }
});

test("flame cones keep full damage past the rail penetration limit and still spare aircraft", () => {
  for (const id of ["flame", "inferno", "pyro"]) {
    const s = battlefield(), d = catalog[id];
    const gun = place(s, id, 0, 1000);
    const walls = [60, 80, 100, 120, 135].map(distance => place(s, "wall", 1, 1000 + distance));
    const aircraft = place(s, "heli", 1, 1090);
    const shot = fire(s, gun);
    assert.equal(impacts(s, shot).length, walls.length);
    for (const wall of walls) assert.equal(wall.maxHp - wall.hp, Math.round(d.damage * (d.build || 1)));
    assert.equal(shot.tx, gun.x + d.range);
    assert.equal(aircraft.hp, aircraft.maxHp);
  }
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
