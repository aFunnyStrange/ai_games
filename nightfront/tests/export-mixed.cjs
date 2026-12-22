"use strict";

// node tests/export-mixed.cjs build/release133/mixed-before.json build/release133/mixed-after.json
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {parseArgs} = require("node:util");
const root = path.resolve(__dirname,"..");
const assets = path.join(root,"app/src/main/assets");
const {values:{preview},positionals:files} = parseArgs({allowPositionals:true,options:{preview:{type:"boolean"}}});
assert.equal(files.length,2,"请依次传入调整前和调整后的混编 JSON");
const versions = files.map(file=>{
  const buf = fs.readFileSync(fs.existsSync(file)?file:path.resolve(root,file));
  const raw = JSON.parse(buf.toString(buf.readUInt16LE(0)===0xfeff?"utf16le":"utf8").replace(/^\uFEFF/,""));
  const {settings,plans,pairs,marginals} = raw;
  assert.equal(settings.pairs,pairs.length);
  assert.equal(settings.runs,pairs.reduce((n,p)=>n+p.runs,0));
  for (const p of pairs) {
    assert.equal(p.byScenario.length,settings.scenarios.length);
    for (const r of [p,...p.byScenario]) {
      assert.equal(r.runs,r.winsA+r.winsB+r.draws+r.unresolved);
      assert.ok([r.remainingA,r.remainingB,r.damageA,r.damageB,r.repairA,r.repairB].every(Number.isFinite));
    }
  }
  assert.ok(marginals.length && plans.every(p=>p.spent<=settings.budget && p.fielded<=p.spent));
  return raw;
});
const [before,after] = versions;
for (const key of ["regular","opponents","cores","seed","budget","startingGold","queue","income","fps",
  "windowSeconds","seconds","saving","scenarios","mirrored","runs"]) {
  assert.deepEqual(before.settings[key],after.settings[key],"两次试验的 "+key+" 不一致");
}
for (const key of ["plans","marginals"]) {
  assert.deepEqual(before[key].map(p=>p.id).sort(),after[key].map(p=>p.id).sort(),"两次试验名单不同");
}
assert.deepEqual(before.pairs.map(p=>p.a+"/"+p.b).sort(),after.pairs.map(p=>p.a+"/"+p.b).sort());
// Small verification runs may filter the substitutes but still use the full regular line-up.
require(path.join(assets,"tactics.js"));
require(path.join(assets,"sim.js"));
const required = new Set(versions.flatMap(v=>v.plans.flatMap(p=>p.requested)));
for (const data of versions) {
  for (const id of required) if (!data.cards.some(c=>c.id===id)) {
    const {name,cost,time,cooldown,squad} = Sim.catalog[id];
    data.cards.push({id,name,cost,time,cooldown,squad:squad||1});
  }
}
const art = fs.readFileSync(path.join(assets,"art.js"),"utf8");
const output = path.join(root,preview?"build/release133":"dist","Nightfront-1.3.3-Mixed.html");

