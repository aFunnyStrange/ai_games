"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {load, exercise, benchmark} = require("./charge-benchmark.cjs");
const sim = load();

test("unopposed charges do full contact damage and splash onto densely packed armour", () => {
  for (const charge of ["sapper", "ram"]) {
    const d = sim.catalog[charge];
    const single = exercise(sim,{charge,defense:"unarmed"});
    const packed = exercise(sim,{charge,defense:"cluster"});
    assert.equal(single.contact, d.squad || 1);
    assert.equal(single.shot,0);
    assert.equal(single.damage, single.count * Math.round(d.damage * d.armor));
    assert.equal(packed.contact,single.count);
    assert.equal(packed.affected[0].damage,single.damage);
    assert.ok(packed.damage > single.damage);
    assert.ok(packed.deaths.every(e => e.targets > 1));
    assert.deepEqual(packed.fire,{});
  }
});

test("destroying the whole squad short of contact can still damage the firing tower", () => {
  const run = distance => exercise(sim,{charge:"sapper",defense:"tower",distance});
  const far = run(600), close = run(220);
  assert.equal(far.outside,far.count);
  assert.equal(far.shotDamage,0);
  assert.ok(far.stopped && far.safe);
  assert.equal(close.shot,close.count);
  assert.equal(close.contactDamage,0);
  assert.ok(close.shotHits > 0 && close.shotDamage > 0);
  assert.equal(close.shotDamage, close.gunDamage);
  assert.ok(close.stopped && !close.safe);
});

test("the threshold scan distinguishes stopping a vehicle from a harmless detonation", () => {
  const settings = {charges:["ram"],groups:[1],distances:[600],defenses:["tower","antitank"],maxTowers:4};
  const result = benchmark(sim,settings);
  const [machineGun,antiTank] = result.thresholds;
  assert.ok(machineGun.firstStopped && !machineGun.firstSafe);
  const stopped = result.rows.find(r => r.defense === "tower" && r.towers === machineGun.firstStopped);
  assert.ok(stopped.shotDamage > 0 && stopped.shotHits === 1 && !stopped.outside);
  assert.ok(antiTank.firstSafe && antiTank.firstSafe === antiTank.firstStopped);
  assert.ok(result.rows.every(r => r.shot + r.contact === r.count));
});

test("the three original fortifications resolve complete rushes in both directions", () => {
  for (const charge of ["sapper","ram"]) {
    for (const defense of ["line1","line2","line3"]) {
      const setup = {charge,defense,groups:3};
      const left = exercise(sim, setup), right = exercise(sim, {...setup,side:1});
      for (const key of ["contact","shot","outside","shotDamage","contactDamage","damage"]) {
        assert.equal(left[key], right[key], charge + " vs " + defense + " " + key);
      }
      assert.ok(Object.keys(left.fire).length > 0);
      assert.equal(left.baseDamage,0);
      assert.equal(left.damage,left.gunDamage);
      if (defense === "line3") assert.ok(left.safe);
    }
  }
});
