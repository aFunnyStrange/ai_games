"use strict";

// node tests/roster-mixed.cjs --jobs 4 --json
// Only the staging positions are artificial. Each plan is bought and trained
// once by Sim. Reusing its launch snapshot keeps the paired tests affordable.
const assert = require("node:assert/strict");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { availableParallelism } = require("node:os");
const { Worker, isMainThread, workerData, parentPort } = require("node:worker_threads");

const cores = {
  foot: { name:"步兵火力组", ids:"rifle heavy rocket medic mortarCrew heli sapper" },
  armor: { name:"步坦空军组", ids:"tank gunship drone flak rocket" },
};
const reference = "tank rocket heavy smg";
const choices = {
  infantry: ["步兵协同", "heavy rocket mortarCrew hunter grenadier medic heavy heavy rocket pyro sniper"],
  rush: ["自爆突击", "ram sapper tank fighter ram sapper rifle ram sapper"],
  spear: ["重装突破", "apocalypse behemoth tank lancer smg"],
  combined: ["坦克掩护机群", "behemoth tank fighter bomber tank heli"],
  fleet: ["空中堡垒与护航", "fortress carrier support fighter heli"],
  intercept: ["机动防空", "bastion fighter flak rocket tank heli flak rifle"],
  wings: ["连续掠袭", "fighter bomber fighter bomber drone fighter rifle fighter"],
  double: ["双天启抢造", "apocalypse lancer drone apocalypse"],
  control: ["控制与光棱", "psychic cryo prismTank coil howitzer flak rifle"],
  siege: ["炮兵纵队", "volley howitzer mortarCrew hunter heavy tank flak"],
  pierce: ["穿甲与干扰", "tank breaker breaker hunter hunter hunter psychic"],
  airstrike: ["空地反装甲", "fortress bomber bomber hunter hunter rocket"],
};
const opponents = ["infantry","spear","combined","fleet","rush"];
const fps = 30, seed = 141, saving = 57, windowSeconds = 32, budget = 1450;
const words = text => text.split(" ");
const round = n => Math.round(n * 100) / 100;
const sum = (rows, get) => rows.reduce((v,r)=>v+get(r),0);
const mean = (rows, get) => round(sum(rows,get)/rows.length);
const cost = (sim,ids) => sum(ids,id=>sim.catalog[id].cost);
function load(assets) {
  require(path.join(assets,"tactics.js"));
  require(path.join(assets,"sim.js"));
  return globalThis.Sim;
}

function empty(sim) {
  const s = sim.create({ai:false,sandbox:true,seed});
  s.units = [];
  s.supplyPlan.nextAt = 10000;
  return s;
}

function proposals(sim, cards) {
  const rows = Object.entries(choices).map(([id,[name,ids]]) =>
    ({id,name,kind:"regular",requested:words(ids)}));
  for (const [core,{name,ids}] of Object.entries(cores)) {
    const base = words(ids), seat = budget - cost(sim,base);
    const add = (id,label,kind,flex,card=null) => rows.push({
      id,name:name+" · "+label,kind,core,card,seat,base,flex,requested:[...base,...flex],
    });
    add(core,"标准替补","regular",words(reference));
    add(core+"-empty","空位","empty",[]);
    for (const c of cards) {
      const number = Math.max(0,Math.floor(seat/c.cost));
      add(core+"-"+c.id,c.name,"swap",Array(number).fill(c.id),c.id);
    }
  }
  return rows;
}

