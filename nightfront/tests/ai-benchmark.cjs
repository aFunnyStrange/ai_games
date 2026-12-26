"use strict";

// Run from nightfront with node tests/ai-benchmark.cjs --help.
const path = require("node:path");
const { availableParallelism } = require("node:os");
const { parseArgs } = require("node:util");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

// Exact same opening and army on every difficulty. Use only the player's view,
// pay normal prices and issue at most one command per second of game time.
const plans = {
  economy: {
    savings: 1800,
    opening: [
      ["mine", 240], ["mine", 284], ["tower", 875], ["tower", 832],
      ["factory", 548], ["mine", 328], ["tower", 789], ["mine", 372],
      ["factory", 598], ["mine", 416], ["mine", 460], ["factory", 648],
    ],
  },
  compact: {
    savings: 900,
    opening: [
      ["mine", 230], ["mine", 272], ["tower", 686], ["tower", 648],
      ["factory", 482], ["mine", 314], ["tower", 610], ["mine", 356], ["factory", 526],
    ],
  },
  industry: {
    savings: 900,
    opening: [
      ["mine",230], ["factory",544], ["mine",269], ["tower",865], ["mine",308],
      ["tower",829], ["factory",586], ["mine",347], ["tower",793], ["mine",386],
      ["factory",628], ["mine",425], ["factory",670], ["mine",464], ["factory",712],
      ["mine",503], ["factory",754],
    ],
  },
};
const army = [
  "apocalypse", "mortarCrew", "flak", "heli", "howitzer", "hunter", "fortress",
  "behemoth", "mortarCrew", "bomber", "prismTank", "rocket", "lancer", "bastion",
  "volley", "apocalypse", "mortarCrew", "fighter", "flak", "behemoth",
];
// A player invests at home, launches two or three heavy tanks and aircraft,
// then builds directly on captured ground and keeps pouring in replacements.
// The larger opening matches the 18 mines and 14 factories worth of income
// and production on the second screenshot before the economy rework.
function armoredPush(sim, seed, expansion = false) {
  const big = seed & 1;
  const opening = ["mine","factory","mine","mine","factory","mine","factory","mine","mine",
    "behemoth","fortress","apocalypse","carrier", ...(big ? ["prismTank","storm"] : [])];
  const reinforcements = big
    ? ["behemoth","carrier","apocalypse","fortress","prismTank","bastion","lancer","storm"]
    : ["tank","gunship","prismTank","fortress","apocalypse","carrier","behemoth","bastion"];
  const desired = expansion ? { mine:32, factory:20 } : { mine: big ? 18 : 16, factory: big ? 14 : 11 };
  let next = 0, recruit = 0, lastWave = -10, sitesSinceUnit = 0;
  const stats = { recruiting: null, attack: null, orders: 0, waves: 0, capturedBuilds: 0 };
  function decide(view) {
    const team = view.teams[0], troops = view.units.filter(u => !u.side);
    const home = troops.filter(u => u.holding && sim.catalog[u.id].speed);
    const buy = id => {
      const structure = !sim.catalog[id].speed;
      const pos = next < opening.length ? sim.BUILD_MIN + 20 : team.buildEdge - 210;
      const position = structure ? sim.previewSite(view, 0, id, pos) : undefined;
      if (position === null || sim.reason(view, 0, id, position)) return;
      if (structure) {
        if (position > sim.BUILD_MAX) stats.capturedBuilds++;
        sitesSinceUnit++;
      } else {
        sitesSinceUnit = 0;
        stats.recruiting ??= view.time;
        stats.orders++;
      }
      return { type: "buy", id, position };
    };
    if (next < opening.length) {
      const action = buy(opening[next]);
      if (action) next++;
      return action;
    }
    if (home.length && (!stats.waves ? !team.queue.length : view.time >= lastWave + 8)) {
      stats.waves++;
      stats.attack ??= view.time;
      lastWave = view.time;
      return { type: "attack" };
    }
    if (!stats.waves && team.queue.length) return;
    // The economic stress test continues investing from home even when
    // forced to fall back. Alternate construction and army replenishment.
    const nextSite = !expansion || sitesSinceUnit < 2;
    if ((expansion || team.buildEdge > sim.BUILD_MAX + 240) && nextSite && team.queue.length < 3) {
      const opened = troops.concat(team.queue);
      const count = id => opened.reduce((n, u) => u.id === id ? n + (u.stacks || 1) : n, 0);
      for (const id of ["factory","mine"]) {
        if (count(id) >= desired[id]) continue;
        const action = buy(id);
        if (action) return action;
      }
    }
    if (team.queue.length >= 3) return;
    for (let i = 0; i < reinforcements.length; i++) {
      const id = reinforcements[recruit % reinforcements.length];
      if (team.gold < sim.catalog[id].cost) return;
      recruit++;
      const action = buy(id);
      if (action) return action;
    }
  }
  return { decide, stats };
}

// Keep --assets comparisons usable with builds predating field fortifications.
function defensiveLine(sim, team) {
  return sim.defensePoint ? sim.defensePoint(team) : sim.LINES?.[team.line-1];
}

