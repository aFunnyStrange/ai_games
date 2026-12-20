// Phone hosting: adb forward tcp:38262 tcp:38261 && node tests/peer.cjs 38262
// Fresh idle host: add --orders for squad, fog and airdrop, or --strike for a full frontline sweep.
// Add --defend on a fresh idle host to check automatic rifle posts and release into attack.
// Add --dense to verify overlapping mine sites, rejected orders, income and sale.
// Phone joining 127.0.0.1: adb reverse tcp:38261 tcp:38262 && node tests/peer.cjs --host
// With --host --counter, buy one main tank on the phone to trigger a sniper attack.
// With --host --repair, drag repair over the tank, nearby rifle and machine gun tower.
// On Wi-Fi, use the device's actual port/address: node tests/peer.cjs 38261 192.168.1.2
"use strict";

const net = require("node:net");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim: sim, Tactics: tactics } = globalThis;
const args = process.argv.slice(2);
const host = args.includes("--host");
const raid = args.includes("--raid");
const strike = args.includes("--strike");
const orders = args.includes("--orders");
const defend = args.includes("--defend");
const dense = args.includes("--dense");
const territory = args.includes("--territory");
const [portText = "38262", ip = "127.0.0.1"] = args.filter(a => !a.startsWith("--"));
const port = Number(portText);
const hello = 0x4e460003;
assert(Number.isInteger(port) && port > 0 && port < 65536, "Invalid port");
assert(net.isIPv4(ip) && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip),
  "Use loopback or a private IPv4 address");

function word(n) {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(n);
  return header;
}

// Before deployment, every completed infantry purchase is a distinct three-person squad.
function checkSquads(army, purchases) {
  assert.equal(army.filter(u => u.squadId == null).length, 3, "Opening garrison changed");
  assert.equal(new Set(army.map(u => u.uid)).size, army.length, "Duplicate soldier uid");
  const squads = new Map();
  for (const unit of army) {
    if (unit.squadId == null) continue;
    assert(Number.isSafeInteger(unit.squadId), "Missing numeric squad ID");
    if (!squads.has(unit.squadId)) squads.set(unit.squadId, []);
    squads.get(unit.squadId).push(unit);
  }
  const actual = [];
  for (const group of squads.values()) {
    const id = group[0].id;
    assert.equal(sim.catalog[id].squad, 3);
    assert.equal(group.length, 3);
    assert(group.every(u => u.holding && u.id === id));
    actual.push(id);
  }
  assert.deepEqual(actual.sort(), [...purchases].sort());
}

