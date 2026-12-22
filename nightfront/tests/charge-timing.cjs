"use strict";

// node tests/charge-timing.cjs --assets build/release133/after --jobs 2
// node tests/charge-timing.cjs --plans 15,20 --opponents infantry,spear --json
// 1.3.3 timing experiment. These fixed purchase priorities preserve the
// sample even when the roster, formations or opponents in other tests change.
const path = require("node:path");
const assert = require("node:assert/strict");
const {parseArgs} = require("node:util");
const {Worker, isMainThread, parentPort, workerData} = require("node:worker_threads");

const orders = [
  "apocalypse ram ram hunter hunter rocket",
  "apocalypse ram ram rocket rocket rocket rocket",
  "apocalypse ram ram cryo lancer",
  "apocalypse ram ram psychic lancer rifle",
  "apocalypse ram rocket hunter hunter hunter smg",
  "apocalypse ram rocket rocket rocket rocket psychic",
  "apocalypse ram hunter hunter hunter hunter",
  "apocalypse ram lancer lancer hunter",
  "apocalypse ram bomber bomber rocket rifle",
  "apocalypse ram bomber heli rocket rifle smg",
  "apocalypse ram ram bomber heli",
  "behemoth ram ram hunter hunter hunter rocket rifle",
  "behemoth ram ram hunter hunter lancer rocket",
  "behemoth ram ram psychic hunter hunter rocket",
  "behemoth ram ram ram hunter hunter rocket",
  "behemoth ram ram ram cryo lancer",
  "behemoth ram ram ram psychic lancer rifle",
  "behemoth ram ram bomber bomber rocket",
  "behemoth ram ram bomber heli hunter rifle",
  "behemoth ram ram heli heli hunter rocket",
  "behemoth ram ram ram bomber heli",
  "behemoth ram ram cryo psychic lancer",
  "behemoth ram ram tank rocket rocket rocket smg",
  "behemoth ram ram rocket rocket rocket rocket rocket rifle",
  "behemoth ram ram prismTank bomber rifle",
  "behemoth ram ram heavy heavy rocket rocket rocket",
  "behemoth ram ram heavy mortarCrew mortarCrew rocket",
  "behemoth ram ram coil cryo rocket rifle",
  "behemoth ram ram prismTank heavy rocket smg",
  "behemoth ram ram inferno cryo rocket rocket",
  "behemoth ram ram inferno mortarCrew heavy rocket",
  "behemoth ram ram lancer lancer rocket",
  "behemoth ram ram howitzer howitzer hunter",
];
const enemies = {
  spear:"apocalypse behemoth tank lancer smg",
  infantry:"heavy rocket mortarCrew hunter grenadier medic heavy heavy rocket pyro sniper",
  siege:"volley howitzer mortarCrew hunter heavy tank flak",
};
const settings = {budget:1450, save:57, production:32, duration:24, fps:30, seed:141};
const start = settings.save + settings.production;
const scenarios = [240,600].flatMap(distance=>[
  {distance,formation:"dense",spacing:.72,frontage:420},
  {distance,formation:"spread",spacing:1.2,frontage:880},
]);
const modes = {front:"前置即冲",now:"后置即冲",fire:"后置开火再冲"};
const tactic = id=>modes[id]||"后置 "+id+" 秒";
const label = {spear:"重装突破",infantry:"步兵协同",siege:"炮兵纵队",all:"合计"};
const list = text=>[...new Set(text.split(","))];

function setup() {
  const s = Sim.create({sandbox:true,ai:false,seed:settings.seed});
  s.units = [];
  s.supplyPlan.nextAt = 10000;
  return s;
}