function place(sim, view, id, preferred) {
  // Keep defensive buildings on the active line on both the legacy map and
  // the new map. Industry goes behind them. Moving the camera is not an order.
  if (!sim.catalog[id].income && sim.LINES) {
    const line = defensiveLine(sim,view.teams[0]) ?? 350;
    preferred = Math.min(view.teams[0].buildEdge, line + preferred - 800);
  }
  return sim.previewSite(view, 0, id, preferred);
}

function player(sim, { opening, savings }) {
  let site = 0, recruit = 0, lastAttack = null;
  const stats = { recruiting: null, attack: null, orders: 0, waves: 0 };
  function decide(view) {
    const team = view.teams[0];
    if (site < opening.length) {
      const [id, preferred] = opening[site];
      const position = place(sim, view, id, preferred);
      if (position === null) { site++; return; }
      if (sim.reason(view, 0, id, position)) return;
      site++;
      return { type: "buy", id, position };
    }
    if (stats.recruiting === null) {
      if (team.queue.length || team.gold < savings) return;
      stats.recruiting = view.time;
    }
    const reserves = new Set(view.units.filter(u => u.side === 0 && u.holding).map(sim.unitKey));
    // Muster a large first wave. If pressure prevents a full group, commit
    // survivors after 35 seconds. Send reinforcements every 12 seconds.
    const push = lastAttack === null
      ? reserves.size >= 14 || view.time - stats.recruiting >= 35
      : view.time - lastAttack >= 12;
    if (push && reserves.size) {
      lastAttack = view.time;
      stats.attack ??= view.time;
      stats.waves++;
      return { type: "attack" };
    }
    const id = army[recruit % army.length];
    if (sim.reason(view, 0, id)) return;
    recruit++;
    stats.orders++;
    return { type: "buy", id };
  }
  return { decide, stats };
}

// The same seed gives each opponent the same player preferences and tap times.
// Only observations through playerView can change how a battle develops.
function casualPlayer(sim, seed) {
  let state = Math.imul(seed ^ 0x2468ace1, 0x85ebca6b) >>> 0 || 1;
  function roll(n) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return Math.floor((state >>> 0) / 4294967296 * n);
  }
  const pick = list => list[roll(list.length)];
  const rotation = pick([
    ["tank", "rocket", "heavy", "heli", "howitzer", "flak", "behemoth", "sniper"],
    ["smg", "mortarCrew", "apc", "medic", "rocket", "tank", "bomber", "heavy"],
    ["heli", "tank", "fighter", "rocket", "gunship", "hunter", "fortress", "howitzer"],
    ["behemoth", "sniper", "flak", "apocalypse", "mortarCrew", "lancer", "prismTank", "rocket"],
    ["heavy", "howitzer", "tank", "grenadier", "heli", "volley", "bomber", "flak"],
  ]);
  const layout = [...pick(["MMTFMTMF", "MTMMFTMF", "MFMTMTMF"])];
  if (roll(2)) layout.splice(6, 0, "T");
  const extraMines = roll(3);
  for (let i = 0; i < extraMines; i++) layout.push("M");
  if (roll(2)) layout.push("F");
  const sites = { M: 232 + roll(14), F: 500 + roll(12), T: 755 + roll(130) };
  const alternate = pick(["tower", "tower", "bunker", "cannon", "flakTower"]);
  let towers = 0;
  const opening = layout.map(type => {
    const position = sites[type];
    sites[type] += type === "T" ? -50 : 44;
    const id = type === "M" ? "mine" : type === "F" ? "factory" : ++towers === 3 ? alternate : "tower";
    return [id, position];
  });
  const guards = pick([0, 0, 1, 2, 3]);
  for (let i = 0; i < guards; i++) {
    opening.splice(2 + 3 * i, 0, [pick(["rifle", "rocket", "tank", "heavy", "smg"])]);
  }
  const savings = guards ? pick([0, 200, 350]) : pick([350, 550, 800]);
  const waveSize = 5 + roll(4), interval = 13 + roll(11), firstPush = 42 + roll(18);
  const favorite = pick(["haste", "drop", "repair"]);
  const profile = { opening, savings, rotation, firstPush, waveSize, interval, favorite };
  const stats = { recruiting: null, attack: null, orders: 0, waves: 0, skills: 0, profile };
  let nextTap = roll(3), nextAttack = firstPush, lastDefense = -10;
  let index = 0, recruit = 0, saving = true;
  function decide(view) {
    if (view.time < nextTap) return;
    // Draw once per attempt even if that action is skipped on this difficulty.
    nextTap = view.time + 1 + roll(3);
    const trySkill = roll(3) === 0, reserve = pick(["rifle", "heavy", "tank", "rocket"]);
    const team = view.teams[0];
    const enemy = view.units.filter(u => u.side === 1);
    const line = defensiveLine(sim,team) ?? (sim.LINES ? 350 : 800);
    const pressure = enemy.some(u => u.x < line+320);
    const ready = new Set(view.units.filter(u => !u.side && u.holding && !u.returning &&
      sim.catalog[u.id].speed).map(sim.unitKey));
    if (enemy.length && trySkill) {
      const id = team.energy >= 100 ? "strike" : favorite;
      const action = { type: "skill", id };
      if (id === "repair") {
        const hurt = view.units.find(u => !u.side && !u.returning && u.hp < u.maxHp);
        if (hurt) action.position = hurt.x;
      }
      if ((id !== "repair" || action.position != null) &&
          !globalThis.Tactics.reason(view, 0, id, action.position)) {
        stats.skills++;
        return action;
      }
    }
    if (view.time >= nextAttack && ready.size &&
        (stats.waves || ready.size >= waveSize || view.time >= firstPush + 15)) {
      stats.attack ??= view.time;
      stats.waves++;
      nextAttack = view.time + interval;
      return { type: "attack" };
    }
    if (team.queue.length >= 3) return;
    function train(id) {
      stats.recruiting ??= view.time;
      stats.orders++;
      return { type: "buy", id };
    }
    if (pressure && ready.size < 5 && view.time - lastDefense >= 8) {
      const id = enemy.some(u => u.y) ? "flak" : reserve;
      if (!sim.reason(view, 0, id)) {
        lastDefense = view.time;
        return train(id);
      }
    }
    if (index < opening.length) {
      const [id, preferred] = opening[index];
      const position = preferred == null ? undefined : place(sim, view, id, preferred);
      if (position === null) { index++; return; }
      if (sim.reason(view, 0, id, position)) return;
      index++;
      return preferred == null ? train(id) : { type: "buy", id, position };
    }
    if (saving && !pressure && team.gold < savings) return;
    saving = false;
    const id = rotation[recruit % rotation.length];
    if (sim.reason(view, 0, id)) return;
    recruit++;
    return train(id);
  }
  return { decide, stats };
}

