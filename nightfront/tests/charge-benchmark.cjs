"use strict";

// node tests/charge-benchmark.cjs --distances 600,220 --groups 1,3 --json
// A deterministic firing range. Only initial positions and loadout are scripted.
// Targeting, fog, shot flight, splash, deaths and HP all come from the live Sim.
const assert = require("node:assert/strict");
const path = require("node:path");
const { parseArgs } = require("node:util");
const guns = ["tower", "flame", "prism", "antitank"];
const defenses = ["unarmed", "cluster", ...guns, "line1", "line2", "line3"];
const charges = ["sapper", "ram"];
const seed = 84;
const round = n => Math.round(n * 100) / 100;

function load(assets = path.join(__dirname, "../app/src/main/assets")) {
  require(path.resolve(assets, "tactics.js"));
  require(path.resolve(assets, "sim.js"));
  return globalThis.Sim;
}

function exercise(sim, { charge, defense, groups = 1, distance = 600, towers = 1, side = 0 }) {
  assert.ok(charges.includes(charge) && defenses.includes(defense));
  assert.ok(groups > 0 && towers > 0 && distance > 0 && (side === 0 || side === 1));
  const line = defense.startsWith("line") ? Number(defense.at(-1)) : 0;
  const s = sim.create({ ai:false, sandbox:!line, seed });
  const enemy = 1 - side;
  const card = sim.catalog[charge], members = card.squad || 1;
  const pitch = card.width + 8, count = groups * members;
  const dir = side ? -1 : 1;
  const mark = line ? sim.LINES[line-1] : sim.WIDTH / 2 - sim.SCREEN;
  const front = enemy ? sim.WIDTH - mark : mark;
  const local = (team,x) => team ? sim.WIDTH - x : x;
  const at = offset => front + dir * offset;
  assert.ok(local(side,at(-distance - (count-1)*pitch)) > sim.BUILD_MIN, "冲锋队尾超出地图");
  const attackers = [], victims = [];
  // No pre-battle supply collection, radar, skills, overtime or extra garrison.
  s.supplyPlan.nextAt = 1000;
  function place(team, id, x, attrs = {}) {
    const d = sim.catalog[id];
    const u = { id, side:team, uid:s.nextUid++, x, y:d.altitude, hp:d.hp, maxHp:d.hp,
      cooldown:0, holding:false, moving:false, ...attrs };
    if (!d.speed) u.slot = local(team,x);
    s.units.push(u);
    return u;
  }
  let gap = 0, gunCount = 0;
  if (line) {
    // Real fortifications retain their positions, power, range, reload and HP.
    s.units = s.units.filter(u => u.line && (u.side === side || u.line >= line));
    s.teams[enemy].line = s.supplyPlan.lines[enemy] = line;
    // Isolate interception at a fixed starting distance once scouts have
    // secured the approach. Traversal itself is covered by scouting.test.
    s.teams[side].scouting = sim.GAPS.map(g=>g.ticks);
    s.teams[side].scoutReach = sim.GAPS.map(g=>g.required);
    s.teams[enemy].buildEdge = mark + 190;
    for (const u of s.units) {
      u.cooldown = 0;
      if (u.side === enemy) {
        victims.push(u);
        if (u.line === line) gunCount++;
      }
    }
  } else {
    s.units = [];
    let rear = 0;
    if (guns.includes(defense)) {
      gunCount = towers;
      gap = sim.spacing(defense, defense);
      for (let i = 0; i < towers; i++) victims.push(place(enemy,defense,at(i*gap)));
      // Keep the passive catchers beyond a charge's blast radius. They
      // prevent surviving charges from running to HQ after destroying a tower.
      rear = (towers-1)*gap + card.splash + 20;
    }
    const stride = defense === "cluster" ? 36 : sim.catalog.apocalypse.width;
    const targets = Math.max(3, Math.ceil(count * card.damage * card.armor / sim.catalog.apocalypse.hp) + 2);
    for (let i = 0; i < targets; i++) {
      victims.push(place(enemy,"apocalypse",at(rear+i*stride),{ guard:true, cooldown:1000 }));
    }
  }
  victims.push(s.teams[enemy]);
  for (let i = 0; i < groups; i++) {
    const squadId = s.nextUid;
    for (let j = 0; j < members; j++) {
      const u = place(side, charge, at(-distance - attackers.length*pitch), { holding:true });
      if (card.squad) u.squadId = squadId;
      attackers.push(u);
    }
  }
  sim.updateVision(s);
  assert.equal(sim.armyCount(s,side), groups);
  assert.equal(sim.chargeCount(s,side), groups);
  assert.equal(sim.command(s,side,{ type:"charge" }), "");
  assert.equal(sim.chargeCount(s,side), 0);

  const deaths = [], fire = {}, seen = new Set(), hits = new Map();
  const timeout = 30 * (15 + Math.ceil((distance + pitch*count + gap*towers) / card.speed));
  while (s.tick < timeout && s.winner === null && seen.size < count) {
    const seq = s.seq;
    // Retain victims alive at the start of this exact simulation tick. A
    // lethal detonation removes its target before the event log is inspected.
    const alive = victims.filter(v => v.hp > 0);
    sim.step(s, 1/30);
    for (const e of s.events) {
      if (e.seq <= seq) continue;
      if (e.type === "shot" && e.side === enemy) fire[e.id] = (fire[e.id] || 0) + 1;
      if (e.side !== side || e.id !== charge) continue;
      if (e.type === "hit") {
        assert.ok(!hits.has(e.uid), "单个冲锋者重复爆炸");
        hits.set(e.uid, e);
      }
      if (e.type !== "death") continue;
      assert.ok(!seen.has(e.uid) && attackers.some(u => u.uid === e.uid), "重复或非本轮自爆");
      seen.add(e.uid);
      assert.ok(["shot","contact"].includes(e.charge), "模拟缺少死亡原因，不能将死亡视为接触");
      assert.equal(hits.get(e.uid)?.x, e.x, "爆心必须等于阵亡点");
      assert.equal(hits.get(e.uid).radius,card.splash);
      assert.ok(Number.isSafeInteger(e.actualDamage) && e.actualDamage >= 0);
      assert.ok(Number.isSafeInteger(e.targets) && (e.targets > 0) === (e.actualDamage > 0));
      const nearest = Math.min(...alive.map(v => Math.abs(e.x - v.x)));
      const outside = e.charge === "shot" && nearest > card.splash + 1e-8;
      if (outside) assert.equal(e.actualDamage, 0, "半径外击毁却造成伤害");
      if (e.charge === "contact") assert.ok(nearest <= card.range + 1e-8, "未接触即被判定为接触");
      deaths.push({ uid:e.uid, time:round(e.time), cause:e.charge, x:round(e.x),
        nearest:round(nearest), outside, actualDamage:e.actualDamage, targets:e.targets });
    }
  }
  const label = [charge, groups, defense, towers, distance, side].join("/");
  assert.equal(seen.size,count,label+" 尚有冲锋者存活");
  assert.ok(attackers.every(u => u.hp === 0 && !s.units.includes(u)), label);
  assert.equal(hits.size,count,label+" 爆炸次数与出击数不一致");
  const affected = victims.filter(u => u.hp < u.maxHp).map(u => ({
    uid:u.uid, id:u.id, x:round(u.x), hp:u.hp, damage:u.maxHp-u.hp,
  }));
  const damage = affected.reduce((n,u) => n + u.damage, 0);
  const armorDamage = affected.reduce((n,u) => n + (u.id === "apocalypse" ? u.damage : 0), 0);
  const baseDamage = s.teams[enemy].maxHp - s.teams[enemy].hp;
  const shot = deaths.filter(e => e.cause === "shot");
  const contact = deaths.filter(e => e.cause === "contact");
  const sum = events => events.reduce((n,e) => n + e.actualDamage, 0);
  assert.equal(s.teams[enemy].kills, shot.length, label+" 接触自爆不应计为击杀");
  assert.equal(damage, sum(deaths), label+" 受害者净损与逐爆伤害不符");
  assert.equal(damage, s.teams[side].stats.byUnit[charge] || 0, label+" 复盘伤害不符");
  assert.equal(damage, s.teams[side].stats.damage, label+" 存在外部干扰");
  const outside = shot.filter(e => e.outside).length;
  return { charge, groups, count, pitch, distance, side, defense, towers:gunCount, towerGap:gap || null,
    hp:card.hp, radius:card.splash, contact:contact.length, shot:shot.length, outside,
    shotHits:shot.filter(e => e.actualDamage > 0).length, shotDamage:sum(shot), contactDamage:sum(contact),
    damage, gunDamage:damage-armorDamage-baseDamage, armorDamage, baseDamage,
    stopped:contact.length === 0, safe:outside === count && damage === 0,
    duration:round(s.time), fire, affected, deaths };
}