// Greedy in the stated order. Only a card on cooldown can be bypassed.
// Paid orders still in the queue at the deadline do not join the battle.
function produce(sim, start, plan) {
  const s = structuredClone(start), team = s.teams[0];
  const pending = [...plan.requested], orders = [];
  let completed = 0, peakQueue = 0, cooldownWait = 0, queueWait = 0, goldWait = 0;
  while (s.tick < (saving+windowSeconds)*fps) {
    while (pending.length) {
      if (team.queue.length === sim.MAX_QUEUE) { queueWait++; break; }
      const i = pending.findIndex(id=>sim.buyCooldown(s,0,id)===0);
      if (i<0) { cooldownWait++; break; }
      const id = pending[i], price = sim.catalog[id].cost;
      if (team.stats.spent + price > budget) { pending.splice(i,1); continue; }
      if (price > team.gold) { goldWait++; break; }
      assert.equal(sim.command(s,0,{type:"buy",id}),"");
      pending.splice(i,1);
      orders.push({id,paidAt:round(s.time-saving)});
      peakQueue = Math.max(peakQueue,team.queue.length);
    }
    sim.step(s,.1);
    while (completed < orders.length-team.queue.length)
      orders[completed++].readyAt = round(s.time-saving);
  }
  const deployed = orders.slice(0,completed).map(o=>o.id);
  const paid = orders.map(o=>o.id);
  const units = s.units.filter(u=>u.side===0);
  const spent = team.stats.spent, fielded = cost(sim,deployed);
  assert.equal(spent,cost(sim,paid));
  assert.equal(team.gold+spent,start.teams[0].gold+team.stats.earned-start.teams[0].stats.earned);
  assert.ok(fielded<=spent && spent<=budget && peakQueue<=sim.MAX_QUEUE);
  assert.deepEqual(units.map(u=>u.id),deployed.flatMap(id=>Array(sim.catalog[id].squad||1).fill(id)));
  assert.ok(units.every(u=>u.hp===u.maxHp && u.holding));
  assert.ok(team.stats.damage===0 && team.stats.repairs===0 && team.stats.supplies===0);
  if (plan.base) {
    const left = [...deployed];
    for (const id of plan.base) {
      assert.ok(left.includes(id),"底队没有全部出厂 "+plan.id);
      left.splice(left.indexOf(id),1);
    }
    plan.flexReady = left;
  }
  return {units, info:{...plan,paid,deployed,orders,spent,fielded,unspent:budget-spent,
    stillQueued:team.queue.map(q=>q.id),queuedCost:spent-fielded,peakQueue,bodies:units.length,
    queueWait:queueWait/10,cooldownWait:cooldownWait/10,goldWait:goldWait/10,
    lastReady:orders[completed-1].readyAt}};
}

// Each side has separate ground and air lanes. Support stays behind its
// patients. Ground armor screens infantry. Artillery and snipers trail.
function rank(d) {
  if (d.heal) return 5;
  if (d.suicide) return 0;
  if (d.altitude) return d.flyby ? 2 : d.hp>=300 ? 1 : 3;
  if (d.range>=300) return 6;
  if (d.kind==="armor") return d.hp>=300 ? 1 : 3;
  return d.range<200 ? 2 : 4;
}
function place(sim,s,side,template,scenario) {
  const squad = new Map(), lanes = [[],[]];
  for (const source of template) {
    // Independent barrel timers and any future per-unit state must start
    // fresh in every matchup, regardless of the worker's previous battle.
    const u = structuredClone(source);
    u.uid=s.nextUid++;
    u.side=side;
    if (u.squadId) {
      if (!squad.has(u.squadId)) squad.set(u.squadId,u.uid);
      u.squadId = squad.get(u.squadId);
    }
    lanes[+!!u.y].push(u);
    s.units.push(u);
  }
  const def = u=>sim.catalog[u.id];
  for (const lane of lanes) {
    if (!lane.length) continue;
    lane.sort((u,v)=>rank(def(u))-rank(def(v)));
    const width = u=>def(u).width + 6;
    const compression = Math.min(scenario.spacing,scenario.frontage/sum(lane,width));
    let depth = 0;
    for (let i=0;i<lane.length;i++) {
      if (i) depth += (width(lane[i-1])+width(lane[i]))/2*compression;
      if (def(lane[i]).heal) depth = Math.max(depth,90);
      lane[i].x = sim.WIDTH/2 + (side ? 1 : -1)*(scenario.distance/2+depth);
    }
  }
}

function battle(sim,templates,a,b,scene,reverse,seconds) {
  const s = empty(sim);
  s.time = saving+windowSeconds;
  s.tick = s.time*fps;
  for (const team of s.teams) {
    team.cooldown = 10000;
    team.line = s.supplyPlan.lines[team.side] = 1;
    place(sim,s,team.side,templates[team.side===reverse?a:b],scene);
  }
  sim.updateVision(s);
  for (const side of [0,1]) {
    assert.equal(sim.command(s,side,{type:"attack"}),"");
    if (sim.chargeCount(s,side)) assert.equal(sim.command(s,side,{type:"charge"}),"");
  }
  assert.ok(s.units.every(u=>!u.holding));
  let armed;
  while (s.tick < (saving+windowSeconds+seconds)*fps) {
    sim.step(s,.1);
    armed = 0;
    let burning = false;
    for (const u of s.units) {
      if (sim.catalog[u.id].damage) armed |= 1 << u.side;
      if (u.burnUntil>s.time) burning = true;
    }
    if (armed!==3 && !burning && !s.shots.length) break;
  }
  const sides = s.teams.map(t=>{
    const stats = t.stats;
    assert.equal(t.hp,t.maxHp);
    assert.equal(stats.supplies+Object.keys(stats.skills).length,0);
    assert.ok(!stats.byUnit.base);
    const units = s.units.filter(u=>u.side===t.side);
    return {damage:stats.damage,repair:stats.repairs,survivors:units.length,byUnit:stats.byUnit,
      remaining:sum(units,u=>sim.catalog[u.id].cost/(sim.catalog[u.id].squad||1)*u.hp/u.maxHp)};
  });
  const result = armed===3 ? "unresolved" : !armed ? "draws" : (armed & (1<<reverse)) ? "winsA" : "winsB";
  return {result,duration:s.time-saving-windowSeconds,A:sides[reverse],B:sides[1-reverse]};
}