// Observe a real purchase from the mirrored guest side. Issue no movement order
// until all three recruits have held their own forward positions for a full second.
function defendFront(send, finish) {
  let stage = "opening", queued = false, stoppedAt;
  const tracks = new Map();
  const timeout = setTimeout(() => finish("No defense result at " + stage), 30000);
  return {
    receive({ type, s, error }) {
      assert.equal(type, "state", error);
      const team = s.teams[1];
      const army = s.units.filter(u => u.side === 1);
      const recruits = army.filter(u => u.squadId != null);
      if (stage !== "attack") {
        assert.equal(team.energy, Math.floor(s.time), "Automatic defense granted deployment energy");
        assert.equal(team.buildEdge, 890, "Automatic defense expanded opening territory");
      }
      if (stage === "opening") {
        assert.equal(army.length, 3, "Expected a fresh idle host");
        send({ type: "buy", id: "rifle" });
        stage = "recruit";
        return;
      }
      if (stage === "recruit") {
        if (team.queue.some(q => q.id === "rifle")) queued = true;
        if (!recruits.length) return;
        assert(queued, "Missing guest rifle order");
        checkSquads(army, ["rifle"]);
        for (const u of recruits) tracks.set(u.uid, { start: u.x, post: u.post, marched: false });
        stage = "march";
      }
      assert.equal(recruits.length, 3);
      assert.equal(sim.armyCount(s, 1), 4);
      assert(recruits.every(u => tracks.has(u.uid)), "Guest rifle squad was replaced");
      if (stage === "attack") {
        if (recruits.some(u => u.holding)) return;
        assert(army.every(u => !u.holding && u.post == null), "Attack left automatic posts active");
        assert.equal(team.energy, Math.floor(s.time) + 4 * 7, "Expected one award per garrison unit and squad");
        if (!recruits.every(u => u.moving && u.x < tracks.get(u.uid).post - 32)) return;
        console.log("All three recruits advanced after attack", { time: s.time, energy: team.energy });
        finish();
        return;
      }
      for (const u of recruits) {
        const track = tracks.get(u.uid);
        assert(u.holding && Number.isFinite(u.post), "Missing automatic defense order");
        assert.equal(u.post, track.post, "Post changed on an idle front");
        if (u.moving && u.x < track.start) track.marched = true;
      }
      const stopped = recruits.every(u => !u.moving && Math.abs(u.x - u.post) < .5);
      if (stage === "march") {
        if (!stopped) return;
        assert(recruits.every(u => tracks.get(u.uid).marched), "A recruit never marched forward");
        const posts = recruits.map(u => sim.WIDTH - u.x).sort((a, b) => a - b);
        const width = sim.catalog.rifle.width;
        assert(posts[0] >= team.buildEdge - 6 * width && posts[2] <= team.buildEdge, "Squad missed the front");
        assert(posts[1] - posts[0] >= width && posts[2] - posts[1] >= width, "Overlapping rifle posts");
        console.log("Guest rifle squad reached automatic posts", { time: s.time, posts });
        stoppedAt = s.time;
        stage = "hold";
      } else {
        assert(stopped, "Squad drifted while holding");
        if (s.time - stoppedAt < 1) return;
        send({ type: "attack" });
        stage = "attack";
      }
    },
    close() { clearTimeout(timeout); },
  };
}

function observeGuest(send, finish) {
  let frames = 0, seq = -1, queued = false, deployed = false;
  let startingIds, recruit, startingX, initialSeq, lastState;
  const position = 815;
  const expectedX = sim.WIDTH - position;
  let siteQueued = false, towerUid, towerSeq, sold = false;
  const deadline = setTimeout(() => finish("Timed out waiting for state frames"), 18000);
  let check;

  function receive({ type, s, error }) {
    if (type === "error") throw Error("Host rejected command: " + error);
    if (type !== "state") throw Error("Unexpected host message: " + type);
    assert(Number.isSafeInteger(s.seq) && s.seq >= seq, "Invalid event sequence");
    seq = s.seq;
    lastState = performance.now();
    const army = s.units.filter(u => u.side === 1);
    if (++frames === 1) {
      initialSeq = seq;
      startingIds = new Set(army.map(u => u.uid));
      check = setTimeout(() => {
        const report = { frames, initialSeq, seq, queued, recruit, deployed, siteQueued, towerUid, sold };
        console.log("Guest result", report);
        finish(queued && deployed && siteQueued && sold && seq > initialSeq &&
          frames >= 30 && performance.now() - lastState < 2000
          ? null : "Missing deployment, tower construction, sale or live frame updates");
      }, 12000);
    }
    if (frames === 4) send({ type: "buy", id: "rifle" });
    if (frames > 4 && !queued && s.teams[1].queue.some(q => q.id === "rifle")) {
      queued = true;
      console.log("Host queued side 1 rifle");
    }
    if (queued && recruit == null) {
      const unit = army.find(u => !startingIds.has(u.uid) && u.id === "rifle" && u.holding);
      if (unit) {
        assert(seq > initialSeq, "No spawn event");
        checkSquads(army, ["rifle"]);
        assert.equal(sim.armyCount(s, 1), 4);
        recruit = unit.uid;
        startingX = unit.x;
        send({ type: "attack" });
        console.log("Ordered attack after spawn", { recruit, seq });
      }
    } else if (!deployed && army.some(u => u.uid === recruit && !u.holding && u.x < startingX)) {
      assert(army.every(u => !u.holding));
      assert.equal(s.teams[1].energy, Math.floor(s.time) + 4 * 7, "Rifle squad must earn energy once");
      deployed = true;
      console.log("Confirmed side 1 advance");
      send({ type: "buy", id: "flame", position });
    }
    if (!deployed || sold) return;
    const order = s.teams[1].queue.find(q => q.id === "flame");
    if (order) {
      assert.equal(order.position, position, "Host changed guest build position");
      if (!siteQueued) console.log("Confirmed side 1 tower order", { position });
      siteQueued = true;
    }
    const tower = army.find(u => u.id === "flame");
    if (tower && towerUid == null) {
      assert(siteQueued, "Tower spawned without a queued position");
      assert.equal(tower.x, expectedX, "Wrong world coordinate for guest tower");
      towerUid = tower.uid;
      towerSeq = seq;
      console.log("Confirmed guest tower", { towerUid, x: tower.x });
      send({ type: "sell", uid: towerUid });
    } else if (towerUid != null && !s.units.some(u => u.uid === towerUid)) {
      assert(s.events.some(e => e.seq > towerSeq && e.type === "sell" && e.side === 1 &&
        e.id === "flame" && e.x === expectedX && e.amount === Math.floor(sim.catalog.flame.cost / 2)),
      "Missing tower sale event or wrong refund");
      sold = true;
      console.log("Confirmed guest tower sale and refund");
    }
  }
  return { receive, close() { clearTimeout(deadline); clearTimeout(check); } };
}

