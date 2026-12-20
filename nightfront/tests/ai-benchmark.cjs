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
function player(sim, { opening, savings }) {
  let site = 0, recruit = 0, lastAttack = null;
  const stats = { recruiting: null, attack: null, orders: 0, waves: 0 };
  function decide(view) {
    const team = view.teams[0];
    if (site < opening.length) {
      const [id, preferred] = opening[site];
      const position = sim.previewSite(view, 0, id, preferred);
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
    const pressure = enemy.some(u => u.x < 1120);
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
      const position = preferred == null ? undefined : sim.previewSite(view, 0, id, preferred);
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

function run(sim, { level, seed, seconds, plan }) {
  const s = sim.create({ ai: true, difficulty: level, seed });
  if (s.difficulty !== level) throw Error("模拟器未支持难度 " + level);
  const policy = plan === "casual" ? casualPlayer(sim, seed) : player(sim, plans[plan]);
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
  }
  const result = s.winner === null ? "timeout" : ["win", "loss", "draw"][s.winner];
  return { plan, level, seed, result, contact, ...policy.stats, duration: s.time, hp: s.teams.map(t => t.hp) };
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
  if (options.plan === "casual") {
    console.log("casual 模拟手机玩家，4～6 矿、2～3 厂、2～3 座工事，每 1～3 秒尝试操作一次，限时 " + options.seconds + " 秒");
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
    count: { type: "string" }, seconds: { type: "string", default: "240" },
    plan: { type: "string", default: "economy" },
    assets: { type: "string", default: path.join(__dirname, "../app/src/main/assets") },
    jobs: { type: "string" }, detail: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean" },
  } });
  if (options.help) {
    console.log("node tests/ai-benchmark.cjs [--levels 0,1,2,3,4] [--count 8 | --seeds 1,5,23] [--seconds 240]");
    console.log("  [--plan economy|compact|industry|casual] [--assets 目录] [--jobs 并发数] [--detail | --json]");
    console.log("economy 采用 6 矿 3 厂并存 1800 金。compact 的 4 矿 2 厂和 industry 的 8 矿 6 厂都存 900 金。");
    console.log("casual 按种子模拟多种开局、混编出兵和技能，建议 --count 60。同一种子在各难度使用相同计划。");
    console.log("胜率为玩家获胜局数除以总局数。时间取发生该事件各局的均值，未决局按限时计入平均时长。");
    return;
  }
  if (options.plan !== "casual" && !Object.hasOwn(plans, options.plan)) {
    throw Error("--plan 可选 economy、compact、industry 或 casual");
  }
  if (options.seeds !== undefined && options.count !== undefined) throw Error("--count 与 --seeds 只能指定一项");
  const list = (text, max) => [...new Set(text.split(",").map(v => integer(v, 0, max)))];
  const levels = list(options.levels, 4);
  const seeds = options.seeds === undefined
    ? Array.from({ length: integer(options.count ?? "8", 1, 10000) }, (_, i) => Math.imul(i + 1, 0x9e3779b9) >>> 0)
    : list(options.seeds, 0xffffffff);
  const seconds = integer(options.seconds, 220, 3600);
  const tasks = seeds.flatMap(seed => levels.map(level => ({ level, seed, seconds, plan: options.plan })));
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

if (isMainThread) main().catch(error => { console.error(error.message); process.exitCode = 1; });
else parentPort.postMessage(batch(workerData));
