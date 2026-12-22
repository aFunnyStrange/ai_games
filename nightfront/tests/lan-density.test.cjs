const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;

function battle() {
  const s = sim.create({ sandbox: true, ai: false, seed: 123 });
  // Place an actual spawn and sale before the burst to catch simple tail truncation.
  assert.equal(sim.command(s, 1, { type: "buy", id: "mine", position: sim.BUILD_MIN }), "");
  sim.step(s, sim.catalog.mine.time);
  const mine = s.units.find(u => u.id === "mine");
  assert.equal(sim.command(s, 1, { type: "sell", uid: mine.uid }), "");
  s.units = [];
  for (const team of s.teams) {
    const side = team.side;
    team.buildEdge = sim.WIDTH/2 - 45;
    const place = (id, pos, extra) => {
      const hp = sim.catalog[id].hp;
      s.units.push({ uid: s.nextUid++, side, id, x: side ? sim.WIDTH - pos : pos, y: 0,
        hp, maxHp: hp, holding: false, moving: false, cooldown: 0, ...extra });
    };
    for (let slot = team.buildEdge - 1040; slot <= team.buildEdge; slot += sim.spacing("tower", "tower")) {
      place("tower", slot, { slot });
    }
    // Compress each side's squads into three ranks. Every beam hits many soldiers.
    for (let i = 0; i < sim.MAX_ARMY; i++) {
      const squadId = s.nextUid;
      for (const pos of [-60, -17, 26].map(dx=>sim.WIDTH/2+dx)) place("pyro", pos, { squadId, guard: true });
    }
  }
  s.supply = { kind: "gold", x: sim.WIDTH / 2, y: 0, landAt: 0, expiresAt: 28,
    blockedSide: 0, side: 1, progress: 47 / 48 };
  return s;
}

test("a mass flame volley keeps LAN frames bounded without changing host damage or losing key events", () => {
  const host = battle(), offline = battle();
  // Keep references to defeated soldiers too, even after the simulation removes them.
  const networked = host.units.slice(), reference = offline.units.slice();
  const key = e => ["spawn", "sell", "supply", "death"].includes(e.type);
  const limit = 512 * 1024;

  sim.step(offline, 12 / 30);
  for (let i = 0; i < 6; i++) {
    sim.step(host, 2 / 30); // LAN sends 15 frames per second.
    const view = sim.playerView(host, 1);
    assert.equal(view.seq, host.seq);
    assert(view.units.length <= sim.MAX_VIEW_UNITS);
    assert(view.events.length <= 1200);
    assert(view.events.every((e, j, list) => !j || e.seq > list[j - 1].seq));
    assert.deepEqual(view.events.filter(key), host.events.filter(e => key(e) && sim.eventVisible(host, 1, e)));
    const bytes = Buffer.byteLength(JSON.stringify({ type: "state", s: view }));
    assert(bytes <= limit, "LAN frame exceeds 512 KiB");
  }
  assert(Buffer.byteLength(JSON.stringify(offline.events)) > limit, "Fixture did not overflow a raw frame");
  assert.deepEqual(new Set(offline.events.filter(key).map(e => e.type)), new Set(["spawn", "sell", "supply", "death"]));
  assert.equal(host.events.length, offline.events.length, "View pruned the host's event history");
  assert.deepEqual(networked.map(u => u.hp), reference.map(u => u.hp));
  assert.deepEqual(host.teams, offline.teams);
});