// These players have the same controls as a phone guest. A decision is one
// tap, one drag or one group order. Neither needs the hidden simulation state.
function fieldPlayer(sim, seed, skilled) {
  const cards = sim.catalog, tactics = globalThis.Tactics;
  const variant = (seed >>> 0) % 3;
  const opening = skilled
    ? ["mine","factory","mine","rocket","mine","factory","tank","mine","mortarCrew","flak","radar"]
    : ["mine","mine","factory","heavy","mine","tank","factory","rocket","mine","fighter","bomber"];
  const rotation = (skilled ? [
    ["behemoth","volley","sniper","bastion","apocalypse","mortarCrew","fighter","hunter","prismTank","bomber","carrier","howitzer"],
    ["tank","fighter","howitzer","behemoth","rocket","volley","fortress","sniper","bomber","apocalypse","flak","prismTank"],
    ["mortarCrew","apocalypse","bastion","psychic","volley","carrier","fighter","behemoth","hunter","bomber","prismTank","howitzer"],
  ] : [
    ["tank","heavy","fighter","rocket","behemoth","bomber","flak","mortarCrew","apocalypse","sniper"],
    ["rocket","apocalypse","fighter","bomber","heavy","prismTank","howitzer","behemoth","hunter"],
    ["tank","mortarCrew","heavy","bomber","behemoth","fighter","grenadier","flak","howitzer","apocalypse"],
  ])[variant];
  const profile = { opening, rotation, mines: (skilled ? 24 : 12) + 2*variant,
    factories: (skilled ? 13 : 6) + variant, interval: (skilled ? 10 : 14) + variant };
  const stats = { recruiting:null, attack:null, orders:0, waves:0, skills:0, skillUses:{},
    supplyOrders:0, purchases:{}, profile };
  let cursor = 0, recruit = 0, nextWave = 43 + variant*3, nextSkill = 0, nextSite = 0;
  let nextTap = 0, taps = 0, runner, rememberedAir = 0, lastDefense = -30;
  function decide(view) {
    const { time, supply } = view;
    if (time < nextTap) return;
    // A player who is also panning and changing tabs occasionally needs an
    // extra second. Never accelerate inputs to catch up on a missed tap.
    nextTap = time + 1 + (++taps % (skilled ? 6 : 3) === 0 ? 1 : 0);
    const team = view.teams[0], own = view.units.filter(u => !u.side);
    const enemy = view.units.filter(u => u.side);
    const line = Math.min(team.buildEdge, defensiveLine(sim,team) ?? 335);
    const raiders = enemy.filter(u => cards[u.id].speed && u.x <= line + 580);
    const pressure = raiders.some(u => !cards[u.id].flyby);
    if (enemy.some(u => u.y)) rememberedAir = time + 20;
    const squads = [...new Map(own.filter(u => cards[u.id].speed && !u.returning)
      .map(u => [sim.unitKey(u),u])).values()];
    const count = Object.create(null);
    for (const u of [...own.filter(u => !cards[u.id].speed),...squads,...team.queue]) {
      count[u.id] = (count[u.id] || 0) + (u.stacks || 1);
    }
    const number = (...ids) => ids.reduce((n,id) => n + (count[id] || 0),0);
    if (skilled && supply && supply.blockedSide !== 0 && supply.side !== 0 &&
        runner?.start !== supply.start && !pressure) {
      const eta = u => Math.abs(u.x-supply.x) / cards[u.id].speed;
      const unit = squads.filter(u => !u.y && !cards[u.id].arc && !u.counterUid &&
        cards[u.id].damage && (u.holding || u.guard || u.x <= supply.x) &&
        eta(u) + time + 2 < supply.expiresAt).sort((a,b) => eta(a)-eta(b))[0];
      if (unit) {
        runner = { start:supply.start, key:sim.unitKey(unit) };
        stats.supplyOrders++;
        return { type:"move", ids:[unit.uid], position:supply.x };
      }
    }
    const ready = squads.filter(u => (u.holding || u.guard || u.destination != null) &&
      !(runner && runner.start === supply?.start && runner.key === sim.unitKey(u)));
    if (time >= nextSkill && team.energy >= 40) {
      const front = sim.front(view,0);
      const targets = enemy.filter(u => Math.abs(u.x-front) < 480);
      const engaged = squads.filter(u => targets.some(v => Math.abs(u.x-v.x) <= cards[u.id].range + 50));
      const cast = (id,min = 0) => {
        if (tactics.reason(view,0,id)) return;
        const spot = min ? tactics.plan(view,0,id) : {};
        if (min && (!Number.isFinite(spot.position) || spot.restored < min)) return;
        if (tactics.reason(view,0,id,spot.position)) return;
        stats.skills++;
        stats.skillUses[id] = (stats.skillUses[id] || 0) + 1;
        nextSkill = time + (skilled ? 5 : 32);
        return { type:"skill", id, position:spot.position };
      };
      const fighting = engaged.length >= 2;
      let action;
      if (skilled) {
        const incoming = view.teams[1].strike || targets.some(u => cards[u.id].suicide || u.id === "bomber");
        action = (incoming && cast("shield",220)) ||
          (fighting && cast("emp",3)) || cast("repair",200) ||
          (targets.filter(u => !u.y).length >= 5 && cast("strike")) ||
          (fighting && cast("shield",360)) ||
          (fighting && team.hasteUntil <= time && cast("haste")) ||
          (targets.length && engaged.length < 2 && cast("drop"));
      } else {
        action = (targets.length >= 3 && cast("strike")) ||
          (fighting && cast("haste")) || (pressure && cast("drop"));
      }
      if (action) return action;
    }
    if (time >= nextWave && ready.length) {
      const hold = pressure && ready.length < raiders.length + 2 && time < sim.OVERTIME;
      const force = hold ? ready.filter(u => cards[u.id].flyby || cards[u.id].suicide) : ready;
      if (force.length && (stats.waves || force.length >= 5 || time >= nextWave + 12)) {
        stats.attack ??= time;
        stats.waves++;
        nextWave = time + profile.interval;
        return { type:"attack", ids:force.map(u => u.uid) };
      }
    }
    if (team.queue.length >= 3) return;
    function buy(id, preferred) {
      const d = cards[id];
      const position = d.speed ? undefined : sim.previewSite(view,0,id,preferred);
      if (position === null || sim.reason(view,0,id,position)) return;
      if (d.speed) {
        stats.recruiting ??= time;
        stats.orders++;
      }
      stats.purchases[id] = (stats.purchases[id] || 0) + 1;
      return { type:"buy", id, position };
    }
    if (cursor < opening.length) {
      const id = opening[cursor];
      const order = buy(id,id === "radar" ? line - 310 : sim.BUILD_MIN + 65);
      if (order) cursor++;
      return order;
    }
    const air = rememberedAir > time;
    const antiAir = number("fighter","bastion","flak");
    const siege = number("mortarCrew","volley","howitzer");
    if (pressure && time - lastDefense >= 10) {
      const counter = air && !antiAir ? "fighter" :
        raiders.filter(u => !u.y).length >= 4 ? "ram" :
        raiders.some(u => cards[u.id].kind === "armor") ? "hunter" : "mortarCrew";
      const order = buy(counter);
      if (order) { lastDefense = time; return order; }
    }
    if (time >= nextSite && time < sim.OVERTIME - 25 && (!pressure || squads.length >= 5)) {
      const mines = number("mine"), factories = number("factory");
      // Add a second set of defenses after losing a line. Invest at the rear
      // without reading enemy buildings through the fog.
      const nearby = own.filter(u => !cards[u.id].speed && !u.line && cards[u.id].damage &&
        Math.abs(u.slot-line) < 450);
      const defense = (air && !nearby.some(u => cards[u.id].airOnly)) ? "sam" :
        nearby.some(u => u.id === "battery") ? "prism" : "battery";
      const site = !number("radar") ? "radar" :
        nearby.length < (skilled ? 2 : 1) ? defense :
        factories < profile.factories && (mines >= factories*2 || mines >= profile.mines || team.gold > 700) ? "factory" :
        mines < profile.mines ? "mine" : null;
      if (site) {
        const order = buy(site, cards[site].income ? sim.BUILD_MIN+60 : site === "radar" ? line-355 : line+95);
        if (order) {
          nextSite = time + (skilled ? 5 : 9);
          return order;
        }
      }
    }
    if (skilled) {
      const order = (air && antiAir < Math.max(1,squads.length/6) && (buy("fighter") || buy("bastion"))) ||
        (!number("behemoth","apocalypse","tank") && (buy("behemoth") || buy("tank"))) ||
        (enemy.some(u => u.line) && siege < Math.max(2,squads.length/5) && (buy("volley") || buy("howitzer"))) ||
        (siege && !number("sniper","scout","drone") && buy("sniper"));
      if (order) return order;
    }
    // Save for the next planned unit when short of cash. If only a cooldown
    // prevents it, another member of the same formation can be ordered now.
    for (let i=0; i<rotation.length; i++) {
      const id = rotation[(recruit+i)%rotation.length];
      if (sim.buyCooldown(view,0,id)) continue;
      const order = buy(id);
      if (order) recruit = (recruit+i+1)%rotation.length;
      return order;
    }
  }
  return { decide,stats };
}

