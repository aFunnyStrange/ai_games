"use strict";

// node tests/roster-duels.cjs --jobs 4 --json
// Hold the formations and budget rule fixed. Only place initial units and
// issue deployment orders. The unmodified production Sim resolves each fight.
const assert = require("node:assert/strict");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { availableParallelism } = require("node:os");
const { isMainThread, parentPort, Worker, workerData } = require("node:worker_threads");

const roles = {
  "步兵火力": ["rifle","smg","heavy","pyro","grenadier"],
  "反装甲": ["rocket","hunter","lancer","breaker"],
  "远程火力": ["sniper","howitzer","volley","mortarCrew"],
  "战术控制": ["psychic","cryo"],
  "自爆突击": ["sapper","ram","kamikaze"],
  "机动装甲": ["scout","apc"],
  "重装突击": ["tank","behemoth","apocalypse","maus"],
  "范围压制": ["inferno","coil","prismTank"],
  "防空拦截": ["flak","fighter","bastion"],
  "空中火力": ["drone","heli","gunship","storm","carrier"],
  "对地轰炸": ["bomber","veil","airship","zeppelin","fortress"],
  "战场支援": ["medic","support","engineer","listener"],
};
const escorts = { medic:"heavy", support:"heli", listener:"howitzer" };
const precision = x => Math.round(x * 100) / 100;
const average = (rows, fn) => rows.length ? precision(rows.reduce((n,r) => n+fn(r),0)/rows.length) : null;
const fps = 30, seed = 141, minimumSpend = 94, frontage = 880;

function load(assets) {
  require(path.join(assets,"tactics.js"));
  require(path.join(assets,"sim.js"));
  return globalThis.Sim;
}

function roster(sim) {
  return Object.values(sim.catalog).filter(d => d.speed).map(d => {
    const role = Object.keys(roles).find(k => roles[k].includes(d.id));
    const escort = escorts[d.id] || null;
    assert.ok(role && (d.damage || escort), "请补充测试定位或支援搭档 " + d.id);
    const packet = escort ? [sim.catalog[escort], d] : [d];
    return { id:d.id, name:d.name, group:d.group, kind:d.kind, role, cost:d.cost, squad:d.squad || 1,
      escort, packetCost:packet.reduce((n,c) => n+c.cost,0), range:d.range, counter:d.counter,
      air:packet.some(c => c.air || c.secondary?.air), ground:packet.some(c => c.damage && !c.airOnly) };
  });
}

// Start with one batch of the costlier formation. Increase the shared credit
// ceiling only at a legal purchase price until both sides spend >=94% of it.
function budgetFor(a,b) {
  const ca = a.packetCost, cb = b.packetCost;
  let budget = Math.max(ca,cb);
  for (;;) {
    const batchesA = Math.floor(budget / ca), batchesB = Math.floor(budget / cb);
    const priceA = batchesA * ca, priceB = batchesB * cb;
    if (100 * Math.min(priceA,priceB) >= minimumSpend * budget)
      return {budget,batchesA,batchesB,priceA,priceB};
    budget = Math.min(priceA + ca,priceB + cb);
  }
}

function deploy(sim, s, side, unit, batches, distance) {
  const formation = [];
  for (let j=0;j<batches;j++) {
    for (const id of unit.escort ? [unit.escort,unit.id] : [unit.id]) {
      const d = sim.catalog[id], squadId = s.nextUid;
      for (let i=0;i<(d.squad || 1);i++) {
        const u = { uid:s.nextUid++, side, id, y:d.altitude, hp:d.hp, maxHp:d.hp,
          holding:true, moving:false, cooldown:.25 + i*.1 };
        if (d.droneCap) Object.assign(u,{drones:d.droneCap,inFlight:0,rebuild:0});
        if (d.squad) u.squadId = squadId;
        formation.push(u);
      }
    }
  }
  // Use the normal guard-line compression for large armies. Distance is
  // between the two leading centres, independent of the widths of the teams.
  const widths = formation.map(u => sim.catalog[u.id].width + 6);
  const scale = Math.min(1,frontage/widths.reduce((n,x) => n+x,0));
  let depth = 0;
  for (let i=0;i<formation.length;i++) {
    if (i) depth += scale * (widths[i-1]+widths[i])/2;
    formation[i].x = sim.WIDTH/2 + (side ? 1 : -1)*(distance/2 + depth);
    s.units.push(formation[i]);
  }
  assert.ok(sim.armyCount(s,side) <= sim.MAX_ARMY);
}

