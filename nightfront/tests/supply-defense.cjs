"use strict";

// Paired, mirrored pressure tests. A single, pre-assembled wave attacks the
// next intact line. Prices and the build-time budget come from real income
// and production. The four main arms vary only the crate. Additional checks
// measure an untouched crate and one obtained by the attacking force.
const assert = require("node:assert/strict");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { values: args } = parseArgs({options:{
  assets:{type:"string",default:path.join(__dirname,"../app/src/main/assets")},
  lines:{type:"string",default:"2,3"}, sides:{type:"string",default:"0,1"},
  seeds:{type:"string",default:"7,83"}, levels:{type:"string",default:"low,mid,high"},
  decks:{type:"string",default:"mixed,armor,siege"}, kinds:{type:"string"},
  clock:{type:"string",default:"900"}, bank:{type:"string",default:"16"},
  defense:{type:"string",default:"6"}, seconds:{type:"string",default:"42"},
  gap:{type:"string",default:"500"}, unscouted:{type:"boolean"},
  help:{type:"boolean"},json:{type:"boolean"},
}});
if (args.help) {
  console.log("node tests/supply-defense.cjs [--kinds miss,haste,assault,guard] [--seeds 7,83]");
  console.log("  [--lines 2,3] [--sides 0,1] [--levels low,mid,high] [--decks mixed,armor,siege]");
  console.log("  [--clock 900] [--bank 16] [--defense 6] [--seconds 42] [--gap 500] [--unscouted] [--assets 目录] [--json]");
  console.log("clock 为战场时间，可用逗号分隔。bank 为攻方集结秒数，可用逗号分隔。defense 为守方余兵预算秒数，含抢箱侦察车。");
  console.log("gap 为进攻首车与箱子的初始距离。默认已探明，--unscouted 保留下一缓冲区探路。");
  console.log("四时点横评可使用 --clock 700,840,900,1000 --bank 16。探路对照可使用 --clock 840,900 --levels mid --seconds 108 --unscouted。");
  console.log("加测 --kinds miss,expired,enemy-assault,enemy-guard。expired 在开战前无人拾取直至过期，enemy 两组在守方撤离时投箱，由攻方行进中争夺。");
  process.exit(0);
}
require(path.resolve(args.assets,"tactics.js"));
require(path.resolve(args.assets,"sim.js"));
const sim=globalThis.Sim, tactics=globalThis.Tactics;
const decks = {
  mixed:["tank","heavy","howitzer","rocket","prismTank","hunter","behemoth","mortarCrew","bomber","apocalypse"],
  armor:["apocalypse","behemoth","tank","prismTank","lancer","coil","cryo","breaker"],
  siege:["tank","volley","howitzer","sniper","behemoth","mortarCrew","prismTank","apocalypse","rocket"],
};
const reserve=["scout","heavy","tank","rocket","hunter","flak","prismTank","behemoth"];
const levels = {low:4,mid:8,high:16};
const list = key => [...new Set(args[key].split(","))];
const numbers = key => list(key).map(Number);
const kinds = args.kinds ? list("kinds") : ["miss","haste","assault","guard"].filter(k=>k==="miss" || tactics.supplies[k]);
for (const k of kinds) assert(["miss","expired","enemy-assault","enemy-guard"].includes(k) ||
  Object.hasOwn(tactics.supplies,k),"未知补给 "+k);
for (const k of ["defense","seconds","gap"]) {
  args[k]=Number(args[k]);
  assert(args[k]>0 && Number.isFinite(args[k]));
}
const sum = xs => xs.reduce((a,b)=>a+b,0);
const round = x => Math.round(x*100)/100;
const at = (side,x) => side ? sim.WIDTH-x : x;

// Stocks are bounded by both the purchase price and one production queue.
// Repeated cards must have come off cooldown within this accumulation period.
function roster(rotation,mines,seconds) {
  const income=sim.incomeFor(mines,mines/2), rate=sim.rateFor(mines/2);
  const ready={}, ids=[];
  let spent=0, elapsed=0;
  for (let i=0;i<sim.MAX_ARMY;i++) {
    const id=rotation[i%rotation.length], d=sim.catalog[id];
    const start=Math.max(elapsed,ready[id]||0);
    if (spent+d.cost>income*seconds || start+d.time/rate>seconds) break;
    ids.push(id);
    elapsed=start+d.time/rate;
    ready[id]=start+d.cooldown;
    spent+=d.cost;
  }
  assert(ids.length,"集结时间不足");
  return {mines,income,rate,ids,spent};
}