// The host builds a machine gun and flak tower while this client assembles
// a bomber escort. Only real orders are sent, never fixtures or money cheats.
function airRaid(send, finish) {
  let queued=false, deployed=false, lastSeq=0;
  const shots={};
  const timeout=setTimeout(()=>finish("No flight result"),45000);
  return {
    receive({type,s,error}) {
      assert.equal(type,"state",error);
      if(!queued) {
        send({type:"buy",id:"bomber"});
        send({type:"buy",id:"fighter"});
        queued=true;
      }
      if(!deployed && s.time>=13) {
        assert(s.units.some(u=>u.id==="bomber" && u.side===1));
        send({type:"attack"});
        deployed=true;
      }
      for(const e of s.events) {
        if(e.seq<=lastSeq)continue;
        lastSeq=e.seq;
        if(e.type==="shot" && ["tower","flakTower","bomber","fighter","sam"].includes(e.id)){
          (shots[e.id]??=[]).push(e.time);
        }
      }
      if(s.time>=24){
        for(const [id,times] of Object.entries(shots)) console.log(id,times.length,times[0],times.at(-1));
        assert.equal(shots.bomber?.length,6,"Expected one complete six-bomb pass");
        assert(shots.tower?.length>=8 && shots.flakTower?.length>=8,"Build both towers on the host");
        finish();
      }
    },
    close(){clearTimeout(timeout);},
  };
}