function display(data) {
  const $ = id=>document.getElementById(id);
  const cfg = data[1].settings;
  const esc = s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const fmt = x=>Number.isFinite(x)?Number(x.toFixed(1)).toLocaleString("zh-CN"):"—";
  const sign = n=>(n>=.05?"+":"")+fmt(Math.abs(n)<.05?0:n);
  const ink = n=>n>=.05?"a":n<=-.05?"b":"";
  const change = n=>'<span class="'+ink(n)+'">'+sign(n)+'</span>';
  const label = (d,f)=>d+" · "+(f==="dense"?"紧凑":"展开");
  const opt = (key,text,selected)=>'<option value="'+esc(key)+'" '+(key===selected?"selected":"")+'>'+esc(text)+'</option>';
  const score = p=>[p.wins,p.losses,p.draws,p.unresolved].join(" / ");
  const icon = (id,right=false)=>'<canvas aria-hidden="true" data-unit="'+esc(id)+'" data-side="'+Number(right)+'" width="160" height="94"></canvas>';
  function paint() {
    for (const c of document.querySelectorAll("canvas[data-unit]")) {
      const ctx = c.getContext("2d"), id = c.dataset.unit, side = +c.dataset.side;
      if (!Art.ratios[id]) continue;
      const width = Math.min(c.width*.94,c.height*.92/Art.ratios[id]);
      ctx.translate(c.width/2,(c.height+width*Art.ratios[id])/2);
      Art.draw(ctx,id,side,width,0,false,0,true,side?"#ff9788":"#6aedd3");
      c.removeAttribute("data-unit");
    }
  }
  for (const v of data) {
    v.team = Object.fromEntries(v.plans.map(p=>[p.id,p]));
    v.card = Object.fromEntries(v.cards.map(p=>[p.id,p]));
    v.match = Object.fromEntries(v.pairs.map(p=>[p.a+"/"+p.b,p]));
  }
  const state = {a:"wings",b:"intercept",scenario:-1,core:"",enemy:"",sort:"deltaMargin",
    unit:data[1].marginals.find(r=>r.id==="fighter")?.id||data[1].marginals[0].id};
  const teamName = id=>data[1].team[id].name;
  const coreName = id=>teamName(id).split(" · ")[0];
  function result(v,a,b,index=-1) {
    const pair = v.match[a+"/"+b]||v.match[b+"/"+a];
    const row = index===-1?pair:pair.byScenario[index];
    const [us,them] = pair.a===a?["A","B"]:["B","A"];
    return {runs:row.runs,wins:row["wins"+us],losses:row["wins"+them],draws:row.draws,
      unresolved:row.unresolved,duration:row.duration,damage:row["damage"+us],received:row["damage"+them],
      remaining:row["remaining"+us],enemyRemaining:row["remaining"+them],repair:row["repair"+us],
      enemyRepair:row["repair"+them],survivors:row["survivors"+us],enemySurvivors:row["survivors"+them],
      margin:row["remaining"+us]-row["remaining"+them]};
  }
  const duel = (a,b,i)=>data.map(v=>result(v,a,b,i));
  const sideStats = (p,q)=>'<b>'+fmt(q)+'</b><small>调整前 '+fmt(p)+'</small>';
  function tally(p) {
    return '<div class="bar" aria-hidden="true">'+[["wins","a"],["draws","gold"],["unresolved","dim"],["losses","b"]]
      .map(([k,c])=>'<i class="'+c+'" style="width:'+100*p[k]/p.runs+'%"></i>').join("")+'</div>';
  }
  function boxes(plan,right) {
    const counts = new Map();
    for (const id of plan.deployed) counts.set(id,(counts.get(id)||0)+1);
    return [...counts].map(([id,n])=>{
      const c = data[1].card[id];
      return '<span class="unit" title="'+esc(c.name)+" · "+c.cost+" 金"+(c.squad>1?" · 每班 "+c.squad+" 人":"")+'">'+
        icon(id,right)+esc(c.name)+(n>1?" ×"+n:"")+"</span>";
    }).join("");
  }
  function production(plan,side) {
    const t = cfg.windowSeconds, at = v=>Math.min(100,v/t*100);
    const items = plan.orders.map(order=>{
      const c = data[1].card[order.id], paid = order.paidAt, cd = paid+c.cooldown;
      const finish = order.readyAt, end = finish??t;
      const cycle = '<div class="track"><i style="left:'+at(paid)+'%;width:'+(at(end)-at(paid))+'%"></i>'+
        '<em style="left:'+at(paid)+'%;width:'+(at(cd)-at(paid))+'%"></em></div>';
      return '<tr><td>'+esc(c.name)+'<small>'+c.cost+' 金</small></td><td>'+fmt(paid)+' → '+
        (finish==null?'<strong class="gold">未出厂</strong>':fmt(finish))+cycle+'</td><td>'+fmt(c.time)+'</td><td>'+fmt(c.cooldown)+'</td></tr>';
    }).join("");
    const old = data[0].team[plan.id];
    const missed = plan.requested.length-plan.paid.length;
    return '<div class="lineup '+side+'"><h3>'+esc(plan.name)+'</h3><p>实付 '+plan.spent+" 金 · 出厂 "+plan.fielded+
      " 金 · 占用队列峰值 "+plan.peakQueue+"/"+cfg.queue+'</p><p>等金币 '+fmt(plan.goldWait)+' 秒 · 等队列 '+fmt(plan.queueWait)+
      ' 秒 · 等冷却 '+fmt(plan.cooldownWait)+' 秒</p><p>调整前实付 '+old.spent+' 金，出厂 '+old.fielded+' 金。'+
      (missed?"另有 "+missed+" 单未付款。":"")+(plan.queuedCost?'<strong class="gold">'+plan.queuedCost+' 金仍在队列。</strong>':'')+
      '</p><table><thead><tr><th>兵种</th><th>支付 → 出厂</th><th>工时</th><th>冷却</th></tr></thead><tbody>'+items+'</tbody></table></div>';
  }
  function teams() {
    const {a,b,scenario} = state, reg = cfg.regular.includes(a);
    const allowed = (reg?cfg.regular:cfg.opponents).filter(id=>id!==a);
    if (!allowed.includes(b)) state.b = allowed[0];
    $("left").innerHTML = '<optgroup label="常规编队">'+cfg.regular.map(id=>opt(id,teamName(id),a)).join("")+'</optgroup>'+
      cfg.cores.map(core=>'<optgroup label="'+esc(coreName(core))+' · 替补试验">'+
        data[1].plans.filter(p=>p.core===core && p.kind!=="regular").map(p=>opt(p.id,p.name,a)).join("")+'</optgroup>').join("");
    $("right").innerHTML = allowed.map(id=>opt(id,teamName(id),state.b)).join("");
    $("flip").disabled = !reg;
    const left = data[1].team[a], right = data[1].team[state.b];
    for (const [key,plan] of [["a",left],["b",right]]) {
      $(key+"Units").innerHTML = boxes(plan,key==="b");
      $(key+"Gold").textContent = "实付 "+plan.spent+" · 出厂 "+plan.fielded;
    }
    $("production").innerHTML = production(left,"a")+production(right,"b");
    const [old,p] = duel(a,state.b,scenario);
    $("scope").innerHTML = opt(-1,"全部阵距与阵型",scenario)+
      cfg.scenarios.map((s,i)=>opt(i,label(s.distance,s.formation),scenario)).join("");
    $("headline").textContent = p.runs+" 场交战 · 每场平均 "+fmt(p.duration)+" 秒";
    $("results").innerHTML = [["wins","甲方胜","a"],["losses","乙方胜","b"],["draws","同归","gold"],["unresolved","未决","dim"]]
      .map(([k,n,c])=>'<div class="'+c+'">'+n+'<b>'+p[k]+'</b><small>调整前 '+old[k]+'</small></div>').join("")+tally(p);
    $("stats").innerHTML = [["实际伤害","damage","received"],["恢复耐久","repair","enemyRepair"],
      ["存活个体","survivors","enemySurvivors"],["剩余价值（金）","remaining","enemyRemaining"]].map(([name,x,y])=>
        "<tr><td>"+sideStats(old[x],p[x])+"</td><th>"+name+"</th><td>"+sideStats(old[y],p[y])+"</td></tr>").join("");
    $("scenarios").innerHTML = cfg.scenarios.map((sc,i)=>{
      const [l,r] = duel(a,state.b,i);
      return '<tr class="'+(i===scenario?"active":"")+'"><td><button data-scope="'+i+'">'+label(sc.distance,sc.formation)+
        '</button></td><td>'+score(l)+'</td><td>'+score(r)+'</td><td>'+change(r.margin)+'</td></tr>';
    }).join("");
    $("rivalNote").textContent = reg?"挑选另一支编队查看对抗详情。":"替补编队只与固定的 "+allowed.length+" 支对手交战。";
    $("rivals").innerHTML = allowed.map(id=>({id,p:duel(a,id,scenario)[1]})).sort((x,y)=>y.p.margin-x.p.margin)
      .map(({id,p})=>'<button data-other="'+id+'" aria-pressed="'+(id===state.b)+'"><span>'+esc(teamName(id))+'</span><b>'+change(p.margin)+
        '</b><small>'+score(p)+'</small>'+tally(p)+'</button>').join("");
    paint();
  }

  // Marginals are provided pooled, by core and by rival. Intersecting the
  // two filters uses the measured 2 x 2 x 2 cases for precisely that pairing.
  function sample(v,id,core,enemy) {
    const m = v.marginals.find(r=>r.id===id);
    if (!core && !enemy) return m;
    if (!enemy) return m.byCore.find(r=>r.core===core);
    if (!core) return m.byOpponent.find(r=>r.opponent===enemy);
    const card = core+"-"+id, bare = core+"-empty";
    const p = result(v,card,enemy), standard = result(v,core,enemy), empty = result(v,bare,enemy);
    const slotSpent = v.team[card].spent-v.team[bare].spent, slotFielded = v.team[card].fielded-v.team[bare].fielded;
    const addedMargin = p.margin-empty.margin;
    return {...p,slotSpent,slotFielded,deltaWins:p.wins-standard.wins,deltaMargin:p.margin-standard.margin,
      addedMargin,addedDamage:p.damage-empty.damage,addedRepair:p.repair-empty.repair,
      marginPer100Spent:100*addedMargin/slotSpent,marginPer100Fielded:100*addedMargin/slotFielded};
  }
  const metrics = {deltaMargin:"净剩余变化",deltaWins:"增加胜场",addedMargin:"净剩余增量",marginPer100Spent:"每百金净增",
    marginPer100Fielded:"每百金出厂净增",addedDamage:"实际伤害增量",addedRepair:"恢复耐久增量"};
  function ranking() {
    const {unit,core,enemy,sort} = state;
    const rows = data[1].marginals.map(({id,name})=>{
      const [old,p] = data.map(v=>sample(v,id,core,enemy));
      return {id,name,p,old};
    }).sort((a,b)=>b.p[sort]-a.p[sort]);
    const focus = rows.find(row=>row.id===unit);
    const {p,old,name} = focus, c = data[1].card[unit];
    $("core").innerHTML = opt("","两种底队",core)+cfg.cores.map(id=>opt(id,coreName(id),core)).join("");
    $("enemy").innerHTML = opt("","全部对手",enemy)+cfg.opponents.map(id=>opt(id,teamName(id),enemy)).join("");
    $("sort").innerHTML = Object.entries(metrics).map(([key,val])=>opt(key,val,sort)).join("");
    $("rankHeading").textContent = rows.length+" 种替补 · 每种 "+p.runs+" 场";
    $("rankNote").textContent = metrics[sort]+(sort.startsWith("delta")?"与标准混编替补对比。":"与保留空位的同队对比。")+
      (sort==="deltaWins"?"数值为增加的胜场。":"数值为场均差额。");
    const max = Math.max(1,...rows.map(r=>Math.abs(r.p[sort])));
    $("ranking").innerHTML = rows.map(({id,name,p,old},i)=>{
      const n = p[sort], length = 50*Math.abs(n)/max;
      return '<tr class="'+(unit===id?"active":"")+'"><td><button data-card="'+id+'" aria-pressed="'+(unit===id)+'"><small>'+
        (i+1)+'</small>'+icon(id)+esc(name)+'</button></td><td>'+sign(old[sort])+'</td><td>'+change(n)+
        '<div class="scale"><i class="'+ink(n)+'" style="width:'+length+'%;left:'+(n<0?50-length:50)+'%"></i></div></td><td>'+
        change(n-old[sort])+'</td></tr>';
    }).join("");
    $("focus").innerHTML = icon(unit)+'<div><h2>'+esc(name)+'</h2><small>'+c.cost+' 金 · 生产 '+fmt(c.time)+' 秒 · 冷却 '+fmt(c.cooldown)+' 秒'+
      (c.squad>1?' · 每班 '+c.squad+' 人':'')+'</small></div>';
    $("splitHeading").textContent = "各对手下的"+metrics[sort];
    $("pick").innerHTML = rows.map((r,i)=>opt(r.id,(i+1)+" · "+r.name,unit)).join("");
    $("bench").innerHTML = (core?[core]:cfg.cores).map(id=>{
      const base = data[1].team[id], card = data[1].team[id+"-"+unit];
      return '<p><b>'+esc(coreName(id))+'</b> · '+esc(base.base.map(k=>data[1].card[k].name).join("、"))+
        '。替补购买 '+(card.paid.length-base.base.length)+' 份，实际出厂 '+card.flexReady.length+' 份。</p>';
    }).join("");
    $("wins").innerHTML = '<p>调整后 <b>'+score(p)+'</b>　调整前 '+score(old)+'</p>'+tally(p);
    $("impact").innerHTML = Object.entries({slotSpent:"替补实付",slotFielded:"替补出厂",...metrics}).map(([k,title])=>{
      const text = k.startsWith("slot")?fmt:sign;
      return '<tr class="'+(k===sort?"active":"")+'"><th>'+title+'</th><td>'+text(old[k])+'</td><td>'+text(p[k])+
        '</td><td>'+change(p[k]-old[k])+'</td></tr>';
    }).join("");
    $("splits").innerHTML = cfg.opponents.map(id=>{
      const [l,r] = data.map(v=>sample(v,unit,core,id));
      return '<tr class="'+(id===enemy?"active":"")+'"><td><button data-enemy="'+id+'">'+esc(teamName(id))+'</button></td><td>'+
        sign(l[sort])+'</td><td>'+change(r[sort])+'</td></tr>';
    }).join("");
    $("links").innerHTML = (core?[core]:cfg.cores).map(id=>'<button data-open="'+id+'">'+esc(coreName(id))+'对抗详情 →</button>').join("");
    $("note").textContent = "标准替补为"+data[1].team[cfg.cores[0]].flex.map(id=>data[1].card[id].name).join("、")+
      "。替补购买整班或整车，单价差异会留下余额。每百金净增按替补实付折算，每百金出厂净增只按赶上战斗的替补折算。";
    paint();
  }
  function activate(which) {
    const match = which==="match";
    $("match").hidden = !match;
    $("swap").hidden = match;
    for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed",b.dataset.tab===which);
    if (match) teams(); else ranking();
  }
  document.addEventListener("change",e=>{
    const {id,value} = e.target;
    if (id==="pick") {
      state.unit = value;
      ranking();
    } else if (["core","enemy","sort"].includes(id)) {
      state[id] = value;
      ranking();
    } else {
      if (id==="left") state.a=value;
      if (id==="right") state.b=value;
      if (id==="scope") state.scenario=Number(value);
      teams();
    }
  });
  document.addEventListener("click",e=>{
    const b = e.target.closest("button");
    if (!b) return;
    const x = b.dataset;
    if (x.tab) return activate(x.tab);
    if (x.jump) return $(x.jump).scrollIntoView();
    if (x.card || x.enemy) {
      if (x.card) state.unit = x.card;
      if (x.enemy) state.enemy = x.enemy;
      ranking();
      $("detail").scrollTop=0;
      if (innerWidth<900) $("detail").scrollIntoView();
      return;
    }
    if (x.open) {
      state.a=x.open+"-"+state.unit;
      state.b=state.enemy||cfg.opponents[0];
      state.scenario=-1;
      activate("match");
      window.scrollTo(0,0);
      return;
    }
    if (b.id==="flip") [state.a,state.b]=[state.b,state.a];
    if (x.other) state.b=x.other;
    if (x.scope!=null) state.scenario=+x.scope;
    teams();
    if ((x.other && innerWidth<900)||x.scope!=null) $("match").scrollIntoView();
  });
  $("meta").textContent = "每版 "+fmt(cfg.runs)+" 场　/　预算 "+fmt(cfg.budget)+" 金　/　生产 "+cfg.windowSeconds+" 秒";
  $("productionHint").textContent = "先储金 "+cfg.saving+" 秒，再以 "+fmt(cfg.startingGold)+" 金开工。每秒收入 "+cfg.income+
    " 金，时间单位为秒。彩色长条表示支付至出厂，金线表示冷却。等待队列或冷却时，已开工的订单仍会继续生产。";
  $("rules").textContent = cfg.notes.slice(0,3).join("")+"每场交战上限 "+cfg.seconds+" 秒。模拟只比较这批固定队伍，实际对局还受防线、情报、技能和增援时机影响。";
  activate("match");
}