function run({assets,tasks,templates,settings}) {
  const sim = load(assets);
  return tasks.map(([a,b])=>({a,b,rows:settings.scenarios.flatMap(scene=>
    [0,1].map(reverse=>battle(sim,templates,a,b,scene,reverse,settings.seconds)))}));
}

async function runAll(args,jobs) {
  if (jobs===1) return run(args);
  const shards = Array.from({length:jobs},()=>[]);
  args.tasks.forEach((pair,i)=>shards[i%jobs].push(pair));
  const raw = await Promise.all(shards.map(tasks=>new Promise((resolve,reject)=>{
    const w = new Worker(__filename,{workerData:{...args,tasks}});
    w.once("message",resolve);
    w.once("error",reject);
    w.once("exit",code=>{if(code) reject(Error("Worker exited "+code));});
  })));
  return args.tasks.map((_,i)=>raw[i%jobs][Math.floor(i/jobs)]);
}

function experiments({assets,seconds,ids,vs,distances,controls}) {
  const sim = load(assets), start = empty(sim);
  const all = Object.values(sim.catalog).filter(d=>d.speed).map(d=>({
    id:d.id,name:d.name,cost:d.cost,time:d.time,cooldown:d.cooldown,squad:d.squad||1,
  }));
  const cards = controls ? [] : ids ? all.filter(d=>ids.includes(d.id)) : all;
  assert.ok(controls || (cards.length && (!ids || ids.length===cards.length)),"兵种筛选无效");
  assert.ok(vs.length && vs.every(id=>opponents.includes(id)),"对照编队无效");
  sim.step(start,saving);
  assert.ok(start.teams[0].gold+windowSeconds*start.teams[0].income>=budget);
  const templates = {};
  const plans = proposals(sim,cards).map(input=>{
    const {units,info} = produce(sim,start,input);
    templates[info.id] = units;
    if (info.kind==="swap") assert.ok(info.flexReady.length,"替换兵种没能出厂 "+info.id);
    return info;
  });
  const regular = plans.filter(p=>p.kind==="regular" && !controls?.has(p.id)).map(p=>p.id);
  const tasks = regular.flatMap((a,i)=>(controls ? [...controls] : regular.slice(i+1)).map(b=>[a,b]));
  if (!controls) for (const p of plans) if (p.kind!=="regular") for (const b of vs) tasks.push([p.id,b]);
  const scenarios = distances.flatMap(distance=>[
    {distance,formation:"dense",frontage:420,spacing:.72},
    {distance,formation:"spread",frontage:880,spacing:1.2},
  ]);
  const settings = {fps,seed,saving,windowSeconds,budget,startingGold:start.teams[0].gold,
    income:start.teams[0].income,queue:sim.MAX_QUEUE,seconds,scenarios,mirrored:true,
    regular,opponents:vs,cores:Object.keys(cores),pairs:tasks.length,runs:tasks.length*scenarios.length*2,
    notes:[
      "无初始兵、塔、技能、地形和补给。储金后按下单顺序生产，跳过冷却卡，每 0.1 秒补队列。只带出厂部队进场。",
      "前排中心阵距与紧凑、展开阵型交叉，每个场景交换左右。地空分列，支援靠后，自爆另发冲锋指令。",
      "结算按有火力的幸存单位，计入返航飞机。两边尚有火力记未决，同时失去火力记同归。实际伤害不含过量，剩余价值按班价分摊并乘耐久率。",
      "常规组两两对战。每个底队保留原班底，将标准混编替补换成预算内同一种卡，再与没有替补的底队配对比较。",
      "delta 比标准混编替补，added 比空位。胜负为场次，其他为每场平均值。margin 为己方剩余价值减敌方剩余价值，非胜率。",
    ]};
  if (controls) {
    settings.opponents=[...controls];
    settings.notes.splice(3,2,"每种掩护编队分别挑战原始 14 队，不含掩护编队内战。");
  }
  return {args:{assets,settings,templates,tasks},cards,plans};
}