function combinedPlayer(sim,seed) { return fieldPlayer(sim,seed,true); }
function assaultPlayer(sim,seed) { return fieldPlayer(sim,seed,false); }

// Both players build an economy and use the same deployment controls. The
// difference is how they pick a card when it is time to reinforce the line.
function improvisedPlayer(sim, seed, fallback, allowFill=true, tapScale=1) {
  const cards = sim.catalog, mobile = Object.keys(cards).filter(id => cards[id].speed);
  const cheap = mobile.filter(id => cards[id].cost <= 175 && cards[id].damage);
  let rng = Math.imul(seed ^ 0x3d801abc, 0x85ebca6b) >>> 0 || 1;
  function roll(n) {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return Math.floor((rng >>> 0)/4294967296*n);
  }
  const pick = xs => xs[roll(xs.length)];
  const profile = {
    opening:pick([
      ["mine","mine","factory","unit","mine","unit","factory","mine"],
      ["mine","factory","mine","unit","mine","factory","unit","mine"],
    ]),
    mines:15+roll(6), factories:8+roll(4), buildDelay:7+roll(4),
    firstPush:35+roll(12), interval:11+roll(6), preferred:pick(["inf","armor","air"]),
    main:pick([["apocalypse","behemoth","prismTank"],["fortress","apocalypse","carrier"],
      ["behemoth","volley","apocalypse"],["prismTank","fortress","storm"]]),
    skill:pick(["haste","drop","strike"]), queue:3+roll(2),
  };
  const stats = { recruiting:null, attack:null, orders:0, waves:0, charges:0, skills:0,
    purchases:{}, skillUses:{}, mainOrders:0, filling:{gold:0,cooldown:0}, profile };
  let cursor=0, nextTap=roll(2), nextWave=profile.firstPush, nextBuild=0;
  let nextSkill=0, chargeAt, saveUntil=0;
  function decide(view) {
    const {time} = view;
    if (time < nextTap || view.winner !== null) return;
    nextTap = time + tapScale * pick([1,1,1,1,2,2,3]);
    const team = view.teams[0], own = view.units.filter(u=>!u.side), enemy = view.units.filter(u=>u.side);
    const line = Math.min(team.buildEdge,defensiveLine(sim,team) ?? 335);
    const pressure = enemy.some(u=>cards[u.id].speed && !cards[u.id].flyby && u.x < line+550);
    const ready = own.filter(u=>cards[u.id].speed && !cards[u.id].suicide && !u.returning && u.holding);
    const groups = new Set(ready.map(sim.unitKey)).size;
    if (sim.chargeCount(view,0)) {
      chargeAt ??= time + 6;
      if (pressure || time >= chargeAt) {
        chargeAt = undefined;
        stats.charges++;
        return {type:"charge"};
      }
    } else chargeAt = undefined;
    if (groups && time >= nextWave && (groups >= 3 || !pressure || time >= nextWave+8)) {
      stats.attack ??= time;
      stats.waves++;
      nextWave = time+profile.interval;
      if (chargeAt !== undefined) chargeAt = time+2;
      return {type:"attack"};
    }
    if (enemy.length && time >= nextSkill && team.energy >= 45) {
      const front = sim.front(view,0);
      const close = enemy.filter(u=>Math.abs(u.x-front)<480);
      if (close.length || pressure) {
        const id = team.energy >= 100 && close.filter(u=>!u.y).length >= 3 ? "strike" :
          pressure ? "drop" : profile.skill;
        if (!globalThis.Tactics.reason(view,0,id)) {
          nextSkill = time+19+roll(12);
          stats.skills++;
          stats.skillUses[id] = (stats.skillUses[id] || 0)+1;
          return {type:"skill",id};
        }
      }
    }
    if (team.queue.length >= profile.queue) return;
    function buy(id,position) {
      if (cards[id].speed) {
        stats.recruiting ??= time;
        stats.orders++;
      }
      stats.purchases[id] = (stats.purchases[id] || 0)+1;
      return {type:"buy",id,position};
    }
    function build(id) {
      const x = cards[id].income ? sim.BUILD_MIN+40 : line+80;
      const position = sim.previewSite(view,0,id,x);
      if (position !== null && !sim.reason(view,0,id,position)) return buy(id,position);
    }
    function train() {
      if (!fallback) {
        // A preferred unit tab biases some taps. Every currently playable
        // mobile card can be chosen, including both kinds of charge.
        const legal = mobile.filter(id => !sim.reason(view,0,id));
        if (!legal.length) return;
        const tab = legal.filter(id => cards[id].kind === profile.preferred);
        return buy(pick(tab.length && roll(3) === 0 ? tab : legal));
      }
      const main = profile.main[stats.mainOrders % profile.main.length];
      if (!sim.reason(view,0,main)) {
        stats.mainOrders++;
        saveUntil = 0;
        return buy(main);
      }
      if (!allowFill) return;
      const cooling = sim.buyCooldown(view,0,main) > 0;
      if (!cooling && team.gold >= cards[main].cost) return;
      // After a stopgap, allow a few seconds for income to catch up. Never
      // withhold an affordable main unit or leave a breached line waiting.
      if (!pressure && !cooling && time < saveUntil) return;
      const legal = cheap.filter(id => !sim.reason(view,0,id));
      if (!legal.length) return;
      const aa = enemy.some(u=>u.y) ? legal.filter(id=>cards[id].air) : [];
      const pool = aa.length && roll(2) ? aa : legal;
      const tab = pool.filter(id=>cards[id].kind === profile.preferred);
      stats.filling[cooling ? "cooldown" : "gold"]++;
      saveUntil = time+4;
      return buy(pick(tab.length && roll(3) === 0 ? tab : pool));
    }
    if (cursor < profile.opening.length) {
      const step = profile.opening[cursor];
      const order = step === "unit" ? train() : build(step);
      if (order) cursor++;
      return order;
    }
    if (time >= nextBuild && time < sim.OVERTIME-20) {
      const sites = [...own.filter(u=>!cards[u.id].speed),...team.queue];
      const count = id => sites.reduce((n,u)=>n+(u.id===id ? u.stacks||1 : 0),0);
      const mines = count("mine"), factories = count("factory");
      const defended = sites.some(u=>!u.line && !cards[u.id].speed && cards[u.id].damage &&
        Math.abs((u.slot ?? u.position)-line) < 450);
      const id = !defended ? (enemy.some(u=>u.y) ? "sam" : "tower") :
        factories < profile.factories && (mines >= 2*factories+1 || mines >= profile.mines) ? "factory" :
        mines < profile.mines ? "mine" : null;
      if (id && (!pressure || groups >= 2 || !defended || time >= nextBuild+8)) {
        const order = build(id);
        if (order) {
          nextBuild = time+profile.buildDelay;
          return order;
        }
        if (!pressure && team.gold < cards[id].cost) return;
      }
    }
    return train();
  }
  return {decide,stats};
}