function exercise({line,side,level,deck,seed,bank,clock},kind) {
  const s=sim.create({ai:false,seed}), enemy=1-side;
  const mark=sim.LINES[line-1], zone=sim.GAPS[line-2];
  const crate=sim.WIDTH-(zone.left+zone.right)/2;
  const defense=roster(reserve,levels[level],args.defense);
  const wave=roster(decks[deck],2*levels[level],bank);
  const local=x=>at(side,x);
  let random=seed>>>0;
  const roll=n=>Math.floor(((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296)*n);
  const gap=args.gap+roll(161)-80, spacing=.65+roll(36)/100;
  s.tick=clock*30;
  s.time=clock;
  s.units=s.units.filter(u=>u.line && (u.side===enemy || u.line>=line));
  s.teams[side].line=s.supplyPlan.lines[side]=line;
  s.teams[side].buildEdge=mark+190;
  s.teams[enemy].scouting=sim.GAPS.map((g,i)=>i<line-1-(args.unscouted?1:0) ? g.ticks : 0);
  s.teams[enemy].scoutReach=sim.GAPS.map((g,i)=>s.teams[enemy].scouting[i]?g.required:0);
  const towers=s.units.filter(u=>u.side===side && u.line===line);
  const capacity=sum(towers.map(u=>u.maxHp));
  function place(owner,id,x) {
    const d=sim.catalog[id];
    const unit={id,side:owner,uid:s.nextUid++,x,y:d.altitude,hp:d.hp,maxHp:d.hp,
      cooldown:.25,holding:false,guard:true,moving:false};
    s.units.push(unit);
    return unit;
  }
  for (const owner of [side,enemy]) {
    const mines=owner===side ? defense.mines : wave.mines;
    for (const [id,total] of [["mine",mines],["factory",mines/2]]) {
      // Every full level-3 site occupies its own plot. Any remainder
      // consolidates in pairs at the lower levels, starting at level 0.
      let remaining=total;
      while (remaining>0) {
        const level=Math.min(3,Math.floor(Math.log2(remaining))), stacks=2**level;
        const slot=sim.previewSite(s,owner,id);
        assert.notEqual(slot,null,"经济建筑需要独立地块");
        const unit=place(owner,id,at(owner,slot));
        Object.assign(unit,{slot,stacks,level});
        unit.hp=unit.maxHp=sim.catalog[id].hp*stacks;
        remaining-=stacks;
      }
    }
  }
  const invading=kind.startsWith("enemy-");
  const defenderBox=kind!=="miss" && kind!=="expired" && !invading;
  function drop(type,landAt) {
    s.supply={kind:type,x:local(crate),y:landAt>s.time ? 205 : 0,start:landAt-2.5,landAt,expiresAt:landAt+35,
      blockedSide:null,side:null,progress:0,contested:false};
  }
  if (kind==="expired") {
    // Run the entire 35-second collection window before either army arrives.
    // No production, strikes or skills are scheduled during this prelude.
    assert(clock>=35,"过期测试需从第 35 秒或更晚开始");
    s.time=clock-35;
    s.tick=s.time*30;
    drop("assault",s.time);
    sim.step(s,35);
    assert.equal(s.supply,null);
    assert(s.teams.every(t=>!t.stats.supplies && !t.combatSupply));
  }
  const scout=place(side,"scout",local(crate));
  s.supplyPlan.nextAt=clock+args.seconds+100;
  if (defenderBox) drop(kind,clock);
  sim.updateVision(s);
  sim.step(s,48/30);
  assert.equal(s.teams[side].stats.supplies,defenderBox?1:0);
  assert.equal(s.teams[side].income,defense.income);
  assert.equal(s.teams[enemy].income,wave.income);
  assert.equal(sim.productionRate(s,side),defense.rate);
  assert.equal(sim.productionRate(s,enemy),wave.rate);
  if(defenderBox) assert(s.events.some(e=>e.type==="supply" && e.side===side && e.kind===kind));
  const combatBox=s.teams[side].combatSupply;
  if (kind==="assault" || kind==="guard") {
    assert.equal(combatBox?.kind,kind);
    assert(combatBox.standby && combatBox.line===line);
  }
  s.supplyPlan.nextAt=clock+args.seconds+100;
  assert.equal(sim.command(s,side,{type:"move",ids:[scout.uid],position:mark+45}),"");
  function deploy(owner,ids,x,dir) {
    let offset=0;
    for (const id of ids) {
      const d=sim.catalog[id], key=s.nextUid;
      for (let i=0;i<(d.squad||1);i++) {
        const u=place(owner,id,local(x+dir*offset));
        u.cooldown+=i*.1;
        if (d.squad) u.squadId=key;
        if (owner===enemy) {u.holding=true;delete u.guard;}
        if (!u.y) offset+=(d.width+6)*spacing;
      }
    }
  }
  deploy(side,defense.ids.slice(1),mark+100,-1);
  deploy(enemy,wave.ids,crate+gap,1);
  sim.updateVision(s);
  assert.equal(sim.command(s,enemy,{type:"attack"}),"");
  const start=s.time;
  if (invading) drop(kind.slice(6),start+2.5);
  let first=null, activated=null, takenByAttacker=null;
  while(s.time < start+args.seconds-1e-6 && s.teams[side].line===line && s.winner===null) {
    sim.step(s,Math.min(.5,start+args.seconds-s.time));
    if (invading && takenByAttacker===null && s.teams[enemy].stats.supplies) {
      const buff=s.teams[enemy].combatSupply;
      assert(buff && buff.kind===kind.slice(6) && !buff.standby && !buff.line);
      takenByAttacker=round(buff.until-tactics.COMBAT_SECONDS-start);
      s.supplyPlan.nextAt=clock+args.seconds+100;
    }
    if (first===null && s.lastCombat>=start) first=round(s.lastCombat-start);
    if (activated===null && combatBox && !combatBox.standby) activated=round(s.time-start);
    if (!s.units.some(u=>u.side===enemy && sim.catalog[u.id].speed) && !s.shots.length) break;
  }
  const survivors=towers.filter(u=>u.hp>0);
  const hp=sum(survivors.map(u=>u.hp));
  const remaining=s.units.filter(u=>u.side===enemy && sim.catalog[u.id].speed);
  if (invading) assert.equal(s.teams[side].stats.supplies,0);
  return {kind,attackCost:wave.spent,defenseCost:defense.spent,attackIncome:wave.income,defenseIncome:defense.income,
    wave:wave.ids,defense:defense.ids,gap,spacing:round(spacing),duration:round(s.time-start),first,activated,takenByAttacker,
    lost:s.teams[side].line>line,capacity,hp,standing:survivors.length,
    remaining:remaining.length,damage:s.teams[side].stats.damage};
}

const rows=[];
for (const clock of numbers("clock")) for(const bank of numbers("bank")) {
  assert(Number.isInteger(clock) && clock>=0 && bank>0);
  for (const line of numbers("lines")) for(const level of list("levels")) for(const deck of list("decks")) {
    assert([2,3].includes(line) && levels[level] && decks[deck]);
    for(const seed of numbers("seeds")) for (const side of numbers("sides")) {
      assert([0,1].includes(side) && Number.isInteger(seed));
      const config={line,level,deck,bank,clock,seed,side};
      const results=kinds.map(kind=>exercise(config,kind));
      if (kinds.includes("miss") && kinds.includes("expired")) {
        const missed=results[kinds.indexOf("miss")];
        assert.deepEqual(results[kinds.indexOf("expired")],{...missed,kind:"expired"},"无人拾取过期与无箱结果不一致");
      }
      rows.push({...config,results});
    }
  }
}
function summary(group) {
  const base = kinds.indexOf("miss");
  return kinds.map((kind,i)=>{
    const cases=group.map(r=>r.results[i]), n=cases.length, lost=cases.filter(t=>t.lost).length;
    const active=cases.filter(t=>t.activated!==null);
    const captured=cases.filter(t=>t.takenByAttacker!==null);
    const saved=base<0 ? [] : group.filter(r=>r.results[base].lost && !r.results[i].lost).map(r=>r.results[i]);
    return {kind,lost,n,lossPercent:round(100*lost/n),
      hpPercent:round(100*sum(cases.map(t=>t.hp/t.capacity))/n),
      stillAttacking:cases.filter(t=>!t.lost && t.remaining).length,
      activated:active.length,meanActivation:active.length ? round(sum(active.map(t=>t.activated))/active.length) : null,
      captured:captured.length,meanCapture:captured.length ? round(sum(captured.map(t=>t.takenByAttacker))/captured.length) : null,
      saved:base<0 ? null : saved.length,
      savedHpPercent:saved.length ? round(100*sum(saved.map(t=>t.hp/t.capacity))/saved.length) : null,
      savedWithRemaining:saved.filter(t=>t.remaining).length,
      extraLosses:base<0 ? null : group.filter(r=>!r.results[base].lost && r.results[i].lost).length};
  });
}
const rules={regular:tactics.FIELD_BONUS,towers:tactics.LINE_BONUS,seconds:tactics.COMBAT_SECONDS,reserve:tactics.RESERVE_SECONDS};
if(args.json) console.log(JSON.stringify({args,kinds,rules,summary:summary(rows),rows},null,2));
else {
  console.log("每组同兵力、阵距和时限。失守指预设塔全部被毁。剩余耐久按原防线总血量计。");
  console.log("时点/集结/防线\t补给\t失守/总数\t失守率\t剩余耐久\t未破且仍有攻方部队\t守方触发/攻方夺取\t救回/新增失守\t救回时平均余耐久");
  function print(label,group) {
    for (const t of summary(group)) {
      console.log([label,t.kind,t.lost+"/"+t.n,t.lossPercent+"%",t.hpPercent+"%",t.stillAttacking,
        t.activated+"/"+t.captured,t.saved===null ? "-" : t.saved+"/"+t.extraLosses,
        t.savedHpPercent===null ? "-" : t.savedHpPercent+"%"].join("\t"));
    }
  }
  for (const clock of numbers("clock")) for (const bank of numbers("bank")) for(const line of numbers("lines")) {
    const group=rows.filter(r=>r.line===line && r.bank===bank && r.clock===clock);
    print([clock,bank,line].join("/"),group);
  }
  print("全样本",rows);
}