function pairStats(rows) {
  const result = {runs:rows.length,winsA:0,winsB:0,draws:0,unresolved:0,duration:mean(rows,r=>r.duration)};
  for (const r of rows) result[r.result]++;
  for (const side of ["A","B"]) for (const k of ["damage","repair","survivors","remaining"])
    result[k+side] = mean(rows,r=>r[side][k]);
  return result;
}

function view(pair,id) {
  const side = pair.a===id ? "A" : "B", enemy = side==="A" ? "B" : "A";
  return pair.rows.map(r=>({
    win:+(r.result==="wins"+side),loss:+(r.result==="wins"+enemy),draw:+(r.result==="draws"),
    unresolved:+(r.result==="unresolved"),...r[side],
    margin:r[side].remaining-r[enemy].remaining,received:r[enemy].damage,
  }));
}

function totals(rows) {
  const result = {runs:rows.length,wins:sum(rows,r=>r.win),losses:sum(rows,r=>r.loss),
    draws:sum(rows,r=>r.draw),unresolved:sum(rows,r=>r.unresolved)};
  for (const k of ["damage","received","remaining","margin","survivors","repair"])
    result[k] = mean(rows,r=>r[k]);
  assert.equal(result.wins+result.losses+result.unresolved+result.draws,result.runs);
  return result;
}

function marginal(rows,id) {
  const out = totals(rows.map(r=>r.trial));
  for (const k of ["spent","fielded","slotSpent","slotFielded","slotReady"]) out[k]=mean(rows,r=>r[k]);
  for (const [prefix,control] of [["delta","standard"],["added","empty"]]) {
    out[prefix+"Wins"] = sum(rows,r=>r.trial.win-r[control].win);
    out[prefix+"Losses"] = sum(rows,r=>r.trial.loss-r[control].loss);
    for (const k of ["Damage","Received","Repair","Remaining","Margin"]) {
      const field = k.toLowerCase();
      out[prefix+k] = mean(rows,r=>r.trial[field]-r[control][field]);
    }
  }
  // Subtract damage by existing copies of this card on the unmodified team.
  out.addedTypeDamage = mean(rows,r=>(r.trial.byUnit[id]||0)-(r.empty.byUnit[id]||0));
  out.marginPer100Spent = round(100*out.addedMargin/out.slotSpent);
  out.marginPer100Fielded = round(100*out.addedMargin/out.slotFielded);
  return out;
}

function analyze(raw,plans,cards,settings) {
  const map = new Map(plans.map(p=>[p.id,p]));
  const regular = raw.filter(p=>map.get(p.a).kind==="regular");
  const summary = settings.regular.map(id=>{
    const {name,spent,fielded} = map.get(id);
    const rows = regular.filter(p=>p.a===id || p.b===id).flatMap(p=>view(p,id));
    return {id,name,spent,fielded,...totals(rows)};
  });
  const fetch = (a,b) => view(raw.find(p=>(p.a===a && p.b===b)||(p.b===a && p.a===b)),a);
  const marginals = cards.map(({id,name})=>{
    const rows = settings.cores.flatMap(core=>{
      const trial = map.get(core+"-"+id), base = map.get(core+"-empty");
      const {spent,fielded} = trial;
      const slotSpent = spent-base.spent, slotFielded = fielded-base.fielded;
      assert.ok(slotSpent>=slotFielded && slotFielded>0);
      return settings.opponents.flatMap(opponent=>{
        const empty = fetch(base.id,opponent), standard = fetch(core,opponent);
        return fetch(trial.id,opponent).map((row,i)=>({core,opponent,
          spent,fielded,slotSpent,slotFielded,slotReady:trial.flexReady.length,
          trial:row,empty:empty[i],standard:standard[i]}));
      });
    });
    return {id,name,...marginal(rows,id),
      byCore:settings.cores.map(core=>({core,...marginal(rows.filter(r=>r.core===core),id)})),
      byOpponent:settings.opponents.map(opponent=>({opponent,...marginal(rows.filter(r=>r.opponent===opponent),id)})),
    };
  });
  const pairs = raw.map(({a,b,rows})=>({
    a,b,...pairStats(rows),byScenario:settings.scenarios.map(({distance,formation},i)=>({
      distance,formation,...pairStats(rows.slice(i*2,i*2+2)),
    })),
  }));
  assert.equal(settings.runs,sum(pairs,p=>p.runs));
  return {settings,cards,plans,pairs,summary,marginals};
}