function randomPlayer(sim,seed) { return improvisedPlayer(sim,seed,false); }
function fallbackPlayer(sim,seed,allowFill=true) { return improvisedPlayer(sim,seed,true,allowFill); }
const fieldPlans = { combined:combinedPlayer, assault:assaultPlayer, random:randomPlayer, fallback:fallbackPlayer };
function createPlayer(sim,plan,seed) {
  if (Object.hasOwn(fieldPlans,plan)) return fieldPlans[plan](sim,seed);
  if (plan === "casual") return casualPlayer(sim,seed);
  if (plan === "airarmor" || plan === "expansion") return armoredPush(sim,seed,plan === "expansion");
  return player(sim,plans[plan]);
}

const candidates = ["combined","siege","wings","disrupt","adaptive"];
const opponents = ["airarmor","industry","casual"];
function run(sim, { level, seed, seconds, plan, doctrine }) {
  const s = sim.create({ ai: true, difficulty: level, seed });
  const towers = s.units.filter(u => u.side === 0 && u.line);
  if (s.difficulty !== level) throw Error("模拟器未支持难度 " + level);
  if (doctrine && doctrine !== "adaptive") {
    // The four comparison arms keep their assigned plan throughout a match.
    s.ai.plan = doctrine;
    s.ai.reviewAt = seconds + 1;
  }
  const policy = createPlayer(sim,plan,seed);
  const telemetry = [], breakthroughs = [], reviews = [];
  let reviewAt;
  const last = s.teams.map(t => t.line);
  let contact = null;
  while (s.winner === null && s.time < seconds) {
    const action = policy.decide(sim.playerView(s, 0));
    if (action) {
      const error = sim.command(s, 0, action);
      if (error) throw Error(JSON.stringify({ level, seed, time: s.time, action, error }));
    }
    // Sim.step processes every 30 Hz tick. Inspect early frames twice per
    // second so even rapidly expired automatic tracers still count.
    if (contact === null) {
      sim.step(s, .5);
      contact = s.events.find(e => e.type === "shot")?.time ?? null;
      sim.step(s, .5);
      contact ??= s.events.find(e => e.type === "shot")?.time ?? null;
    } else sim.step(s, 1);
    if (s.ai.scores && s.ai.reviewAt !== reviewAt) {
      reviews.push([s.time, s.ai.plan, s.ai.best]);
      reviewAt = s.ai.reviewAt;
    }
    for (const t of s.teams) {
      if (t.line > last[t.side]) {
        breakthroughs.push([s.time, t.side, t.line - 1]);
        last[t.side] = t.line;
      }
    }
    if (s.time % 60 === 0 || s.winner !== null) {
      telemetry.push({ time: s.time, income: s.teams.map(t => t.income),
        army: s.teams.map(t => sim.armyCount(s,t.side)), rate: s.teams.map(t => +sim.productionRate(s,t.side).toFixed(2)),
        lines: s.teams.map(t => t.line), edge: s.teams.map(t => t.buildEdge) });
    }
  }
  const result = s.winner === null ? "timeout" : ["win", "loss", "draw"][s.winner];
  // Measure destruction on a partially broken line, not just the final blow.
  const progress = s.teams.map(t => {
    const line = t.line || 1;
    if (line > 3 || !towers.length) return line - t.hp / t.maxHp;
    const remaining = s.units.reduce((sum,u) => sum + (u.side === t.side && u.line === line ? u.hp : 0),0);
    const max = towers.reduce((sum,u) => sum + (u.line === line ? u.maxHp : 0),0);
    return line - remaining / max;
  });
  const frontDelta = progress[0] - progress[1];
  // A victory is always worth more than even three complete lines destroyed
  // without finishing the game. Duration only breaks ties between close wins.
  const score = (s.winner === 1 ? 6 : s.winner === 0 ? -6 : 0) + frontDelta +
    (s.winner === 1 ? .5 * (1 - s.time / seconds) : 0);
  return { plan, level, seed, doctrine, result, contact, ...policy.stats, duration: s.time,
    hp: s.teams.map(t => t.hp), aiOrders:s.teams[1].stats.orders, breakthroughs, telemetry, reviews, frontDelta, score };
}