// Only orders exposed to the guest are used. The host leaves its initial troops at home.
function squadOrders(send, finish) {
  const position = 750;
  const destination = sim.WIDTH - position;
  const recruits = ["pyro", "rifle", "smg", "medic"];
  const slots = 3 + recruits.length;
  let stage = "opening", runner, initialGold, moved = false, cooldownRejected = false;
  let preDrop, beforeEnergy, beforeTime;
  const timeout = setTimeout(() => finish("No orders result at " + stage), 35000);
  return {
    receive({ type, s, error }) {
      if (type === "error") {
        assert(stage === "recruit" && !cooldownRejected, error);
        assert.match(error, /冷却/);
        cooldownRejected = true;
        console.log("Host rejected duplicate elite order during cooldown");
        return;
      }
      assert.equal(type, "state", error);
      const [enemy, us] = s.teams;
      const army = s.units.filter(u => u.side === 1);
      assert(s.units.every(u => sim.visible(s, 1, u)), "Hidden units leaked into guest view");
      assert(s.events.every(e => sim.eventVisible(s, 1, e)), "Hidden event in guest view");
      assert(!enemy.gold && !enemy.queue.length && !enemy.buyReady && !enemy.skillReadyAt,
        "Opponent economy or cooldowns visible");
      if (stage === "opening") {
        assert.equal(s.units.length, 3, "Expected only the starting guest garrison");
        assert.equal(army.length, 3);
        assert(!s.shots && !s.supplyPlan && us.vision < sim.WIDTH / 2);
        console.log("Fog hides host garrison, economy and simulation internals");
        runner = army.find(u => u.id === "rifle").uid;
        initialGold = us.gold - us.income * Math.floor(s.time);
        send({ type: "move", ids: [runner], position });
        send({ type: "buy", id: "pyro" });
        stage = "queue";
      } else if (stage === "queue" && us.queue.some(q => q.id === "pyro")) {
        assert(sim.buyCooldown(s, 1, "pyro") > 0);
        send({ type: "buy", id: "pyro" });
        for (const id of recruits.slice(1)) send({ type: "buy", id });
        stage = "recruit";
      }
      if (stage === "recruit") {
        const unit = army.find(u => u.uid === runner);
        assert(army.every(u => u.uid === runner || u.holding), "Move selected extra troops");
        if (unit.destination === destination && unit.moving) moved = true;
        if (!cooldownRejected || us.queue.length || sim.armyCount(s, 1) < slots) return;
        assert(moved && unit.guard && unit.x === destination, "Selected rifle missed its destination");
        checkSquads(army, recruits);
        assert.equal(sim.armyCount(s, 1), slots);
        assert.equal(sim.buyCooldown(s, 1, "pyro"), 0);
        const cost = recruits.reduce((sum, id) => sum + sim.catalog[id].cost, 0);
        assert.equal(us.gold, initialGold + Math.floor(s.time) * us.income - cost);
        console.log("Selected rifle held mirrored destination and recruits mustered", { runner, destination });
        send({ type: "move", ids: [army.find(u => u.id === "pyro").uid], position: 900 });
        stage = "squad";
      } else if (stage === "squad" && army.some(u => u.id === "pyro" && !u.holding)) {
        const group = army.filter(u => u.id === "pyro");
        assert(group.every(u => !u.holding && Number.isFinite(u.destination)));
        assert.equal(new Set(group.map(u => u.destination)).size, 3);
        assert(army.every(u => u.id === "pyro" || u.uid === runner || u.holding));
        assert.equal(us.energy, Math.floor(s.time) + 2 * 7, "Moving one squad must grant energy once");
        console.log("Single selection moved all three squad members", { squadId: group[0].squadId });
        send({ type: "attack" });
        stage = "attack";
      } else if (stage === "attack" && army.every(u => !u.holding && !u.guard && u.destination == null)) {
        assert.equal(us.energy, Math.floor(s.time) + 7 * slots, "Deployment was counted twice");
        assert.equal(tactics.reason(s, 1, "drop"), "");
        beforeEnergy = us.energy;
        beforeTime = Math.floor(s.time);
        preDrop = new Set(army.map(u => u.uid));
        send({ type: "skill", id: "drop" });
        stage = "airborne";
      } else if (stage === "airborne" && us.drop) {
        assert(us.drop.units.length === 3 && us.drop.units.every(u => u.y > 0));
        assert.equal(sim.armyCount(s, 1), slots + 3);
        assert.equal(us.energy, beforeEnergy + Math.floor(s.time) - beforeTime - tactics.skills.drop.cost);
        assert(tactics.cooldown(s, 1, "drop") > 0);
        console.log("Full assault confirmed, three parachutes descending");
        stage = "landing";
      } else if (stage === "landing" && !us.drop) {
        const landed = army.filter(u => !preDrop.has(u.uid));
        assert.deepEqual(landed.map(u => u.id), ["rocket", "rifle", "smg"]);
        assert(landed.every(u => !u.holding && !u.y && u.squadId == null));
        assert.equal(sim.armyCount(s, 1), slots + 3);
        console.log("Airdrop landed and deployed", { time: s.time, seq: s.seq });
        finish();
      }
    },
    close() { clearTimeout(timeout); },
  };
}

