"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {pair,opponents}=require("./pool-match.cjs"),{mutate}=require("./train.cjs"),{ids}=require("./field.cjs");
const {validate}=require("./check-field.cjs");
const [dir,step,...args]=process.argv.slice(2);
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const file=n=>path.join(dir,n+".json"),read=n=>JSON.parse(fs.readFileSync(file(n),"utf8"));
function save(n,obj){
  if(fs.existsSync(file(n)))throw Error("Refusing overwrite: "+n);
  fs.writeFileSync(file(n)+".tmp",JSON.stringify(obj)+"\n");fs.renameSync(file(n)+".tmp",file(n));
}
const seeds={screen:[10575281],check:[18640717],holdout:[20295221,33998171,41073037,57215843]};
const candidates=["Pool-A","Pool-B","Pool-C"];
const name=(stage,a,b,seed)=>[stage,a,b,seed].join("_");
function child(a,b,label,seed,ratio,timing,changes){
  const m=mutate(a,seed,true),p=m.policy={...a.policy,...timing,card:{}};
  m.name=label;m.source=[a.name,b.name];
  let state=seed;
  for(const id of ids){
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    p.card[id]=+((1-ratio)*a.policy.card[id]+ratio*b.policy.card[id]+(changes[id]||0)+(state/4294967296-.5)*.18).toFixed(4);
  }
  save(label,validate(m));
}
function load(stage,a,b,seed){
  const games=read(name(stage,a,b,seed));
  if(games.length!==2||games.some((g,i)=>g.seed!==seed||g.teams[i].name!==a||g.teams[1-i].name!==b))throw Error("bad pair");
  return games;
}
function summary(games,a){
  const wins=games.filter(g=>g.teams[g.winner]?.name===a);
  const left=wins.filter(g=>g.winner===0).length;
  const losses=games.filter(g=>g.teams[g.winner]&&g.teams[g.winner].name!==a).length;
  return {wins:wins.length,losses,open:games.length-wins.length-losses,left,right:wins.length-left,
    mean:Math.round(games.reduce((s,g)=>s+g.seconds,0)/games.length)};
}
function rank(names,stages){
  return names.map(a=>{
    const sets=opponents.map(b=>stages.flatMap(stage=>seeds[stage].flatMap(seed=>load(stage,a,b,seed))));
    const groups=[sets.slice(0,3).flat(),sets.slice(3,5).flat(),sets.slice(5).flat()];
    const groupScores=groups.map(g=>summary(g,a).wins/g.length);
    const all=sets.flat();
    const margin=all.reduce((s,g)=>s+(g.teams[g.winner]?.name===a?1:g.teams[g.winner]?-1:0)*(1800-g.seconds),0);
    return {name:a,...summary(all,a),worst:Math.min(...groupScores),floor:Math.min(...sets.map(g=>summary(g,a).wins)),
      groupScores,margin,byOpponent:Object.fromEntries(sets.map((g,i)=>[opponents[i],summary(g,a)]))};
  }).sort((a,b)=>b.worst-a.worst||b.floor-a.floor||b.wins-a.wins||a.losses-b.losses||b.margin-a.margin);
}
if(step==="start"){
  const [field,right,league]=opponents.slice(0,3).map(n=>validate(read(n)));
  child(league,right,"Pool-A",903311,.21,{timing:192,pace:3.74,wave:4,fortify:13,capacity:70},
    {maus:.18,apocalypse:.71,howitzer:.3,volley:.2,prismTank:.55,bastion:.15,breaker:.27,veil:.18});
  child(league,field,"Pool-B",1566392,.13,{timing:216,pace:3.65,wave:5,fortify:16,capacity:75},
    {maus:.2,howitzer:.65,volley:.37,carrier:.3,breaker:.35,prismTank:.35,apocalypse:.35,bomber:.42,bastion:.25});
  save("protocol",{seeds,opponents,candidates});
}else if(step==="pair"){
  const [stage,a,b,raw]=args,seed=Number(raw);
  if(!seeds[stage].includes(seed)||!opponents.includes(b)||!(stage==="holdout"?a==="Pool-1":candidates.includes(a)))throw Error("bad job");
  const id=name(stage,a,b,seed);
  if(fs.existsSync(file(id))){load(stage,a,b,seed);return;}
  const games=pair(read(a),opponents.slice(0,3).includes(b)?read(b):b,seed);
  save(id,games);
  console.log(stage,a,b,seed,games.map(g=>(g.teams[g.winner]?.name===a?"W":g.teams[g.winner]?"L":"-")+g.seconds).join(" "),Math.round(process.memoryUsage().rss/1048576)+"MiB");
}else if(step==="breed"){
  const rows=rank(candidates.slice(0,2),["screen"]);
  const [a,b]=rows.map(r=>read(r.name));
  const p=a.policy;
  child(a,b,"Pool-C",891433,.3,{timing:p.timing+8,pace:p.pace-.09,capacity:p.capacity+4,fortify:p.fortify+1,wave:4},
    {maus:.14,breaker:.3,bastion:.18,volley:.18,howitzer:.22,apocalypse:.46,prismTank:.39,veil:.28});
  save("breeding",rows);console.log(rows.map(r=>[r.name,r.wins,r.groupScores]));
}else if(step==="freeze"){
  const rows=rank(candidates,["screen","check"]);
  save("Pool-1",{...read(rows[0].name),name:"Pool-1",source:rows[0].name});
  save("selection",rows);console.log(rows.map(r=>[r.name,r.wins,r.groupScores]));
}else if(step==="report"){
  const result=rank(["Pool-1"],["holdout"])[0];
  console.log(JSON.stringify(result));save("report",result);
}else throw Error("Unknown phase");