function benchmark(sim, settings) {
  const rows = [], thresholds = [];
  for (const distance of settings.distances) for (const groups of settings.groups) {
    for (const charge of settings.charges) for (const defense of settings.defenses) {
      const run = towers => exercise(sim, {charge, defense, groups, distance, towers, side:settings.side});
      const cases = Array.from({length:guns.includes(defense) ? settings.maxTowers : 1}, (_,i) => run(i+1));
      rows.push(...cases);
      if (!guns.includes(defense)) continue;
      // Exhaustive scan: adding a rear tower can alter shot timing. Do not
      // infer success at every higher count from the first clean interception.
      thresholds.push({ charge, groups, distance, defense,
        firstStopped:cases.find(r => r.stopped)?.towers ?? null,
        firstSafe:cases.find(r => r.safe)?.towers ?? null,
        safeCounts:cases.filter(r => r.safe).map(r => r.towers) });
    }
  }
  return { settings:{...settings,seed,fps:30}, thresholds, rows };
}

function main() {
  const {values:a} = parseArgs({ options:{
    help:{type:"boolean",short:"h"}, json:{type:"boolean"}, assets:{type:"string"},
    charges:{type:"string",default:charges.join(",")}, defenses:{type:"string",default:defenses.join(",")},
    groups:{type:"string",default:"1,3"}, distances:{type:"string",default:"600,220"},
    "max-towers":{type:"string",default:"8"}, reverse:{type:"boolean"},
  }});
  if (a.help) {
    console.log("node tests/charge-benchmark.cjs [--json] [--reverse] [--assets 目录]");
    console.log("--charges " + charges.join(",") + "  --defenses " + defenses.join(","));
    console.log("--groups 1,3  --distances 600,220  --max-towers 8");
    console.log("班数按购买次数计算，距离从队首中心量至最前方目标。队员间距为单位宽度加 8。");
    console.log("无火力对照为静止天启坦克，unarmed 间距 100，cluster 间距 36。");
    console.log("常规塔从 1 座扫到指定上限，按最近合法间距向后排。预设防线保留原塔，无驻军。");
    console.log("若常规塔全毁，后续冲锋者会撞上后方静止天启。总伤害包括这些坦克的实际扣血。");
    console.log("全拦截仅要求无人接触。安全要求每次击毁均在伤害半径外，且总伤害为零。");
    return;
  }
  function numbers(value, max) {
    const ns = value.split(",").map(Number);
    assert.ok(ns.every(n => Number.isSafeInteger(n) && n > 0 && n <= max), "数值超出范围 " + value);
    return ns;
  }
  const settings = {
    charges:a.charges.split(","), defenses:a.defenses.split(","),
    groups:numbers(a.groups,12), distances:numbers(a.distances,4*1040),
    maxTowers:Number(a["max-towers"]), side:a.reverse ? 1 : 0,
  };
  assert.ok(Number.isSafeInteger(settings.maxTowers) && settings.maxTowers > 0 && settings.maxTowers <= 24);
  const result = benchmark(load(a.assets),settings);
  if (a.json) return console.log(JSON.stringify(result));
  console.log("距离\t冲锋\t人数或车数\t防御\t塔数\t接触\t击毁\t半径外\t击毁仍命中\t接触伤害\t击毁伤害\t总伤害\t塔损\t车损\t基地损失");
  for (const r of result.rows) {
    console.log([r.distance,r.charge,r.count,r.defense,r.towers,r.contact,r.shot,r.outside,
      r.shotHits,r.contactDamage,r.shotDamage,r.damage,r.gunDamage,r.armorDamage,r.baseDamage].join("\t"));
  }
  console.log("\n距离\t冲锋\t名额\t防御\t首次全拦截\t首次安全拦截\t安全塔数（空白为未达成）");
  for (const t of result.thresholds) console.log([t.distance,t.charge,t.groups,t.defense,
    t.firstStopped ?? "-",t.firstSafe ?? "-",t.safeCounts.join(",")].join("\t"));
}

module.exports = { load, exercise, benchmark };
if (require.main === module) main();