// Alternate two affordable infantry cards and wait for each host confirmation. The
// strike becomes legal only once a visible enemy is inside the advancing ground zone.
function frontline(send, finish) {
  let ordered = 0, stage = "recruit", zone;
  const recruits = Array.from({ length: 9 }, (_, i) => i % 2 ? "smg" : "rifle");
  const timeout = setTimeout(() => finish("Missing strike result at " + stage), 65000);
  return {
    receive({ type, s, error }) {
      assert.equal(type, "state", error);
      const us = s.teams[1];
      if (stage === "recruit") {
        const received = sim.armyCount(s, 1) - 3;
        if (received !== ordered) return;
        if (ordered < recruits.length) {
          const id = recruits[ordered];
          if (sim.reason(s, 1, id)) return;
          send({ type: "buy", id });
          ordered++;
        } else if (!us.queue.length) {
          const army = s.units.filter(u => u.side === 1);
          checkSquads(army, recruits);
          send({ type: "attack" });
          console.log("Deploying garrison and nine squads", { units: army.length, time: s.time });
          stage = "advance";
        }
      } else if (stage === "advance") {
        if (s.units.every(u => u.side !== 1 || !u.holding)) {
          assert.equal(us.energy, Math.min(100, Math.floor(s.time) + 7 * (3 + ordered)));
          stage = "contact";
        }
      } else if (stage === "contact" && !tactics.reason(s, 1, "strike")) {
        assert(s.units.some(u => u.side === 0 && !u.y && sim.visible(s, 1, u)));
        send({ type: "skill", id: "strike", left: 1600, right: 2640 });
        console.log("Visible ground contact", { time: s.time });
        stage = "lock";
      } else if (stage === "lock" && us.strike) {
        zone = us.strike;
        assert(zone.right - zone.left === 1040 && zone.left < 800 && us.energy < 25);
        assert(Math.abs(us.strikeReadyAt - zone.start - tactics.skills.strike.cooldown) < 1e-8);
        console.log("Host locked its own frontline and ignored client coordinates", zone);
        stage = "sweep";
      } else if (stage === "sweep") {
        if (us.strike) assert.deepEqual(us.strike, zone);
        else {
          assert(tactics.cooldown(s, 1, "strike") > 34);
          console.log("Sweep complete, cooldown active", { time: s.time });
          finish();
        }
      }
    },
    close() { clearTimeout(timeout); },
  };
}