function batch({ assets, tasks }) {
  require(path.join(assets, "tactics.js"));
  require(path.join(assets, "sim.js"));
  return tasks.map(task => run(globalThis.Sim, task));
}

function report(rows, levels, options) {
  if (options.json) return console.log(JSON.stringify(rows, null, 2));
  const fmt = value => value == null ? "-" : value.toFixed(1);
  const mean = (group, field) => {
    const values = group.map(r => r[field]).filter(v => v !== null);
    return values.length ? fmt(values.reduce((a, b) => a + b) / values.length) : "-";
  };
  if (options.search) {
    console.log("噩梦战术对比 · 每组使用相同种子与相同玩家，限时 " + options.seconds + " 秒");
    console.log("阵容  电脑胜/负/平/未决  平均净突破  平均秒数  得分");
    for (const doctrine of candidates) {
      const group = rows.filter(r => r.doctrine === doctrine);
      const counts = ["loss","win","draw","timeout"].map(outcome => group.filter(r => r.result === outcome).length);
      console.log([doctrine,counts.join("/"),mean(group,"frontDelta"),mean(group,"duration"),
        (group.reduce((n,r) => n+r.score,0)/group.length).toFixed(3)].join("\t"));
      if (options.detail) for (const row of group) console.log(row.plan,row.seed,row.result,
        fmt(row.duration),fmt(row.score),JSON.stringify(row.breakthroughs));
    }
    return;
  }
  if (options.plan === "casual") {
    console.log("casual 模拟手机玩家，4～6 矿、2～3 厂、2～3 座工事，每 1～3 秒尝试操作一次，限时 " + options.seconds + " 秒");
  } else if (options.plan === "airarmor") {
    console.log("airarmor 模拟先发育、攒 2～3 坦克和 2～3 飞机全军出击、在占地上扩产，限时 " + options.seconds + " 秒");
  } else if (options.plan === "expansion") {
    console.log("expansion 机甲空军扩产，目标 32 矿、20 厂，限时 " + options.seconds + " 秒");
  } else if (options.plan === "combined") {
    console.log("combined 混编攻城、防空、争夺补给和持续扩产，限时 " + options.seconds + " 秒");
  } else if (options.plan === "assault") {
    console.log("assault 步兵班、坦克和掠袭飞机推进，中等规模经济，限时 " + options.seconds + " 秒");
  } else if (options.plan === "random" || options.plan === "fallback") {
    const style = options.plan === "random" ? "从当前可造兵种随机购买" : "优先主力，冷却或缺钱时用廉价部队补位";
    console.log(options.plan,style+"，持续扩产、全军出击、自爆冲锋，限时 " + options.seconds + " 秒");
  } else {
    const { opening, savings } = plans[options.plan];
    const count = id => opening.filter(([building]) => id === building).length;
    console.log(options.plan + " 玩家 " + count("mine") + " 矿 " + count("factory") + " 厂 " +
      count("tower") + " 机枪塔，存 " + savings + " 金后征兵，限时 " + options.seconds + " 秒");
  }
  console.log("难度  玩家胜/负/平/未决  胜率  首次开火  开始购兵  首攻  出击局数  平均对局秒");
  for (const level of levels) {
    const group = rows.filter(r => r.level === level);
    const counts = ["win", "loss", "draw", "timeout"].map(outcome => group.filter(r => r.result === outcome).length);
    const launched = group.filter(r => r.attack !== null).length;
    console.log([level, counts.join("/"), fmt(100 * counts[0] / group.length) + "%",
      mean(group, "contact"), mean(group, "recruiting"), mean(group, "attack"),
      launched + "/" + group.length, mean(group, "duration")].join("\t"));
  }
  if (options.detail) {
    console.log("难度\t种子\t结果\t开火\t购兵\t首攻\t时长\t双方基地耐久");
    for (const r of rows) console.log([r.level, r.seed, r.result, fmt(r.contact), fmt(r.recruiting),
      fmt(r.attack), fmt(r.duration), r.hp.join("/")].join("\t"));
    if (["random","fallback"].includes(options.plan)) for (const r of rows) {
      console.log("难度",r.level,"种子",r.seed,"生产",r.orders,"全军出击",r.waves,"冲锋",r.charges,
        "技能",r.skills,r.plan === "fallback" ? "主力/冷却补位/缺钱补位 "+[r.mainOrders,r.filling.cooldown,r.filling.gold].join("/") : "",
        JSON.stringify(r.purchases));
    }
    if (["airarmor","expansion"].includes(options.plan)) for (const r of rows) {
      const at = r.telemetry.find(t => t.time === 180) || r.telemetry.at(-1);
      const peak = [0,1].map(i => Math.max(...r.telemetry.map(t => t.income[i])));
      console.log("难度",r.level,"种子",r.seed,"前沿建造",r.capturedBuilds,"第",fmt(at.time),"秒双方收入",at.income.join("/"),
        "生产倍率",at.rate.join("/"),"整分采样最高收入",peak.join("/"),"突破时间/失守方/防线",JSON.stringify(r.breakthroughs));
    }
  }
}