const json = JSON.stringify(versions).replace(/</g,"\\u003c");
const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>夜幕战线 · 混编试验场</title>
<style>
:root{color-scheme:dark;--bg:#060f1e;--panel:#0f2034;--line:#29435c;--dim:#a9bfd8;--a:#6aedd3;--b:#ff9788;--gold:#ffce78;--pad:20px;--gap:16px}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 20% 0,#122d48,transparent 53%),var(--bg);color:#eaf3ff;font:500 14px/1.55 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1220px,95vw);margin:auto;padding:25px 0}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(23px,3vw,32px);letter-spacing:.035em}
h2{font-size:18px}h3{font-size:16px}
small,p,footer{color:var(--dim);font-size:13px}
p{margin:8px 0}b{font-weight:680}
button,select{background:#0a192c;color:inherit;font:inherit;border:1px solid #36536f;border-radius:7px;padding:8px 11px;max-width:100%;cursor:pointer}
select{min-width:0}
button{transition:background-color .15s,color .15s}
button:not([disabled]):hover,button[aria-pressed=true],tr.active{background:#1b354c;color:#ffe8ba;border-color:#d6aa63}
button[disabled]{opacity:.35;cursor:default}
button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.a{color:var(--a)}.b{color:var(--b)}.gold{color:var(--gold)}.dim{color:var(--dim)}
header,.row,.tabs,#focus,#links{display:flex;align-items:center;gap:12px}
header,.row{justify-content:space-between;flex-wrap:wrap}
header{margin-bottom:var(--gap)}
header>div:last-child{text-align:right}
header>div>small:first-child{letter-spacing:.18em;color:var(--gold);font-size:12px;font-weight:650}
.tabs{gap:5px;margin-bottom:5px}
.tabs button{flex:1;font-weight:650;padding:7px 17px}
.cols{display:grid;grid-template-columns:minmax(0,1.96fr) minmax(315px,1fr);gap:var(--gap);align-items:start}
[hidden]{display:none!important}
article,aside,details{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:var(--pad);min-width:0;overflow:hidden}
article+article,article+details,details+article,section+details,.row+article{margin-top:var(--gap)}
article+aside{min-width:0}
article .row h2{font-size:16px}
#duo{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:10px}
#duo label{display:grid;gap:5px;min-width:0;font-weight:650}
#duo label:last-child{text-align:right}
#duo select{font-size:17px;color:inherit;font-weight:650;width:100%;border-color:currentColor}
#duo option,#duo optgroup{color:#eaf3ff}
#flip{margin-top:25px;height:45px;width:46px;font-size:22px;line-height:1;color:var(--gold)}
#armies,#production{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
#armies{padding:12px 0 14px;border-bottom:1px solid var(--line);margin-bottom:14px}
.units{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;align-content:start}
.unit{display:grid;justify-items:center;align-content:center;background:#09192c;border-radius:6px;min-height:68px;font-size:12px;padding:4px 0;text-align:center}
.unit canvas{width:min(95%,62px)}
#results{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0 9px;text-align:center}
#results>div:not(.bar){background:#09192c;border-radius:7px;padding:8px 3px}
#results b{display:block;font-size:26px;line-height:1.15}
.bar{grid-column:1/-1;display:flex;height:6px;border-radius:8px;overflow:hidden;background:var(--line)}
.bar i,.scale i{display:block;background:currentColor;height:100%}
table{border-collapse:collapse;width:100%;text-align:right}
thead{font-size:13px}
th,td{padding:8px 5px;border-bottom:1px solid var(--line)}
tr:last-child td,tbody tr:last-child th{border-bottom:0}
tr>:first-child{text-align:left}
th{color:var(--dim);font-weight:550}
#stats th{text-align:center}#stats td{width:34%;padding:5px}
#stats td:first-child b{color:var(--a)}#stats td:last-child b{color:var(--b)}
#stats small{display:block;font-size:12px}
#stats b{font-size:16px}
#rivals{display:grid;gap:6px}
#rivals button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px;text-align:left;padding:9px 11px}
#rivals .bar{height:4px;margin-top:4px}
#rivals b{grid-row:1/3;grid-column:2;align-self:center}
aside>p{margin:5px 0 14px}
summary{font-size:17px;font-weight:650;cursor:pointer;color:var(--gold)}
#production{margin-top:15px}
.lineup table{font-size:13px;color:#eaf3ff}
.lineup td:nth-child(2){text-align:center;width:42%}
.lineup th:nth-child(2){text-align:center}
.lineup td small{display:block;font-size:11px}
.track,.scale{position:relative;height:7px;background:#051326;margin-top:3px;overflow:hidden}
.track i,.track em,.scale i{position:absolute;top:0;height:4px}
.lineup.a .track i{background:var(--a)}.lineup.b .track i{background:var(--b)}
.track em{background:var(--gold);height:2px;top:auto;bottom:0}
#swap>.row{justify-content:flex-start;margin-bottom:var(--gap)}
#swap label{display:flex;gap:9px;align-items:center;min-width:0}
#swap label small{white-space:nowrap}
#swap .mobile{display:none}
#swap .cols{grid-template-columns:1.03fr 1fr}
#focus canvas{width:94px}
#focus h2{font-size:22px;color:var(--a)}
#impact,#splits{margin:10px 0}
#ranking td,#impact td{padding-block:6px}
td button{background:transparent;border-color:transparent;text-align:left;color:#d6e7ff;padding:5px 3px}
#ranking button{display:flex;align-items:center;gap:8px;width:100%}
#ranking button small{width:17px}
#ranking canvas{width:48px}
#ranking td:nth-child(3){width:23%;font-weight:650}
#detail{position:sticky;top:10px;max-height:calc(100vh - 20px);overflow-y:auto;scrollbar-color:#416482 #0c192a}
#detail h3{margin-top:18px}
#links{flex-wrap:wrap;gap:6px}
#links button{color:var(--gold);font-size:13px}
.scale{height:4px;min-width:65px}
.scale:after{position:absolute;content:"";background:#9fb8ce;inset:0 49.5% 0 49.5%}
footer{margin:16px 3px;padding:14px 0;border-top:1px solid var(--line)}
@media(max-width:1100px){
  :root{--pad:14px;--gap:12px}
  #duo select{font-size:15px}
  .units{grid-template-columns:repeat(3,minmax(0,1fr))}
  #production{grid-template-columns:1fr}
  #ranking button{gap:4px}#ranking canvas{width:34px}
}
@media(max-width:899px){
  .cols,#swap .cols{grid-template-columns:minmax(0,1fr)}
  #swap .mobile{display:flex}
  #swap button.mobile{padding:7px 14px;color:var(--gold)}
  #detail{position:static;max-height:none;overflow:visible;grid-row:1}
  #rivals{grid-template-columns:1fr 1fr}
  #production{grid-template-columns:repeat(2,minmax(0,1fr))}
  .units{grid-template-columns:repeat(4,minmax(0,1fr))}
}
@media(max-width:650px){
  main{padding:13px 0}
  :root{--pad:12px;--gap:10px}
  body{font-size:13px}small,p,footer,thead{font-size:12px}
  header>div:last-child{width:100%;text-align:left}
  header{gap:6px}
  #duo{gap:5px}
  #duo small{font-size:11px}
  #duo select{font-size:13px;padding:8px 2px}
  #flip{width:30px;height:36px;margin-top:25px;padding:1px}
  #armies{gap:7px}
  .units{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
  .unit{font-size:11px;min-height:50px}
  .unit canvas{width:44px}
  #results{gap:4px}#results b{font-size:22px}
  #results small{font-size:11px}
  #stats th{font-size:12px}
  .row{gap:6px}
  #rivals,#production{grid-template-columns:1fr}
  #scope{width:100%}
  #ranking td,#impact td,td,th{padding:5px 2px}
  #ranking button{gap:3px;padding:3px 0}#ranking button small{width:16px}
  #ranking td:nth-child(3){width:19%}
  #scenarios,#ranking{font-size:12px}
  #swap label{width:100%}#swap label select{flex:1}
  #ranking canvas{width:30px}
  #ranking .scale{min-width:45px}
}
@media(max-width:380px){
  #ranking canvas{display:none}
  #stats small{font-size:11px}
}
</style>
</head>
<body><main>
<header>
  <div><small>NIGHTFRONT　/　1.3.3</small><h1>夜幕战线 · 混编试验场</h1></div>
  <div><nav class="tabs" aria-label="试验项目"><button data-tab="match">编队对抗</button><button data-tab="swap">替补贡献</button></nav>
  <small id="meta"></small></div>
</header>
<section id="match" class="cols">
  <div>
    <article>
      <div id="duo">
        <label class="a">甲方编队<select id="left" aria-label="甲方编队"></select><small id="aGold"></small></label>
        <button id="flip" aria-label="交换两支常规编队" title="交换常规编队">⇄</button>
        <label class="b">乙方编队<select id="right" aria-label="乙方编队"></select><small id="bGold"></small></label>
      </div>
      <div id="armies"><div id="aUnits" class="units"></div><div id="bUnits" class="units"></div></div>
      <div class="row"><h2 id="headline"></h2><select id="scope" aria-label="阵距与阵型"></select></div>
      <div id="results" aria-live="polite"></div>
      <table aria-label="双方场均表现"><tbody id="stats"></tbody></table>
    </article>
    <article>
      <h2>阵距与阵型</h2>
      <p>胜 / 负 / 同归 / 未决均以甲方为准。每行交换两方出生方向各打一场。</p>
      <table><thead><tr><th>选择阵型</th><th>调整前</th><th>调整后</th><th>净剩余</th></tr></thead><tbody id="scenarios"></tbody></table>
    </article>
    <details open>
      <summary>生产与冷却</summary>
      <p id="productionHint"></p>
      <div id="production"></div>
    </details>
  </div>
  <aside><h2>甲方对各编队的战绩</h2>
    <p id="rivalNote"></p>
    <p>按调整后甲方减乙方的场均剩余价值排序。战绩按胜 / 负 / 同归 / 未决排列。</p><div id="rivals"></div>
  </aside>
</section>
<section id="swap" hidden>
  <div class="row">
    <label><small>固定队友</small><select id="core" aria-label="固定队友"></select></label>
    <label><small>对阵编队</small><select id="enemy" aria-label="对阵编队"></select></label>
    <label><small>排序依据</small><select id="sort" aria-label="排序依据"></select></label>
    <label class="mobile"><small>查看兵种</small><select id="pick" aria-label="查看兵种"></select></label>
    <button class="mobile" data-jump="rankHeading">查看完整排行 ↓</button>
  </div>
  <div class="cols">
    <article>
      <h2 id="rankHeading"></h2><p id="rankNote"></p>
      <table aria-label="替补贡献排行"><thead><tr><th>选择兵种</th><th>调整前</th><th>调整后</th><th>变化</th></tr></thead><tbody id="ranking"></tbody></table>
    </article>
    <aside id="detail">
      <div id="focus"></div><div id="bench"></div>
      <p>下列战绩按胜 / 负 / 同归 / 未决排列。</p><div id="wins"></div>
      <table><thead><tr><th>替补表现</th><th>调整前</th><th>调整后</th><th>变化</th></tr></thead><tbody id="impact"></tbody></table>
      <p>净剩余是己方减敌方的场均剩余价值。净剩余变化、增加胜场与标准替补对比，其余增量均与空位对比。</p>
      <h3 id="splitHeading"></h3>
      <table><thead><tr><th>选择对手</th><th>调整前</th><th>调整后</th></tr></thead><tbody id="splits"></tbody></table>
      <div id="links"></div><p id="note"></p>
    </aside>
  </div>
</section>
<footer id="rules"></footer>
</main>
<script>${art}</script>
<script>(${display.toString()})(${json});</script>
</body></html>`;
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html,"utf8");
console.log(output+" · 每版 "+after.settings.runs+" 场 · "+after.marginals.length+" 种替补");
