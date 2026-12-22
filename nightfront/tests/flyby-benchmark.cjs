"use strict";

// A controlled live-fire exercise using the real 30 Hz simulation. The same
// airframes sortie repeatedly. Only built-in turnaround repairs apply.
const { parseArgs } = require("node:util");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { values: args } = parseArgs({ options: {
  defenses: { type:"string" }, wings: { type:"string" }, sorties: { type:"string", default:"3" },
  hp: { type:"string", default:"1" }, speed: { type:"string", default:"1" },
  "fighter-hp": { type:"string" }, "bomber-hp": { type:"string" },
  ground: { type:"string", default:"1" }, air: { type:"string", default:"1" },
  garrison: { type:"boolean" }, json: { type:"boolean" }, help: { type:"boolean" },
  assets: { type:"string", default:path.join(__dirname,"../app/src/main/assets") },
} });

// Offset in front of the tower. The 100 and 175 sites are inside buildEdge.
const defenses = {
  line1: [1], line2: [2], line3: [3],
  sam: [1,"sam"], double: [1,"sam","sam"], flak: [1,"flak"],
  mixed: [1,"sam","flak"], barrage: [1,"sam","flakTower"],
  fighter: [1,"fighter"], pair: [1,"fighter","fighter"],
  fleet: [1,"fortress"], screen: [1,"fortress","bastion"],
};
const wings = {
  fighter: ["fighter"], bomber: ["bomber"], escort: ["bomber","fighter"],
};
if (args.help) {
  console.log("node tests/flyby-benchmark.cjs [--sorties 3] [--garrison] [--assets 目录] [--json]");
  console.log("  --defenses " + Object.keys(defenses).join(","));
  console.log("  --wings " + Object.keys(wings).join(","));
  console.log("  --hp 1 --speed 1 --ground 1 --air 1 [--fighter-hp 250 --bomber-hp 310]");
  console.log("倍率作用于双方掠袭飞机的耐久、速度、地面来袭伤害和空中来袭伤害。单独指定的耐久优先。仅在本进程内生效。");
  process.exit(0);
}
function list(key, table) {
  const keys = args[key] ? args[key].split(",") : Object.keys(table);
  for (const k of keys) assert(Object.hasOwn(table,k), key + " 无效选项 " + k);
  return keys;
}
for (const key of ["hp","speed","ground","air","sorties"]) {
  args[key] = Number(args[key]);
  assert(args[key] > 0 && args[key] <= 10, "倍率和轮次需在 (0,10] 内");
}
assert(Number.isInteger(args.sorties));
const assets = path.resolve(args.assets);
require(path.join(assets,"tactics.js"));
const file = path.join(assets,"sim.js");
if (args.air === 1 && args.ground === 1) {
  require(file);
} else {
  // Apply damage multipliers before rounding only to aircraft in flight.
  // The production script is never edited or copied back to the application.
  const code = fs.readFileSync(file,"utf8");
  const point = "const damage = deal(s,shot,u,Math.round(";
  assert.equal(code.split(point).length,2,"请按新版伤害计算更新测试插桩点");
  const tuned = code.replace(point,
    'if (def(u).flyby && !u.holding) power *= catalog[shot.id]?.altitude ? airFactor : groundFactor;\n    ' + point);
  new Function("groundFactor","airFactor",tuned)(args.ground,args.air);
}
const sim = globalThis.Sim;
for (const id of ["fighter","bomber"]) {
  const d = sim.catalog[id];
  const hp = Number(args[id+"-hp"] ?? Math.round(d.hp * args.hp));
  assert(Number.isSafeInteger(hp) && hp > 0 && hp <= 9999, "请输入合理的飞机耐久");
  d.hp = hp;
  d.speed *= args.speed;
}

function exercise(defense, wing) {
  const [line,...extras] = defenses[defense];
  const s = sim.create({ai:false,seed:84});
  const mark = sim.WIDTH - sim.LINES[line-1];
  // A line is tested after earlier towers have fallen, with all stronger
  // rear towers intact. Remove the mobile garrison to isolate fixed defenses.
  s.units = s.units.filter(u => u.line ? !u.side || u.line >= line : args.garrison && u.side);
  for (const u of s.units) if (!u.line) u.x += sim.LINES[0] - sim.LINES[line-1];
  s.teams[1].line = line;
  s.teams[1].buildEdge = sim.LINES[line-1] + 190;
  function place(side,id,x) {
    const d = sim.catalog[id], hp = d.hp;
    const u = { uid:s.nextUid++, id, side, x, y:d.altitude, hp, maxHp:hp,
      holding:false, moving:false, guard:!!d.speed && !d.flyby, cooldown:.25 };
    if (!d.speed) u.slot = sim.WIDTH - x;
    s.units.push(u);
    return u;
  }
  extras.forEach((id,i) => place(1,id,mark - 100 - i*75));
  const squad = wings[wing].map((id,i) => place(0,id,sim.LINES[0]-460+i*94));
  const primary = squad[0], records = [];
  sim.updateVision(s);
  let returning = false, pending = null, shots = 0, previousDamage = 0;
  // Allow a complete run even at reduced speed and if an escort is lost.
  const planned = args.sorties * (sim.WIDTH / sim.catalog[primary.id].speed + 18);
  while (s.time < planned && s.winner === null && records.length < args.sorties) {
    const seq = s.seq;
    sim.step(s,1/30);
    for (const e of s.events) {
      if (e.seq > seq && e.type === "shot" && e.uid === primary.uid) shots++;
    }
    if (!pending && ((!returning && primary.returning) || primary.hp <= 0)) {
      pending = { time:s.time, hp:Math.max(0,primary.hp), shots };
    }
    returning = primary.returning;
    // Count the final bombs even if the plane is shot down over its target.
    if (pending && s.time >= pending.time + .8) {
      const total = s.teams[0].stats.byUnit[primary.id] || 0;
      records.push({ ...pending, damage:total-previousDamage });
      previousDamage = total;
      shots = 0;
      pending = null;
      if (primary.hp <= 0) break;
    }
  }
  assert(records.length && (primary.hp <= 0 || records.length === args.sorties),
    defense + "/" + wing + " 未完成测试");
  return { defense, wing, initial:primary.maxHp, records,
    completed:records.filter(p => p.hp > 0).length, damage:previousDamage,
    escortHP:squad[1]?.hp, escortDamage:squad[1] && (s.teams[0].stats.byUnit.fighter || 0),
    taken:s.teams[1].stats.byUnit };
}
const rows = list("defenses", defenses).flatMap(d => list("wings", wings).map(w => exercise(d,w)));
if (args.json) console.log(JSON.stringify(rows,null,2));
else {
  console.log("防线\t编队\t生还轮次\t各轮剩余耐久\t各轮射击或投弹\t各轮有效伤害\t护航伤害");
  for (const row of rows) {
    const values = key => row.records.map(r => r[key]).join("/");
    console.log([row.defense,row.wing,row.completed,values("hp"),values("shots"),values("damage"),row.escortDamage ?? "-"].join("\t"));
  }
}
