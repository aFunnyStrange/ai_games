"use strict";

// End-to-end games with the public command surface. The coach only sees the
// player's view. The observer reads both sides, but never writes match state.
const assert = require("node:assert/strict");
const { parseArgs } = require("node:util");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
const opening = ["mine","mine","factory","mine","mine","factory"];
const plans = {
  sapper: ["sapper"], ram: ["ram"], escort: ["tank","sapper","ram"],
  // Ordinary units in the same class, at the same purchase cadence.
  rifle: ["rifle"], mixed:["rifle","tank"], grenadier: ["grenadier"], tank: ["tank"],
};
const counters = {
  sapper: ["prismTank","cryo","heavy","tower","flame","frost","prism"],
  ram: ["hunter","cryo","antitank","rail","frost","breaker"],
};
const tanks = new Set(["tank","behemoth","apocalypse"]);
const charge = u => sim.catalog[u.id].suicide;
const active = u => !u.holding && !u.guard && u.destination === undefined && u.hp > 0;
const round = n => Math.round(n*10)/10;

function player(plan, initial) {
  const pending = [...opening];
  const next = {};
  let waiting;
  return view => {
    const { time } = view;
    const buy = id => ({type:"buy",id});
    if (pending.length) return sim.reason(view,0,pending[0]) ? null : buy(pending.shift());
    // Leave the original garrison in position. Only send paid reinforcements.
    const own = view.units.filter(u => !u.side && u.uid >= initial && sim.catalog[u.id].speed);
    const troops = own.filter(u => u.holding && !charge(u) && plans[plan].includes(u.id));
    if (troops.length) return {type:"attack",ids:troops.map(u => u.uid)};
    if (sim.chargeCount(view,0)) {
      waiting ??= time;
      const front = Math.max(...own.filter(u => charge(u) && u.holding).map(u => u.x));
      const lead = own.some(u => tanks.has(u.id) && active(u) && u.x-front >= 240 && u.x-front < sim.SCREEN);
      if (plan !== "escort" || lead || time-waiting >= 7) {
        waiting = undefined;
        return {type:"charge"};
      }
    }
    for (const id of plans[plan]) {
      if (time < next[id] || sim.reason(view,0,id)) continue;
      const cadence = ({rifle:"sapper",grenadier:"sapper",tank:"ram"})[id] || id;
      next[id] = time + sim.catalog[cadence].cooldown;
      return buy(id);
    }
  };
}

function game(level, plan, seed, seconds) {
  const s = sim.create({ai:true,difficulty:level,seed});
  const initial = s.nextUid;
  const decide = player(plan,initial);
  const observed = plan === "escort" ? ["sapper","ram"] : plans[plan];
  const counter = observed.length > 1 ? new Set([...counters.sapper,...counters.ram]) :
    new Set(counters[sim.catalog[plan].kind === "inf" ? "sapper" : "ram"]);
  const purchases = [], known = {}, launches = new Map(), members = new Map();
  let dispatched = new Map();
  const stats = s.teams[1].stats;
  const blasts = [0,1].map(() => ({contact:0,shot:0,shotHits:0,hit:0,damage:0,hits:0}));
  let firstSeen = null, waves = 0;
  while (s.time < seconds && s.winner === null) {
    if (s.tick % 30 === 0) {
      const action = decide(sim.playerView(s,0));
      if (action) {
        assert.equal(sim.command(s,0,action),"");
        if (action.type === "charge") waves++;
      }
    }
    if (firstSeen === null && s.units.some(u => !u.side && u.uid >= initial &&
        observed.includes(u.id) && sim.visible(s,1,u))) firstSeen = s.time;
    const seq = s.seq, spent = stats.spent;
    sim.step(s,1/30);
    if (stats.spent !== spent) {
      for (const [id,count] of Object.entries(stats.orders)) {
        if (count === known[id]) continue;
        known[id] = count;
        purchases.push({time:s.time,id,counter:counter.has(id)});
      }
    }
    for (let i = s.events.length-1; i >= 0 && s.events[i].seq > seq; i--) {
      const e = s.events[i];
      if (e.type !== "death" || !e.charge) continue;
      const b = blasts[e.side];
      b[e.charge]++;
      b.hit += +(e.actualDamage > 0);
      b.shotHits += +(e.charge === "shot" && e.actualDamage > 0);
      b.damage += e.actualDamage;
      b.hits += e.targets;
      const group = members.get(e.uid);
      if (group) {
        group.damage += e.actualDamage;
        group.hits += e.targets;
        group.blasts++;
        members.delete(e.uid);
      }
    }
    const escorts = s.units.filter(u => u.side && tanks.has(u.id) && active(u));
    dispatched = new Map(escorts.map(u => [u.uid,dispatched.get(u.uid) ?? s.time]));
    // The AI marches toward decreasing x. Observe only the leading member
    // once per squad, and only a tank within one screen ahead of that member.
    const rushing = s.units.filter(u => u.side && charge(u) && active(u)).sort((a,b) => a.x-b.x);
    for (const u of rushing) {
      const key = sim.unitKey(u);
      if (!launches.has(key)) {
        const tank = escorts.filter(v => v.x < u.x && u.x-v.x <= sim.SCREEN).sort((a,b) => b.x-a.x)[0];
        const line = sim.LINES[s.teams[1].line-1] ?? 290;
        const defending = s.units.some(v => !v.side && !v.y && sim.catalog[v.id].speed &&
          sim.WIDTH-v.x < line+770 && sim.visible(s,1,v));
        launches.set(key,{id:u.id,tick:s.tick,time:round(s.time),defending,tank:tank?.id ?? null,
          gap:tank ? round(u.x-tank.x) : null, headStart:tank ? round(s.time-dispatched.get(tank.uid)) : null,
          coveredAtSight:null,blasts:0,damage:0,hits:0});
      }
      const group = launches.get(key);
      members.set(u.uid,group);
      if (group.coveredAtSight === null && s.winner === null && sim.visible(s,0,u)) {
        group.coveredAtSight = escorts.some(v => v.x < u.x && u.x-v.x <= sim.SCREEN);
      }
    }
  }
  for (const side of [0,1]) {
    const by = s.teams[side].stats.byUnit;
    assert.equal((by.sapper||0)+(by.ram||0),blasts[side].damage);
  }
  const after = firstSeen === null ? [] : purchases.filter(p => p.time > firstSeen && p.time <= firstSeen+90);
  const response = after.filter(p => p.counter);
  const composition = {};
  for (const {id} of response) composition[id] = (composition[id] || 0)+1;
  return {level,plan,seed,seconds:s.time,player:s.teams[0].stats.orders,waves,
    firstSeen, reaction:response.length ? round(response[0].time-firstSeen) : null,
    composition,after,blasts,launches:[...launches.values()]};
}