// Wait out the production cooldown before requesting both invalid positions.
// Otherwise a cooldown error could mask a host that accepts buildings on top of each other.
function denseMines(send, finish) {
  const mine = sim.catalog.mine;
  const gap = Math.ceil((mine.width + mine.width) * .325);
  const first = sim.BUILD_MIN, adjacent = first + gap;
  const buy = position => send({ type: "buy", id: "mine", position });
  const queued = new Set();
  let stage = "start", blocked, original, neighbor, baseline;
  const timeout = setTimeout(() => finish("Timed out during dense construction at " + stage), 25000);
  return {
    receive({ type, s, error }) {
      if (type === "error") {
        assert(stage === "same" || stage === "close", error);
        assert.equal(error, blocked, "Wrong reason for rejecting mine");
        console.log("Host rejected mine", stage, error);
        buy(stage === "same" ? adjacent - 1 : adjacent);
        stage = stage === "same" ? "close" : "second";
        return;
      }
      assert.equal(type, "state", error);
      const team = s.teams[1];
      const mines = s.units.filter(u => u.side === 1 && u.id === "mine");
      assert.equal(team.income, 12 + mines.length * mine.income);
      assert(team.queue.length <= 1 && mines.length <= 2);
      for (const q of team.queue) {
        assert.equal(q.id, "mine");
        assert(stage === "first" || stage === "second", "Invalid mine entered production");
        assert.equal(q.position, stage === "first" ? first : adjacent);
        queued.add(q.position);
      }
      for (const u of mines) {
        assert(queued.has(u.slot), "Mine built at an unconfirmed position");
        assert.equal(u.x, sim.WIDTH - u.slot, "Mine position was not mirrored");
      }
      if (stage === "start") {
        assert.equal(mines.length, 0);
        assert.equal(sim.spacing("mine", "mine"), gap);
        buy(first);
        stage = "first";
      } else if (stage === "first" && mines.length === 1 && !sim.buyCooldown(s, 1, "mine")) {
        original = mines[0].uid;
        blocked = sim.reason(s, 1, "mine", first);
        assert(blocked && blocked === sim.reason(s, 1, "mine", adjacent - 1));
        assert.equal(sim.reason(s, 1, "mine", adjacent), "");
        assert.equal(sim.previewSite(s, 1, "mine"), adjacent);
        baseline = { second: Math.floor(s.time), gold: team.gold };
        buy(first);
        stage = "same";
      } else if (stage === "second" && team.queue.length) {
        const earned = (Math.floor(s.time) - baseline.second) * team.income;
        assert.equal(team.gold, baseline.gold + earned - mine.cost, "Rejected orders cost gold");
      } else if (stage === "second" && mines.length === 2) {
        neighbor = mines.find(u => u.slot === adjacent).uid;
        assert.notEqual(original, neighbor);
        baseline = { second: Math.floor(s.time), gold: team.gold };
        console.log("Partially overlapping guest mines", { first, adjacent, gap, income: team.income });
        stage = "earn";
      } else if (stage === "earn" && Math.floor(s.time) > baseline.second) {
        assert.equal(team.gold - baseline.gold, (Math.floor(s.time) - baseline.second) * team.income);
        send({ type: "sell", uid: neighbor });
        stage = "sell";
      } else if (stage === "sell" && mines.length === 1) {
        assert.equal(mines[0].uid, original);
        assert.equal(mines[0].slot, first);
        const sale = s.events.find(e => e.type === "sell" && e.side === 1 && e.uid === neighbor);
        assert(sale && sale.x === sim.WIDTH - adjacent && sale.amount === Math.floor(mine.cost / 2));
        const earned = (Math.floor(sale.time) - baseline.second) * (team.income + mine.income)
          + (Math.floor(s.time) - Math.floor(sale.time)) * team.income;
        assert.equal(team.gold, baseline.gold + earned + sale.amount, "Wrong credited refund");
        assert.equal(sim.previewSite(s, 1, "mine"), adjacent);
        console.log("Neighbor sold, original mine intact", { refund: sale.amount, income: team.income });
        finish();
      }
    },
    close() { clearTimeout(timeout); },
  };
}

// Use only the remote player's public view. The phone owns all purchases and captures.
function expand(send, finish) {
  let stage = "start";
  const timeout = setTimeout(() => finish("Timed out during territory test at " + stage), 30000);
  const forward = 1430;
  return {
    receive({ type, s, error }) {
      assert.equal(type, "state", error);
      const team = s.teams[1];
      const mines = s.units.filter(u => u.side === 1 && u.id === "mine");
      assert(!Object.hasOwn(s.teams[0], "buildEdge"));
      assert.equal(team.income, 12 + mines.length * 10);
      if (stage === "start") {
        assert.equal(team.buildEdge, sim.BUILD_MAX);
        assert(sim.reason(s, 1, "mine", forward));
        const rifle = s.units.find(u => u.side === 1 && u.id === "rifle");
        send({ type: "move", ids: [rifle.uid], position: forward + 50 });
        send({ type: "buy", id: "mine", position: sim.BUILD_MIN });
        stage = "advance";
      } else if (stage === "advance" && team.buildEdge >= forward && !sim.buyCooldown(s, 1, "mine")) {
        assert.equal(mines.length, 1);
        assert.equal(sim.reason(s, 1, "mine", forward), "");
        send({ type: "buy", id: "mine", position: forward });
        stage = "build";
      } else if (stage === "build" && mines.length === 2) {
        const mine = mines.find(u => u.slot === forward);
        assert.equal(mine.x, sim.WIDTH - forward);
        console.log("Forward mine confirmed", { edge: team.buildEdge, slot: mine.slot, income: team.income });
        send({ type: "sell", uid: mine.uid });
        stage = "sell";
      } else if (stage === "sell" && mines.length === 1) {
        assert.equal(mines[0].slot, sim.BUILD_MIN);
        assert(s.events.some(e => e.type === "sell" && e.amount === sim.catalog.mine.cost / 2));
        console.log("Sale confirmed", { income: team.income, edge: team.buildEdge });
        finish();
      }
    },
    close() { clearTimeout(timeout); },
  };
}