function integer(text, low, high) {
  const n = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(n) || n < low || n > high) {
    throw Error("期望 " + low + "～" + high + " 的整数，收到 " + text);
  }
  return n;
}

async function main() {
  const { values: options } = parseArgs({ options: {
    levels: { type: "string", default: "0,1,2,3,4" }, seeds: { type: "string" },
    count: { type: "string" }, seconds: { type: "string", default: "1200" },
    plan: { type: "string" }, search: { type: "boolean" },
    assets: { type: "string", default: path.join(__dirname, "../app/src/main/assets") },
    jobs: { type: "string" }, detail: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean" },
  } });
  if (options.help) {
    console.log("node tests/ai-benchmark.cjs [--levels 0,1,2,3,4] [--count 2 | --seeds 1,5,23] [--seconds 1200]");
    console.log("  [--plan economy|compact|industry|casual|airarmor|expansion|combined|assault|random|fallback] [--search] [--assets 目录] [--jobs 并发数] [--detail | --json]");
    console.log("random 随机购买当前可造兵种。fallback 优先昂贵主力，冷却或缺钱时派廉价部队顶线。");
    console.log("combined 持续扩产、攻城防空、争补给、按局势放技能。assault 用步兵班、坦克与掠袭飞机推进，较少施放技能。");
    console.log("economy 采用 6 矿 3 厂并存 1800 金。compact 的 4 矿 2 厂和 industry 的 8 矿 6 厂都存 900 金。");
    console.log("casual 按种子改变开局、混编和技能。airarmor 攒坦克和飞机推进后就地扩产。expansion 继续扩产至 32 矿 20 厂。");
    console.log("--search 在噩梦档比较四种固定战术与动态决策，默认对阵 airarmor、industry、casual。指定 --plan 可仅测一种对手。");
    console.log("胜率为玩家获胜局数除以总局数。时间取发生该事件各局的均值，未决局按限时计入平均时长。");
    return;
  }
  const study = options.search && !options.plan ? opponents : [options.plan ??= "economy"];
  if (options.plan && !Object.hasOwn(fieldPlans,options.plan) &&
      !["casual","airarmor","expansion"].includes(options.plan) && !Object.hasOwn(plans, options.plan)) {
    throw Error("--plan 可选 economy、compact、industry、casual、airarmor、expansion、combined、assault、random 或 fallback");
  }
  if (options.seeds !== undefined && options.count !== undefined) throw Error("--count 与 --seeds 只能指定一项");
  const list = (text, max) => [...new Set(text.split(",").map(v => integer(v, 0, max)))];
  const levels = options.search ? [4] : list(options.levels, 4);
  const seeds = options.seeds === undefined
    ? Array.from({ length: integer(options.count ?? "2", 1, 10000) }, (_, i) => Math.imul(i + 1, 0x9e3779b9) >>> 0)
    : list(options.seeds, 0xffffffff);
  const seconds = integer(options.seconds, 220, 3600);
  const variants = options.search ? candidates : [undefined];
  const tasks = seeds.flatMap(seed => levels.flatMap(level => study.flatMap(plan =>
    variants.map(doctrine => ({ level,seed,seconds,plan,doctrine })))));
  const assets = path.resolve(options.assets);
  const jobs = Math.min(tasks.length, options.jobs ? integer(options.jobs, 1, 64) : Math.min(6, availableParallelism()));
  const groups = Array.from({ length: jobs }, () => []);
  tasks.forEach((task, i) => groups[i % jobs].push(task));
  const results = await Promise.all(groups.map(tasks => {
    if (jobs === 1) return batch({ assets, tasks });
    return new Promise((resolve, reject) => {
      const worker = new Worker(__filename, { workerData: { assets, tasks } });
      worker.once("message", resolve);
      worker.once("error", reject);
    });
  }));
  const rows = results.flat().sort((a, b) => a.level - b.level || a.seed - b.seed);
  report(rows, levels, options);
}

module.exports = { run, player, plans, armoredPush, casualPlayer, combinedPlayer, assaultPlayer,
  randomPlayer, fallbackPlayer, createPlayer, improvisedPlayer };
if (require.main === module) {
  if (!isMainThread) parentPort.postMessage(batch(workerData));
  else main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