function main() {
  const {values:args} = parseArgs({options:{
    levels:{type:"string",default:"0,1,2,3,4"}, plans:{type:"string",default:"sapper,ram,escort,rifle,mixed"},
    seeds:{type:"string",default:"84"}, seconds:{type:"string",default:"180"},
    json:{type:"boolean"},help:{type:"boolean"},
  }});
  if (args.help) {
    console.log("node tests/ai-charge.cjs [--levels 0,1,2,3,4] [--plans sapper,ram,escort,rifle,mixed,grenadier,tank] [--seconds 180] [--seeds 84] [--json]");
    return;
  }
  const seconds = Number(args.seconds);
  assert(Number.isInteger(seconds) && seconds > 0 && seconds <= 1800);
  const rows = [];
  for (const seed of args.seeds.split(",").map(Number)) for (const level of args.levels.split(",").map(Number)) {
    for (const plan of args.plans.split(",")) {
      assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
      assert(Number.isInteger(level) && sim.difficulties[level] && Object.hasOwn(plans,plan));
      rows.push(game(level,plan,seed,seconds));
    }
  }
  if (args.json) return console.log(JSON.stringify(rows,null,2));
  console.log("保留初始驻军，4 矿 2 厂后持续增援。rifle 生产步枪班，mixed 生产步枪班和主战坦克。");
  console.log("按新兵首次进入 AI 视野后 90 秒内的克制单位订单统计，含常规采购。命中按实际扣血的爆点计。");
  console.log("AI 掩护按自爆组首次出击时前方一屏内有出击的主战、重坦或天启计。距离单位为地图坐标。");
  console.log("难度\t种子\t玩家\t冲锋波\t看见秒\t首单延时\t克制采购\t玩家命中/爆点/伤害\tAI掩护/出击组\t坦克领先均距/秒\t进入玩家视野时仍有掩护/已暴露\tAI命中/爆点/伤害");
  for (const r of rows) {
    const [p,b] = r.blasts;
    const covered = r.launches.filter(o => o.tank);
    const exposed = r.launches.filter(o => o.coveredAtSight !== null);
    const mean = key => covered.length ? round(covered.reduce((n,o)=>n+o[key],0)/covered.length) : "-";
    const buys = Object.entries(r.composition).map(([k,v]) => sim.catalog[k].name+"×"+v).join("、");
    console.log([sim.difficulties[r.level].name,r.seed,r.plan,r.waves,r.firstSeen===null?"-":round(r.firstSeen),
      r.reaction??"-",buys||"-",p.hit+"/"+(p.shot+p.contact)+"/"+p.damage,covered.length+"/"+r.launches.length,
      mean("gap")+"/"+mean("headStart"),exposed.filter(o=>o.coveredAtSight).length+"/"+exposed.length,
      b.hit+"/"+(b.shot+b.contact)+"/"+b.damage].join("\t"));
  }
  for (const r of rows) {
    for (const tick of new Set(r.launches.map(o => o.tick))) {
      const group = r.launches.filter(o => o.tick === tick);
      if (new Set(group.map(o => o.id)).size < 2) continue;
      console.log(sim.difficulties[r.level].name,r.plan,r.seed,group[0].time+" 秒 AI 兵车协同冲锋",
        group.map(o=>sim.catalog[o.id].name+" "+(o.tank ? sim.catalog[o.tank].name+"领先"+o.gap : "无掩护")+
          " 实伤"+o.damage).join("，"));
    }
  }
}
if (require.main === module) main();
module.exports = {game};