function print({settings,summary,marginals}) {
  console.log(settings.runs+" 场，生产 "+settings.windowSeconds+" 秒，上限 "+settings.budget+" 金币。");
  for (const note of settings.notes) console.log(note);
  console.log("编队\t实付/出厂\t胜/负/同归/未决\t实伤\t剩余价值\t净剩余");
  for (const p of [...summary].sort((a,b)=>b.margin-a.margin))
    console.log([p.name,p.spent+"/"+p.fielded,[p.wins,p.losses,p.draws,p.unresolved].join("/"),
      p.damage,p.remaining,p.margin].join("\t"));
  if(!marginals.length)return;
  console.log("替补\t席位实付/出厂\t胜/负/同归/未决\t相对标准增胜\t净剩余变化\t相对空位每百金净增\t修复增量");
  for (const p of [...marginals].sort((a,b)=>b.deltaMargin-a.deltaMargin))
    console.log([p.name,p.slotSpent+"/"+p.slotFielded,[p.wins,p.losses,p.draws,p.unresolved].join("/"),
      p.deltaWins,p.deltaMargin,p.marginPer100Spent,p.addedRepair].join("\t"));
}

async function main() {
  const {values:v} = parseArgs({options:{
    assets:{type:"string"},jobs:{type:"string",default:String(Math.min(4,availableParallelism()))},
    sniper:{type:"boolean"},escorted:{type:"boolean"},json:{type:"boolean"},help:{type:"boolean",short:"h"},ids:{type:"string"},vs:{type:"string"},
    distances:{type:"string",default:"240,600"},seconds:{type:"string",default:"24"},
  }});
  if (v.help) {
    console.log("node tests/roster-mixed.cjs [--assets 目录] [--jobs 1..4] [--json]");
    console.log("--sniper 加测鼠式掩护、反装甲与防空混编，以及等价步兵对照组。");
    console.log("--escorted 用一艘防空巡舰替换穿甲与干扰的两班反坦克枪兵，保留相同对手。");
    console.log("默认 14 编队交叉、两种底队逐一替补、空位消融。--ids medic,flak 仅筛选替补兵种。");
    console.log("--vs "+opponents.join(",")+" 选替补对手。--distances 240,600 --seconds 24 适用于所有组合。");
    return;
  }
  const controls = new Set([...Object.keys(choices),...Object.keys(cores)]);
  if(v.sniper) Object.assign(choices,{
    singleSniper:["鼠式与一班狙击手","maus hunter flak howitzer sniper coil"],
    doubleSniper:["鼠式与两班狙击手","maus hunter flak howitzer sniper rocket sniper"],
    doubleControl:["鼠式与火力支援组","maus hunter flak howitzer pyro rocket grenadier"],
    massSniper:["鼠式与八班狙击手","maus sniper sniper sniper sniper sniper sniper sniper sniper"],
    hunterSniper:["鼠式与反装甲狙击组","maus hunter rocket sniper hunter sniper sniper sniper"],
    hunterControl:["鼠式与反装甲步兵组","maus hunter rocket heavy hunter heavy rocket smg"],
    airSniper:["鼠式与防空狙击组","maus flak gunship sniper sniper sniper sniper"],
    airControl:["鼠式与防空步兵组","maus flak gunship heavy heavy rocket smg"],
    tankSniper:["主战坦克与狙击组","tank sniper flak rocket tank sniper scout sniper sniper sniper"],
  });
  if(v.escorted) choices.pierce=["穿甲与干扰 · 巡舰护航","tank breaker breaker hunter psychic bastion"];
  const jobs = Number(v.jobs), seconds = Number(v.seconds);
  const distances = [...new Set(v.distances.split(",").map(Number))];
  const ids = v.ids ? [...new Set(v.ids.split(","))] : null;
  const vs = v.vs ? [...new Set(v.vs.split(","))] : opponents;
  assert.ok(Number.isInteger(jobs) && jobs>=1 && jobs<=4,"并发范围 1～4");
  assert.ok(Number.isInteger(seconds) && seconds>=1 && seconds<=30,"时限范围 1～30 秒");
  assert.ok(distances.every(n=>Number.isInteger(n) && n>=1 && n<=2000),"阵距范围 1～2000");
  const assets = path.resolve(v.assets||path.join(__dirname,"../app/src/main/assets"));
  const {args,plans,cards} = experiments({assets,seconds,ids,vs,distances,controls:v.sniper?controls:null});
  const result = analyze(await runAll(args,jobs),plans,cards,args.settings);
  if (v.json) console.log(JSON.stringify(result));
  else print(result);
}

module.exports={experiments,run,pairStats,proposals,produce,place,empty,saving,windowSeconds,budget,seed};
if (require.main===module && !isMainThread) parentPort.postMessage(run(workerData));
else if (require.main===module) main().catch(error=>{console.error(error);process.exitCode=1;});
