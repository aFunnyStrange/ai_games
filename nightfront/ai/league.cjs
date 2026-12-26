"use strict";
// Evaluate both lineages as challengers to the incumbent. The original checkpoints stay frozen.
const fs=require("node:fs"),path=require("node:path");
const {mutate}=require("./train.cjs"),{validate}=require("./check-field.cjs"),field=require("./field.cjs");
const baseline=[701437,1328513,2143711,3112549,4523177,5717639,6739919,7923457];
const holdout=[819871,1762347,2537129,3637261,4153901,5461133];
const test=[965251,2216639];
const parents=["Field-1","Right-1"];
function league(dir,phase){
  const file=id=>path.join(dir,id+".json");
  const read=id=>JSON.parse(fs.readFileSync(file(id),"utf8"));
  const save=(id,data)=>fs.writeFileSync(file(id),JSON.stringify(data)+"\n",{flag:"wx"});
  function pair(stage,a,b,seed){
    const games=read([stage,a,b,seed].join("_"));
    if(games.length!==2 || games.some((g,i)=>g.seed!==seed || g.teams[i].name!==a || g.teams[1-i].name!==b))
      throw Error("Pair mismatch");
    return games;
  }
  const points=(g,name)=>g.teams[g.winner]?.name===name?1:g.teams[g.winner]?-1:0;
  function summary(games,name){
    const count=games.length, avg=f=>+(games.reduce((n,g)=>n+f(g,g.teams.findIndex(t=>t.name===name)),0)/count).toFixed(1);
    const wins=games.filter(g=>points(g,name)>0).length,losses=games.filter(g=>points(g,name)<0).length;
    const sides=[0,1].map(i=>games.filter(g=>g.teams[i].name===name&&g.winner===i).length);
    return {name,wins,losses,open:count-wins-losses,sides,seconds:avg(g=>g.seconds),
      army180:avg((g,i)=>g.history.find(h=>h[0]===180)[1+i][1]),army240:avg((g,i)=>g.history.find(h=>h[0]===240)[1+i][1]),
      peak:avg((g,i)=>g.teams[i].peak),damage:avg((g,i)=>g.teams[i].damage),
      score:avg((g,i)=>points(g,name)*(3600-g.seconds))};
  }
  const models=parents.map(id=>validate(read(id)));
  const original=baseline.flatMap(seed=>pair("baseline",...parents,seed));
  const standings=parents.map(n=>summary(original,n)).sort((a,b)=>b.wins-a.wins||b.score-a.score);
  const best=standings[0].name;
  function breed(a,b,label,seed,ratio,adjust,boost){
    const child=mutate(a,seed,true);
    child.name=label;child.source=[a.name,b.name];
    const p=child.policy={...a.policy,...adjust,card:{}};
    let x=seed;
    const random=()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
    for(const id of field.ids){
      p.card[id]=+((1-ratio)*a.policy.card[id]+ratio*b.policy.card[id]+(random()-.5)*.38+(boost[id]||0)).toFixed(4);
    }
    save(label,validate(child));
  }
  if(phase==="start"){
    save("protocol",{baseline,test,holdout,parents,best,standings});
    console.table(standings);
    // Mix the two original unit preferences and mutate the network, timing and economy.
    breed(models[0],models[1],"Cross-F",935511,.86,{pace:3.1,capacity:73,wave:6,timing:204,fortify:16},
      {maus:.25,howitzer:.8,volley:.75,bastion:.2,breaker:.3,prismTank:-.4});
    breed(models[1],models[0],"Cross-R",935512,.12,{pace:3.85,capacity:67,wave:3,timing:210,fortify:19},
      {howitzer:.5,volley:.65,breaker:.45,carrier:.28,apocalypse:-.5,prismTank:-.6});
    return;
  }
  function rank(names,opponent,index){
    return names.map(n=>summary(pair("train",n,opponent,test[index]),n))
      .sort((a,b)=>b.wins-a.wins||a.losses-b.losses||b.score-a.score);
  }
  if(phase==="adapt"){
    const results=rank(["Cross-F","Cross-R"],best,0);
    const a=read(results[0].name),b=read(results[1].name);
    save("training1",results);
    console.table(results);
    // Response to the leading challenger: blend it back into the incumbent.
    const champ=read(best);
    breed(champ,a,"Reply",961843,.65,{pace:3.55,capacity:74,wave:4,timing:231,fortify:15},
      {howitzer:.25,volley:.35,breaker:.15,maus:.35,carrier:-.1});
    breed(a,b,"Cross-2",961844,.25,{pace:3.35,capacity:80,wave:6,timing:195,fortify:20},
      {volley:.35,bastion:.15,howitzer:.3,breaker:.2});
    return;
  }
  if(phase==="freeze"){
    const lead=read("training1")[0].name;
    const results=rank(["Reply","Cross-2",lead],best,1);
    console.table(results);
    const id=results[0].name;
    save("selection",results);
    save("League-1",{...read(id),name:"League-1",source:id});
    return;
  }
  if(phase!=="report")throw Error("Unknown stage");
  const runs=parents.map(name=>holdout.flatMap(seed=>pair("validation","League-1",name,seed)));
  const comparison=runs.map((games,i)=>[summary(games,"League-1"),summary(games,parents[i])]);
  console.table(comparison.flat());
  save("report",{standings,comparison});
  const rows=["phase,seed,left,right,winner,seconds,leftPeak,rightPeak,leftDamage,rightDamage"];
  for(const stage of ["baseline","train","validation"]){
    for(const f of fs.readdirSync(dir).filter(f=>f.startsWith(stage+"_")&&f.endsWith(".json"))){
      for(const g of read(f.slice(0,-5))){
        const [l,r]=g.teams;
        rows.push([stage,g.seed,l.name,r.name,g.teams[g.winner]?.name||"open",g.seconds,l.peak,r.peak,l.damage,r.damage].join(","));
      }
    }
  }
  fs.writeFileSync(path.join(dir,"games.csv"),rows.join("\r\n")+"\r\n");
}
if(require.main===module)league(...process.argv.slice(2));
