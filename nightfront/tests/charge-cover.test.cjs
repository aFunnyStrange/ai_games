"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./charge-benchmark.cjs");
const { exercise } = require("./charge-cover.cjs");
const sim = load();

for (const [line, id] of [[2, "sapper"], [3, "ram"]]) {
  test("a firing tank helps three " + id + " groups reach and damage line " + line, () => {
    for (const side of [0, 1]) {
      const compare = covered => {
        let contact = 0, damage = 0;
        // A short and a long column avoid relying on a single salvo timing.
        for (const [lead, pitch] of [[100, .75], [200, 1], [300, .75]]) {
          const r = exercise(sim, { line, id, covered, side, lead, pitch });
          assert.equal(r.n, 3 * (sim.catalog[id].squad || 1));
          assert.equal(r.support > 0, covered);
          contact += r.contact;
          damage += r.damage - r.early;
        }
        return { contact, damage };
      };
      const alone = compare(false), escorted = compare(true);
      assert.ok(escorted.contact > alone.contact, "more charges must reach a tower");
      assert.ok(escorted.damage > alone.damage, "contact blasts must do more damage");
    }
  });
}

test("charge damage excludes every point dealt by the escort", () => {
  let state;
  const watched = { ...sim, create(options) { return state = sim.create(options); } };
  const r = exercise(watched, { line:2, id:"ram", covered:true, side:0, lead:150, pitch:1 });
  const stats = state.teams[0].stats;
  assert.ok(stats.byUnit.apocalypse > 0 && stats.byUnit.ram > 0);
  assert.equal(r.support, stats.byUnit.apocalypse);
  assert.equal(r.damage, stats.damage - stats.byUnit.apocalypse);
  assert.equal(r.damage, stats.byUnit.ram);
});

for (const side of [0,1]) {
  test("a full march keeps three charges in reach of the tank's cover on side "+side,()=>{
    for (const [id,line] of [["sapper",2],["ram",3]]) {
      const s=sim.create({ai:false,seed:7});
      s.units=s.units.filter(u=>u.line && (u.side===side || u.line>=line));
      s.teams[1-side].line=s.supplyPlan.lines[1-side]=line;
      s.supplyPlan.nextAt=1000;
      s.teams[side].gold=3000;
      for (const card of ["apocalypse",id,id,id]) {
        assert.equal(sim.command(s,side,{type:"buy",id:card}),"");
        sim.step(s,Math.max(sim.catalog[card].time,sim.catalog[card].cooldown));
      }
      const tank=s.units.find(u=>u.id==="apocalypse");
      const charges=s.units.filter(u=>u.id===id);
      assert.equal(sim.command(s,side,{type:"attack"}),"");
      for(let i=0;i<8400 && tank.hp>0 && !tank.coverUntil;i++)sim.step(s,1/30);
      assert.ok(sim.coverActive(s,tank));
      sim.step(s,.4); // allow a player to react to the cover marker
      assert.equal(sim.chargeStatus(s,side).following,3);
      for (const u of charges) {
        const gap=(tank.x-u.x)*(side?-1:1);
        assert.ok(gap>sim.SONIC_INTERCEPT.radius && gap<sim.ESCORT.radius);
        assert.ok(u.hp>0 && !u.detonated);
      }
      assert.equal(sim.command(s,side,{type:"charge"}),"");
      sim.step(s,3);
      assert.ok(charges.every(u=>u.detonated?.charge==="contact" && u.detonated.actualDamage>0));
    }
  });
}