function fight(sim, pair, distance, reverse, seconds) {
  const s = sim.create({ai:false,sandbox:true,seed});
  s.units = [];
  // Preserve the normal first-line runway for subsequent flybys. HQ is
  // protected and unable to fire. No production, AI, crate or skill orders.
  s.supplyPlan.nextAt = 10000;
  for (const team of s.teams) {
    team.cooldown = 10000;
    team.line = s.supplyPlan.lines[team.side] = 1;
    const first = team.side === reverse;
    deploy(sim,s,team.side,first ? pair.a : pair.b,first ? pair.batchesA : pair.batchesB,distance);
  }
  sim.updateVision(s);
  for (const side of [0,1]) {
    const type = sim.chargeCount(s,side) ? "charge" : "attack";
    assert.equal(sim.command(s,side,{type}),"");
  }
  assert.ok(s.units.every(u => !u.holding));
  let armed = 3;
  // Inspect every 100 ms, retaining Sim's internal 30 Hz ticks. Include the
  // last projectiles and residual burns, even if their shooter is destroyed.
  while (s.tick < seconds*fps) {
    sim.step(s,.1);
    armed = 0;
    let burning = false;
    for (const u of s.units) {
      if (sim.catalog[u.id].damage) armed |= 1 << u.side;
      if (u.burnUntil > s.time) burning = true;
    }
    if (armed !== 3 && !burning && !s.shots.length) break;
  }
  const remaining = [0,0];
  for (const u of s.units) {
    const d = sim.catalog[u.id];
    remaining[u.side] += d.cost/(d.squad || 1) * u.hp/u.maxHp;
  }
  const [a,b] = [s.teams[reverse],s.teams[1-reverse]];
  for (const team of s.teams) {
    assert.equal(team.hp,team.maxHp);
    assert.equal(team.stats.supplies,0);
    assert.equal(Object.keys(team.stats.skills).length,0);
    assert.ok(!team.stats.byUnit.base);
  }
  const incompatible = !pair.canA && !pair.canB;
  if (incompatible) assert.equal(a.stats.damage + b.stats.damage,0);
  const verdict = incompatible ? "incompatible" : armed === 3 ? "unresolved" : armed === 0 ? "draws" :
    (armed & (1 << reverse)) ? "winsA" : "winsB";
  return {verdict, duration:s.time, damageA:a.stats.damage, damageB:b.stats.damage,
    repairA:a.stats.repairs,repairB:b.stats.repairs,
    remainingA:remaining[reverse], remainingB:remaining[1-reverse]};
}

function aggregate(rows) {
  const result = {runs:rows.length, winsA:0, winsB:0, draws:0, unresolved:0, incompatible:0};
  for (const row of rows) result[row.verdict]++;
  for (const k of ["duration","damageA","damageB","repairA","repairB","remainingA","remainingB"])
    result[k] = average(rows,r=>r[k]);
  return result;
}

function duel(sim, a, b, settings) {
  const costs = budgetFor(a,b);
  const canA = b.kind === "air" ? a.air : a.ground;
  const canB = a.kind === "air" ? b.air : b.ground;
  const domain = a.kind === "air" ? b.kind === "air" ? "air" : "mixed" : b.kind === "air" ? "mixed" : "ground";
  const pair = {a,b,canA,canB,...costs};
  const all = [];
  const byDistance = settings.distances.map(distance => {
    const runs = [0,1].map(reverse => fight(sim,pair,distance,reverse,settings.seconds));
    all.push(...runs);
    return {distance,...aggregate(runs)};
  });
  return {a:a.id,b:b.id,canA,canB,sameRole:a.role === b.role,domain,...costs,...aggregate(all),byDistance};
}

function summarize(unit, pairs) {
  const rows = pairs.filter(p => p.a === unit.id || p.b === unit.id);
  const result = {id:unit.id,runs:0,wins:0,losses:0,draws:0,unresolved:0,incompatible:0,
    eligibleRuns:0, eligibleWins:0, eligibleLosses:0, eligibleDraws:0,
    oneWayFor:0,oneWayAgainst:0};
  const total = {price:0, damage:0, repair:0, remaining:0};
  for (const p of rows) {
    const left = unit.id === p.a;
    const us = left ? "A" : "B", them = left ? "B" : "A";
    result.wins += p["wins"+us];
    result.losses += p["wins"+them];
    for (const key of ["runs","draws","unresolved","incompatible"]) result[key] += p[key];
    for (const key of Object.keys(total)) total[key] += p[key+us] * p.runs;
    if (p.canA && p.canB) {
      result.eligibleWins += p["wins"+us];
      result.eligibleLosses += p["wins"+them];
      result.eligibleDraws += p.draws;
      result.eligibleRuns += p.runs - p.unresolved;
    } else if (p["can"+us]) result.oneWayFor += p.runs;
    else if (p["can"+them]) result.oneWayAgainst += p.runs;
  }
  for (const key of Object.keys(total)) result[key] = precision(total[key]/result.runs);
  result.winRate = result.eligibleRuns ? result.eligibleWins/result.eligibleRuns : null;
  return result;
}

function execute({assets,tasks,settings,units}) {
  const sim = load(assets);
  const book = new Map(units.map(u=>[u.id,u]));
  return tasks.map(([a,b]) => duel(sim,book.get(a),book.get(b),settings));
}

async function matrix(assets, settings, tasks, units, jobs) {
  if (jobs === 1) return execute({assets,settings,tasks,units});
  const lanes = Array.from({length:Math.min(jobs,tasks.length)},()=>[]);
  tasks.forEach((t,i) => lanes[i%lanes.length].push(t));
  const groups = await Promise.all(lanes.map(chunk => new Promise((resolve,reject) => {
    const worker = new Worker(__filename,{workerData:{assets,settings,tasks:chunk,units}});
    worker.once("message",resolve);
    worker.once("error",reject);
    worker.once("exit",code=>{ if(code) reject(Error("Worker exited " + code)); });
  })));
  const pairs = new Map(groups.flat().map(p=>[p.a+"/"+p.b,p]));
  return tasks.map(([a,b])=>pairs.get(a+"/"+b));
}

