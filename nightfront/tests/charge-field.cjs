"use strict";

// Paired mobile encounters in the production 30 Hz simulation. Only starting
// positions and formations vary. Release the escort, rush and defenders
// on the same simulation tick using their respective deployment commands.
const assert = require("node:assert/strict");
const { parseArgs } = require("node:util");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
const { values: args } = parseArgs({ options: {
  samples: { type:"string", default:"24" }, defenses: { type:"string" },
  json: { type:"boolean" }, help: { type:"boolean" },
} });
const formations = {
  dense: ["rifle","rifle"], armor: ["tank","tank"], mixed: ["tank","heavy","rocket"],
  heavy: ["heavy"], doubleHeavy: ["heavy","heavy"], sniper: ["sniper"], mortar: ["mortarCrew"],
  coil: ["coil"], prism: ["prismTank"], rocket: ["rocket"], hunter: ["hunter"],
  doubleHunter: ["hunter","hunter"], breaker: ["breaker"], cryo: ["cryo"],
  freezeMG: ["cryo","heavy"], freezeMortar: ["cryo","mortarCrew"],
  freezeHunter: ["cryo","hunter"], freezePrism: ["cryo","prismTank"],
  hunterPrism: ["hunter","prismTank"], hunterScreen: ["hunter","cryo","cryo","hunter"],
};
if (args.help) {
  console.log("node tests/charge-field.cjs [--samples 24] [--defenses dense,armor,mixed] [--json]");
  console.log(Object.keys(formations).join(","));
  process.exit(0);
}
const samples = Number(args.samples);
assert(Number.isSafeInteger(samples) && samples > 0 && samples <= 1000);
const choices = args.defenses?.split(",") ?? Object.keys(formations);
for (const key of choices) assert(Object.hasOwn(formations,key), "未知编队 " + key);
const total = xs => xs.reduce((a,b) => a+b, 0);

function trial(id, defense, escort, index) {
  const s = sim.create({ai:false, seed:3800+index});
  s.units = s.units.filter(u => u.line);
  // One deterministic position sample per row, shared by both cover cases.
  // Defender spacing ranges from packed march ranks to fresh squad spacing.
  const gap = 650 + (index * 83 % 201);
  const pitch = .60 + (index * 17 % 41) / 100;
  const lead = 245 + (index * 37 % 116);
  const origin = (sim.WIDTH-gap)/2;
  const side = index % 2;
  function deploy(owner, ids, front, scale) {
    const result = [];
    let position = front;
    let previous = null;
    for (const kind of ids) {
      const d = sim.catalog[kind];
      const squadId = s.nextUid;
      for (let i = 0; i < (d.squad || 1); i++) {
        if (previous) position -= ((previous.width+d.width)/2+8) * scale;
        const u = { uid:s.nextUid++, id:kind, side:owner, hp:d.hp, maxHp:d.hp,
          x:owner ? sim.WIDTH-position : position, y:d.altitude, holding:true,
          moving:false, cooldown:.25+.1*i };
        if (d.squad) u.squadId = squadId;
        result.push(u);
        s.units.push(u);
        previous = d;
      }
    }
    return result;
  }
  const charges = deploy(side,[id],origin,1);
  if (escort) deploy(side,["tank"],origin+lead,1);
  const targets = deploy(1-side,formations[defense],origin,pitch);
  sim.updateVision(s);
  if (escort) assert.equal(sim.command(s,side,{type:"attack"}),"");
  assert.equal(sim.chargeCount(s,side),1);
  assert.equal(sim.command(s,side,{type:"charge"}),"");
  assert.equal(sim.chargeCount(s,side),0);
  assert.equal(sim.command(s,1-side,{type:"attack"}),"");

  const detonations = [];
  // Stop at the end of this charge. If the entire defending group dies first,
  // survivors are unused charges, not failed attacks or successful intercepts.
  const active = () => charges.some(u => u.hp > 0) && targets.some(u => u.hp > 0);
  while (active() && s.time < 12) {
    const seq = s.seq;
    sim.step(s,1/30);
    for (const e of s.events) {
      if (e.seq <= seq || e.type !== "death" || e.side !== side || e.id !== id) continue;
      assert(["contact","shot"].includes(e.charge), "模拟器缺少自爆结算事件");
      assert(Number.isInteger(e.targets) && e.targets >= 0);
      assert.equal(e.targets > 0, e.actualDamage > 0);
      const nearest = Math.min(...targets.filter(u => u.hp > 0).map(u => Math.abs(u.x-e.x)));
      detonations.push({ mode:e.charge, damage:e.actualDamage, hits:e.targets,
        outside:e.charge==="shot" && !e.targets && Number.isFinite(nearest) && nearest > sim.catalog[id].splash });
    }
  }
  assert(!active(), "超过 12 秒的遭遇战，需检查阵距或单位行为");
  assert.equal(detonations.length,charges.filter(u => u.hp <= 0).length);
  const stats = s.teams[side].stats;
  const damage = total(detonations.map(e => e.damage));
  const tankDamage = stats.byUnit.tank || 0;
  assert.equal(damage,stats.byUnit[id] || 0);
  assert.equal(damage+tankDamage,stats.damage);
  assert.equal(stats.damage,total(targets.map(u => u.maxHp-u.hp)));
  assert(!s.teams.some(t => t.stats.supplies));
  const shots = detonations.filter(e => e.mode === "shot");
  const contact = detonations.length - shots.length;
  return {
    deployed:charges.length, contact, shot:shots.length, unused:charges.length-detonations.length,
    shotHits:shots.filter(e => e.hits).length, outside:shots.filter(e => e.outside).length,
    touched:+(contact > 0), hit:+(damage > 0),
    stopped:+(shots.length === charges.length && shots.every(e => e.outside)),
    hits:total(detonations.map(e => e.hits)), damage, shotDamage:total(shots.map(e => e.damage)), tankDamage,
  };
}

function run(id, defense, escort) {
  const rows = Array.from({length:samples},(_,i) => trial(id,defense,escort,i));
  const sums = {};
  for (const key of Object.keys(rows[0])) sums[key] = total(rows.map(r => r[key]));
  const roster = formations[defense];
  return { id, defense, roster, cost:total(roster.map(k => sim.catalog[k].cost)),
    escort, samples, ...sums };
}
const results = [];
for (const id of ["sapper","ram"]) for (const defense of choices) {
  for (const escort of [false,true]) results.push(run(id,defense,escort));
}
if (args.json) {
  console.log(JSON.stringify(results,null,2));
} else {
  console.log("每项 " + samples + " 次移动遭遇。接触、命中、全拦按整波计，早爆命中按被击毁的个体计。");
  console.log("全拦要求所有自爆单位均在伤害半径外被击毁。炸伤人次含重复。伤害按每波实扣生命均值。");
  console.log("单位\t掩护\t敌军\t花费\t接触%\t命中%\t全拦%\t早爆命中/被击毁\t炸伤人次\t自爆伤害\t其中早爆\t掩护伤害");
  for (const r of results) {
    const avg = x => (x/samples).toFixed(1);
    const formation = r.roster.map(k => sim.catalog[k].name).join("+");
    console.log([sim.catalog[r.id].name, r.escort?"坦克":"无", formation, r.cost, avg(r.touched*100), avg(r.hit*100),
      avg(r.stopped*100), r.shotHits+"/"+r.shot, avg(r.hits), avg(r.damage), avg(r.shotDamage),
      avg(r.tankDamage)].join("\t"));
  }
}
