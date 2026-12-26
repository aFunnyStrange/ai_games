"use strict";
const fs=require("node:fs"),path=require("node:path");
const {mutate}=require("./train.cjs");
const {ids}=require("./field.cjs");
const dir=process.argv[2],phase=process.argv[3];
const file=n=>path.join(dir,n+".json"),read=n=>JSON.parse(fs.readFileSync(file(n),"utf8"));
function save(n,v){fs.writeFileSync(file(n),JSON.stringify(v)+"\n",{flag:"wx"});}
function rank(names,seeds){
  return names.map(name=>{
    const runs=seeds.map(seed=>read(name+"-"+seed));
    if(runs.some((r,i)=>r.seed!==seeds[i]||r.name!==name))throw Error("Mismatched run");
    return {name,wins:runs.filter(r=>r.win).length,cost:runs.reduce((n,r)=>n+(r.win?r.seconds:1800-r.seconds),0)};
  }).sort((a,b)=>b.wins-a.wins||a.cost-b.cost);
}
if(phase==="breed"){
  const ranked=rank(["F0","F1","F2","F3"],[31001]);
  const parent=read(ranked[0].name),second=read(ranked[1].name);
  let seed=730091;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const generations=[parent.name];
  for(let i=1;i<=3;i++){
    const child=mutate(parent,730091+i,true);
    child.name="R"+i;
    child.policy={...parent.policy,card:{...parent.policy.card}};
    const p=child.policy;
    for(const id of ids){
      if(random()<.18)p.card[id]=second.policy.card[id];
      p.card[id]=+(p.card[id]+(random()-.5)*.65).toFixed(4);
    }
    for(const [key,scale] of Object.entries({wave:5,capacity:22,fortify:10,timing:64})){
      p[key]=Math.round(p[key]+(random()-.5)*scale);
    }
    p.pace=+(p.pace+random()-.5).toFixed(3);
    save(child.name,child);generations.push(child.name);
  }
  save("round",{ranked,generations,seeds:[77191,1878123,390201]});
}else if(phase==="freeze"){
  const {generations,seeds}=read("round");
  const ranking=rank(generations,seeds),winner=read(ranking[0].name);
  save("selection",ranking);
  save("Field-1",{...winner,name:"Field-1",source:winner.name});
  save("holdout",Array.from({length:20},(_,i)=>Math.imul(i+123,0x9e3779b9)>>>0));
  console.table(ranking);
}
