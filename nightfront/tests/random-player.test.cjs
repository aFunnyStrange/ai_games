"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
const { createPlayer, randomPlayer, fallbackPlayer } = require("./ai-benchmark.cjs");

for (const [plan,create] of [["random",randomPlayer],["fallback",fallbackPlayer]]) {
  test(plan+" repeats from the public view, expands, and makes only legal orders", () => {
    const seed = 84;
    const player = createPlayer(sim,plan,seed), twin = create(sim,seed);
    assert.notDeepEqual(player.stats.profile,create(sim,seed+1).stats.profile);
    const s = sim.create({ai:true,difficulty:2,seed});
    let nextMain = 0, cooldown = 0, gold = 0, waves = 0, charges = 0, last = -1;
    const types = new Set(), gaps = new Set();
    while (s.time < 180 && s.winner === null) {
      const view = sim.playerView(s,0);
      const action = player.decide(view);
      assert.deepEqual(action,twin.decide(view));
      assert.equal(player.decide(view),undefined,"a second input on the same frame");
      if (action) {
        assert(s.time >= last+1);
        gaps.add(s.time-last);
        last = s.time;
        if (action.type === "buy") {
          const card = sim.catalog[action.id];
          assert.equal(sim.reason(view,0,action.id,action.position),"");
          if (card.speed) types.add(card.id);
          if (card.speed && plan === "fallback") {
            const mains = player.stats.profile.main;
            const wanted = mains[nextMain % mains.length];
            if (card.id === wanted) {
              nextMain++;
            } else {
              assert(card.cost <= 175 && card.damage > 0);
              if (sim.buyCooldown(view,0,wanted)>0) cooldown++;
              else {
                assert(view.teams[0].gold < sim.catalog[wanted].cost);
                gold++;
              }
            }
          }
        } else if (action.type === "attack") {
          assert.equal(action.ids,undefined);
          waves++;
        } else if (action.type === "charge") {
          assert(sim.chargeCount(view,0)>0);
          charges++;
        }
        assert.equal(sim.command(s,0,action),"");
      }
      sim.step(s,1);
    }
    assert.deepEqual(player.stats,twin.stats);
    assert.deepEqual(player.stats.purchases,s.teams[0].stats.orders);
    assert(player.stats.purchases.mine > 4 && player.stats.purchases.factory > 2);
    assert(types.size >= 8 && player.stats.orders >= 25 && waves >= 3);
    assert(gaps.size >= 2 && player.stats.skills > 0);
    assert.equal(player.stats.waves,waves);
    assert.equal(player.stats.charges,charges);
    if (plan === "fallback") {
      assert(nextMain > 2 && cooldown > 0 && gold > 0);
      assert.equal(player.stats.mainOrders,nextMain);
      assert.deepEqual(player.stats.filling,{gold,cooldown});
    }
  });
}

test("a random player can buy the sole available unit and release it with charge", () => {
  const s = sim.create({ai:false,seed:27});
  const player = randomPlayer(sim,27);
  for (const d of Object.values(sim.catalog)) {
    if (d.speed && d.id !== "ram") s.teams[0].buyReady[d.id] = 90;
  }
  while (s.time < 80 && !player.stats.charges) {
    const action = player.decide(sim.playerView(s,0));
    if (action) {
      if (action.type === "buy" && sim.catalog[action.id].speed) assert.equal(action.id,"ram");
      assert.equal(sim.command(s,0,action),"");
    }
    sim.step(s,1);
  }
  assert(player.stats.purchases.ram >= 1);
  assert.equal(player.stats.charges,1);
  assert(s.units.some(u=>!u.side && u.id==="ram" && !u.holding));
});