// A plan is a priority list. Skip cards on cooldown, discard orders over
// the shared cap, and let Sim enforce gold, queue capacity and training.
function train(saved, source) {
  const s = structuredClone(saved), team = s.teams[0], todo = source.split(" ");
  const paid = [];
  while (s.time < start) {
    while (team.queue.length < Sim.MAX_QUEUE) {
      const next = todo.findIndex(id=>!Sim.buyCooldown(s,0,id));
      if (next<0) break;
      const id = todo[next], price = Sim.catalog[id].cost;
      if (team.stats.spent+price>settings.budget) { todo.splice(next,1); continue; }
      if (team.gold<price) break;
      assert.equal(Sim.command(s,0,{type:"buy",id}),"");
      paid.push(id);
      todo.splice(next,1);
    }
    Sim.step(s,.1);
  }
  const units = s.units.filter(u=>u.side===0);
  const deployed = paid.slice(0,paid.length-team.queue.length);
  const fielded = deployed.reduce((v,id)=>v+Sim.catalog[id].cost,0);
  assert.deepEqual(units.map(u=>u.id),deployed.flatMap(id=>Array(Sim.catalog[id].squad||1).fill(id)));
  assert.ok(fielded<=team.stats.spent && team.stats.spent<=settings.budget);
  return {units,info:{paid,deployed,fielded,spent:team.stats.spent}};
}

// Keep the same air and ground screens as roster-mixed. Only in the
// rear-reserve arms do the non-suicide units move up to replace the lead car.
function deploy(s,side,team,scene,rear) {
  const offset = side ? -1 : 1;
  const rank = u=>{
    const d = Sim.catalog[u.id];
    if (d.heal) return 5;
    if (d.suicide) return 0;
    if (u.y) return d.flyby ? 2 : d.hp>=300 ? 1 : 3;
    if (d.range>=300) return 6;
    if (d.kind==="armor") return d.hp>=300 ? 1 : 3;
    return d.range<200 ? 2 : 4;
  };
  const ids = new Map(), lanes = [[],[]];
  for (const source of team.units) {
    const u = {...source,side,uid:s.nextUid++};
    if (u.squadId) {
      if (!ids.has(u.squadId)) ids.set(u.squadId,u.uid);
      u.squadId = ids.get(u.squadId);
    }
    s.units.push(u);
    lanes[Number(!!u.y)].push(u);
  }
  const width = u=>Sim.catalog[u.id].width+6;
  for (const lane of lanes) {
    lane.sort((a,b)=>rank(a)-rank(b));
    const scale = Math.min(scene.spacing,scene.frontage/lane.reduce((n,u)=>n+width(u),0));
    let depth = 0;
    lane.forEach((u,i)=>{
      if (i) depth += (width(lane[i-1])+width(u))/2*scale;
      if (Sim.catalog[u.id].heal) depth = Math.max(90,depth);
      u.x = Sim.WIDTH/2 - offset*(scene.distance/2+depth);
    });
  }
  if (rear) {
    const main = lanes[0].filter(u=>u.id!=="ram");
    const cars = lanes[0].filter(u=>u.id==="ram");
    const lead = u=>offset*u.x;
    const front = Math.max(...lanes[0].map(lead));
    const shift = front-Math.max(...main.map(lead));
    for (const u of main) u.x += offset*shift;
    cars.forEach((u,i)=>{u.x=offset*(front-110-i*76);});
  }
}

function fight(army,enemy,scene,side,mode) {
  const s = setup();
  s.time = start;
  s.tick = start*settings.fps;
  for (const team of s.teams) {
    team.cooldown = 10000;
    team.line = s.supplyPlan.lines[team.side] = 1;
    const own = team.side===side;
    deploy(s,team.side,own?army:enemy,scene,own && mode!=="front");
  }
  Sim.updateVision(s);
  const charge = ()=>assert.equal(Sim.command(s,side,{type:"charge"}),"");
  const instant = mode==="front" || mode==="now";
  let sent = instant?0:null;
  for (const k of [0,1]) {
    assert.equal(Sim.command(s,k,{type:"attack"}),"");
    if (instant && k===side) charge();
  }
  let alive;
  while (s.time < start+settings.duration) {
    if (sent===null && (mode==="fire" ? s.lastCombat>=start : s.time>=start+Number(mode))) {
      sent = Math.round(10*(s.time-start))/10;
      if (Sim.chargeCount(s,side)) charge();
    }
    Sim.step(s,.1);
    alive = [false,false];
    for (const u of s.units) if (Sim.catalog[u.id].damage) alive[u.side]=true;
    if (!alive.every(Boolean) && !s.shots.length && !s.units.some(u=>u.burnUntil>s.time)) break;
  }
  for (const t of s.teams) {
    assert.equal(t.hp,t.maxHp);
    assert.equal(t.stats.supplies+Object.keys(t.stats.skills).length,0);
  }
  const outcome = alive[side] ? alive[1-side]?"unresolved":"wins" : alive[1-side]?"losses":"draws";
  return {distance:scene.distance,formation:scene.formation,side,sent,outcome,
    damage:s.teams[side].stats.byUnit.ram||0};
}