function simulateHost(send, finish) {
  const s = sim.create({ ai: false });
  let attackAt, pursuit = false;
  let repairCheck;
  if (args.includes("--repair")) {
    assert.equal(sim.command(s, 1, { type: "buy", id: "tower", position: 850 }), "");
    sim.step(s, 5);
    s.teams[1].energy = 100;
    const group = s.units.filter(u => u.side === 1);
    const [tank, rifle, reinforcement, tower] = group;
    const positions = [760, 655, 525, 850];
    for (const [index, u] of group.entries()) {
      u.x = sim.WIDTH - positions[index];
      u.hp = Math.ceil(u.maxHp * .4);
    }
    sim.updateVision(s);
    const hp = group.map(u => u.hp);
    let cast, area;
    repairCheck = {
      start() {
        area = s.teams[1].repair;
        assert.deepEqual(area.ids, [tank.uid, rifle.uid, tower.uid]);
        cast = s.tick;
        assert.equal(sim.command(s, 1, { type: "move", ids: [tank.uid], position: 1160 }), "");
        assert.equal(sim.command(s, 1, { type: "move", ids: [reinforcement.uid], position: 690 }), "");
        console.log("Cast", area, "initial HP", hp);
      },
      tick() {
        const elapsed = (s.tick - cast) / 30;
        if (!Number.isInteger(elapsed)) return;
        const actual = group.map(u => u.hp);
        console.log(elapsed, "s, HP", actual, "positions", group.map(u => Math.round(sim.WIDTH - u.x)));
        assert.deepEqual(actual, group.map((u, i) => hp[i] + (u === reinforcement ? 0 : elapsed * Math.round(u.maxHp * .08))));
        if (elapsed === 5) {
          assert.ok(tank.x < area.left);
          assert.ok(reinforcement.x >= area.left && reinforcement.x <= area.right);
          assert.equal(s.teams[1].repair, null);
          console.log("Verified all five repair pulses after exit and entry");
          repairCheck = null;
        }
      },
    };
  }
  // Put a real guest one order away from a win after the old forced draw.
  if (args.includes("--overtime")) {
    sim.step(s, 180);
    for (const id of ["apocalypse","howitzer","bomber","behemoth","prismTank","fortress"]) {
      assert.equal(sim.command(s, 1, { type: "buy", id }), "");
    }
    sim.step(s, 46);
    assert.equal(s.winner, null);
    assert.deepEqual(s.teams.map(t => t.hp), [1600,1600]);
  }
  const snapshot = () => send({ type: "state", s: sim.playerView(s, 1) });
  snapshot();
  const start = performance.now() - s.tick * 1000 / 30;
  let timer = setTimeout(tick, 1000 / 30);
  function tick() {
    sim.step(s, 1 / 30);
    repairCheck?.tick();
    if (s.tick === attackAt) {
      const sniper = s.units.find(u => u.side === 0 && u.id === "sniper");
      assert.equal(sim.command(s, 0, { type: "attack", ids: [sniper.uid] }), "");
    }
    if (attackAt && s.tick > attackAt) {
      const tank = s.units.find(u => u.side === 1 && u.id === "tank" && u.post != null);
      if (!pursuit && tank?.counterUid && tank.x < tank.post) {
        console.log("Guest tank pursuing sniper", { time:s.time, hp:tank.hp });
        pursuit = true;
      }
      if (pursuit && tank && tank.x === tank.post && !tank.counterUid && !s.units.some(u => u.id === "sniper" && u.side === 0)) {
        console.log("Snipers eliminated, tank back on guard", { time:s.time, hp:tank.hp });
        attackAt = null;
      }
    }
    if (s.tick % 2 === 0 || s.winner !== null) snapshot();
    if (s.winner !== null) {
      console.log("Match ended", { time:s.time, winner:s.winner, hp:s.teams.map(team => team.hp) });
      return finish();
    }
    // Schedule against the match clock to avoid accumulating Windows timer drift.
    timer = setTimeout(tick, start + (s.tick + 1) * 1000 / 30 - performance.now());
  }
  return {
    receive(command) {
      assert(["buy", "attack", "sell", "strike", "move", "skill"].includes(command.type), "Unknown command");
      const reason = sim.command(s, 1, command);
      if (!reason && command.type === "skill" && command.id === "repair") repairCheck?.start();
      if (!reason && args.includes("--counter") && command.type === "buy" && command.id === "tank" && attackAt === undefined) {
        assert.equal(sim.command(s, 0, { type: "buy", id:"sniper" }), "");
        attackAt = s.tick + 90;
      }
      const site = command.position == null ? "" : " position=" + command.position;
      console.log(s.time.toFixed(1), command.type, (command.id ?? command.uid ?? "") + site, reason || "OK");
      if (reason) send({ type: "error", error: reason });
    },
    close() { clearTimeout(timer); },
  };
}

