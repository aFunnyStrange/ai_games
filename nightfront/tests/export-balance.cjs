"use strict";

// Run the test commands in README.md first. Only their measured values are
// included in the standalone viewer. Duplicate round-robin matches are checked.
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const load=name=>JSON.parse(fs.readFileSync(path.join(root,"build/release140",name+".json"),"utf8").replace(/^\uFEFF/,""));
const field=load("charge-balance"), mix=load("roster-mixed"), duels=load("roster-duels");
const defense=load("roster-defense"), intercept=load("AA345");
const before=load("charge-campaign"), after=load("charge-campaign-final");
assert.equal(after.total,after.completed);
const levels=["简单","中等","困难","精英","噩梦"];
const collect=(ladder,complete)=>[...ladder,...complete.rows].map(r=>({
  id:r.plan,level:r.level,duration:Math.round(r.duration),result:r.result,seed:r.seed,
  first:r.breakthroughs[0],orders:r.teams?.[1].orders?.sam??0,
  spared:r.teams?.[0].gold,damage:r.teams?.[0].chargeDamage
}));
const prev=collect(load("difficulty-pre"),before);
const games=collect(load("difficulty"),after);
assert.equal(prev.length,games.length);
for(const g of games) {
  const row=prev.find(r=>g.id===r.id&&g.level===r.level&&g.seed===r.seed);
  assert(row);
  g.before=row.result;
  g.previousTime=row.duration;
  g.previousOrders=row.orders;
}
const sum=(arr,f)=>arr.reduce((n,x)=>n+f(x),0);
let shared=0;
for(const p of field.pairs) {
  const q=mix.pairs.find(t=>t.a===p.a&&t.b===p.b);
  if(!q)continue;
  assert.equal(q.winsA,p.A.wins,p.a+"/"+p.b);
  assert.equal(q.winsB,p.A.losses,p.a+"/"+p.b);
  assert.equal(q.unresolved,p.A.unresolved);
  shared+=q.runs;
}
assert.equal(shared,728);
const extra=collect(load("nightmare-seeds"),{rows:[]});
const check=collect([],load("hard-elite"));
assert.equal(extra.length,14);
assert.equal(check.length,8);
const stats={field:field.settings.runs,forts:field.settings.fortRuns,bench:mix.settings.runs-shared,
  duel:sum(duels.pairs,p=>p.runs),battery:sum(defense.rows,p=>p.runs+(p.spread?.runs||0)),
  air:sum(intercept.groups,p=>p.runs.length),games:games.length+extra.length+check.length};
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const names=Object.fromEntries(Object.values(Sim.catalog).map(d=>[d.id,d.name]));
const compact=(r,keys)=>Object.fromEntries(keys.split(" ").map(k=>[k,r[k]]));
const take=r=>compact(r,"id name wins losses draws unresolved netTrade blast contacts intercepts fielded damage margin remaining");
const data={names,stats,levels,games,extra,check,
  summary:field.summary.map(take),plans:field.plans.map(p=>compact(p,"id deployed")),
  pairs:field.pairs.map(p=>[take(p.A),take(p.B)]),forts:field.forts,
  duel:duels.pairs.map(p=>compact(p,"a b priceA priceB remainingA remainingB damageA damageB winsA winsB draws unresolved")),
  towers:defense.rows.map(p=>compact(p,"tower enemy price enemyPrice remaining received damage canHit")),
  subs:mix.marginals.map(p=>compact(p,"id deltaMargin deltaWins slotFielded addedTypeDamage addedMargin")),
  air:intercept.groups.map(({runs,...r})=>r)};
const html=fs.readFileSync(path.join(__dirname,"balance-view.html"),"utf8")
  .replace("/*DATA*/null",()=>JSON.stringify(data).replace(/</g,"\\u003c"));
fs.mkdirSync(path.join(root,"dist"),{recursive:true});
fs.writeFileSync(path.join(root,"dist","Nightfront-Balance.html"),html);
console.log(stats,"Deduplicated runs",sum(Object.values(stats),x=>x));