function test({assets,plans,opponents,variants}) {
  require(path.join(assets,"tactics.js"));
  require(path.join(assets,"sim.js"));
  const saved = setup();
  Sim.step(saved,settings.save);
  const rivals = Object.fromEntries(opponents.map(k=>[k,train(saved,enemies[k])]));
  const groups = [];
  for (const plan of plans) {
    const army = train(saved,orders[plan]);
    assert.ok(army.info.deployed.includes("ram"));
    for (const [opponent,enemy] of Object.entries(rivals)) for (const mode of variants) {
      const rows = scenarios.flatMap(scene=>[0,1].map(side=>fight(army,enemy,scene,side,mode)));
      groups.push({plan,opponent,mode,army:army.info,enemy:enemy.info,rows});
    }
  }
  return groups;
}
function totals(groups) {
  const rows = groups.flatMap(p=>p.rows);
  const result = {runs:rows.length,wins:0,losses:0,draws:0,unresolved:0,damage:0};
  for (const r of rows) { result[r.outcome]++; result.damage+=r.damage; }
  result.damage = Math.round(result.damage/rows.length);
  return result;
}
async function main() {
  const {values:v} = parseArgs({options:{
    assets:{type:"string"},jobs:{type:"string",default:"2"},json:{type:"boolean"},help:{type:"boolean",short:"h"},
    plans:{type:"string"},opponents:{type:"string",default:"spear,infantry,siege"},
    modes:{type:"string",default:"front,now,fire,2"},
  }});
  if (v.help) {
    console.log("node tests/charge-timing.cjs [--assets 资源目录] [--jobs 1..4] [--json]");
    console.log("--plans 15,20  选择编号 0～32，默认全测。--opponents spear,infantry,siege");
    console.log("--modes front,now,fire,2  前置即冲、后置即冲、后置首轮开火再冲、后置 2 秒。可指定其他整秒。");
    return;
  }
  const plans = v.plans ? list(v.plans).map(Number) : orders.map((_,i)=>i);
  const opponents = list(v.opponents), variants = list(v.modes), jobs = Number(v.jobs);
  assert.ok(Number.isInteger(jobs) && jobs>=1 && jobs<=4);
  assert.ok(plans.every(i=>Number.isInteger(i) && orders[i]),"编队编号范围为 0～32");
  assert.ok(opponents.every(k=>Object.hasOwn(enemies,k)),"对手仅限 spear、infantry、siege");
  assert.ok(variants.every(k=>Object.hasOwn(modes,k)||(/^[1-9]\d*$/.test(k)&&+k<settings.duration)),"冲锋模式无效");
  const assets = path.resolve(v.assets||path.join(__dirname,"../app/src/main/assets"));
  const shards = Array.from({length:Math.min(jobs,plans.length)},()=>[]);
  plans.forEach((id,i)=>shards[i%shards.length].push(id));
  const groups = (await Promise.all(shards.map(ids=>new Promise((resolve,reject)=>{
    const workerData = {assets,plans:ids,opponents,variants};
    const w = new Worker(__filename,{workerData});
    w.once("message",resolve);
    w.once("error",reject);
    w.once("exit",code=>{if(code)reject(Error("Worker exited "+code));});
  })))).flat().sort((a,b)=>a.plan-b.plan);
  const summary = [...opponents,"all"].flatMap(opponent=>variants.map(mode=>({opponent,mode,
    ...totals(groups.filter(g=>g.mode===mode && (opponent==="all"||g.opponent===opponent))),
  })));
  if (v.json) console.log(JSON.stringify({settings,summary,groups}));
  else {
    console.log("对手\t时机\t场次\t胜/负/同归/未决\t自爆战车场均实际伤害");
    for (const s of summary)
      console.log([label[s.opponent],tactic(s.mode),s.runs,[s.wins,s.losses,s.draws,s.unresolved].join("/"),s.damage].join("\t"));
  }
}
if (!isMainThread) parentPort.postMessage(test(workerData));
else main().catch(e=>{ console.error(e);process.exitCode=1; });