function connect(socket) {
  let pending = Buffer.alloc(0), session, heartbeat, finished = false;
  function finish(error) {
    if (finished) return;
    finished = true;
    clearInterval(heartbeat);
    session?.close();
    if (error) {
      console.error(error);
      process.exitCode = 1;
      socket.destroy();
    } else {
      socket.end();
    }
  }
  function send(msg) {
    const body = Buffer.from(JSON.stringify(msg));
    socket.write(Buffer.concat([word(body.length), body]));
  }
  socket.setNoDelay(true);
  socket.setTimeout(9000, () => finish("Peer timed out"));
  socket.on("error", error => finish(error.message));
  socket.on("end", () => finish(host && session ? null : "Peer left early"));
  socket.on("close", () => finish(host && session ? null : "Peer closed early"));
  socket.write(word(hello));
  socket.on("data", chunk => {
    try {
      pending = Buffer.concat([pending, chunk]);
      if (!session) {
        if (pending.length < 4) return;
        assert.equal(pending.readUInt32BE(), hello, "Wrong peer protocol");
        pending = pending.subarray(4);
        console.log("Connected as", host ? "host" : "guest");
        const guest = dense ? denseMines : defend ? defendFront : territory ? expand :
          raid ? airRaid : strike ? frontline : orders ? squadOrders : observeGuest;
        session = (host ? simulateHost : guest)(send, finish);
        heartbeat = setInterval(() => socket.write(word(0)), 2000);
      }
      while (pending.length >= 4) {
        const length = pending.readUInt32BE();
        assert(length <= 512 * 1024, "Frame too large");
        if (pending.length < 4 + length) return;
        if (length) session.receive(JSON.parse(pending.toString("utf8", 4, 4 + length)));
        pending = pending.subarray(4 + length);
      }
    } catch (error) {
      finish(error.message);
    }
  });
}

if (host) {
  const server = net.createServer(socket => {
    server.close();
    connect(socket);
  });
  server.listen(port, ip, () => console.log("Waiting for one guest at", ip, port));
} else {
  connect(net.connect(port, ip));
}