function print(result) {
  const {settings,units,pairs,summary} = result;
  const names = new Map(units.map(u => [u.id,u.name]));
  console.log(pairs.length+" 组对抗，距离 "+settings.distances.join(" / ")+"，每组互换左右，时限 "+settings.seconds+" 秒。");
  console.log("两军共用最小预算上限，整批实付均不低于上限的 "+minimumSpend+"%。医疗兵配机枪兵，维修飞艇配直升机。");
  console.log("胜率仅统计双方火力都能打到对方且已经结束的战斗。单向克制、互不兼容、超时均排除。");
  console.log("兵种\t定位\t胜率\t有效局数\t全部胜/负/同归\t未决\t互不兼容\t均价\t均伤\t剩余价值");
  const sorted = [...summary].sort((a,b)=>(b.winRate ?? -1) - (a.winRate ?? -1));
  for (const u of sorted) {
    console.log([names.get(u.id),units.find(t=>t.id===u.id).role,u.winRate === null ? "-" : (100*u.winRate).toFixed(1)+"%",
      u.eligibleRuns,[u.wins,u.losses,u.draws].join("/"),u.unresolved,u.incompatible,u.price,u.damage,u.remaining].join("\t"));
  }
  if (pairs.length <= 40) {
    console.log("双方\t实付\t胜/负/同归\t未决\t互不兼容\t伤害\t剩余价值");
    for (const p of pairs) console.log([names.get(p.a)+" vs "+names.get(p.b),
      [p.priceA,p.priceB].join("/"),[p.winsA,p.winsB,p.draws].join("/"),p.unresolved,p.incompatible,
      [p.damageA,p.damageB].join("/"),[p.remainingA,p.remainingB].join("/")].join("\t"));
  }
}

async function main() {
  const {values:a} = parseArgs({options:{
    help:{type:"boolean",short:"h"},json:{type:"boolean"},assets:{type:"string"},
    ids:{type:"string"},vs:{type:"string"},groups:{type:"string"},
    distances:{type:"string",default:"180,480"},seconds:{type:"string",default:"25"},
    jobs:{type:"string",default:String(Math.min(4,availableParallelism()))},
  }});
  if (a.help) {
    console.log("node tests/roster-duels.cjs [--jobs 1..4] [--json] [--assets 目录]");
    console.log("--groups inf,armor,air,vehicle,fleet,elite  按生产页过滤左方");
    console.log("--ids rifle,tank --vs heavy,apocalypse    选择左右兵种，默认所有不同组合各一次");
    console.log("--distances 180,480 --seconds 25          每个阵距互换左右，超时仍均有火力记未决");
    console.log("主力与辅助整批采购，剩余价格按各单位当前耐久占比计算，步兵用班价除以满员人数。");
    return;
  }
  const assets = path.resolve(a.assets || path.join(__dirname,"../app/src/main/assets"));
  const units = roster(load(assets));
  const list = (raw, allowed) => {
    if (raw === undefined) return allowed;
    const ids = [...new Set(raw.split(","))];
    for (const id of ids) assert.ok(allowed.includes(id),"未知筛选项 " + id);
    return ids;
  };
  const ids = units.map(u=>u.id);
  const groups = list(a.groups,units.map(u=>u.group));
  const left = list(a.ids,ids).filter(id=>groups.includes(units.find(u=>u.id === id).group));
  const right = list(a.vs,ids);
  const tasks = [], seen = new Set();
  for (const x of left) for (const y of right) {
    const key = [x,y].sort().join("/");
    if (x===y || seen.has(key)) continue;
    seen.add(key);
    tasks.push([x,y]);
  }
  assert.ok(tasks.length, "请选择至少一对不同的移动单位");
  const seconds = Number(a.seconds), jobs = Number(a.jobs);
  const distances = [...new Set(a.distances.split(",").map(Number))];
  assert.ok(Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 90,"时限范围 1～90 秒");
  assert.ok(Number.isSafeInteger(jobs) && jobs >= 1 && jobs <= 4,"并发范围 1～4");
  assert.ok(distances.every(n=>Number.isSafeInteger(n) && n>=1 && n<=3000),"阵距范围 1～3000");
  const settings = {distances, seconds, seed, fps, minimumSpend, frontage, mirrored:true};
  const pairs = await matrix(assets,settings,tasks,units,jobs);
  const active = new Set(tasks.flat());
  const summary = units.filter(u=>active.has(u.id)).map(u=>summarize(u,pairs));
  const result = {settings,units,summary,pairs};
  if (a.json) console.log(JSON.stringify(result));
  else print(result);
}

if (!isMainThread) parentPort.postMessage(execute(workerData));
else main().catch(error=>{console.error(error);process.exitCode=1;});
