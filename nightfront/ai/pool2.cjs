"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {pair,opponents:previous}=require("./pool-match.cjs"),{mutate}=require("./train.cjs"),{ids}=require("./field.cjs");
const {validate}=require("./check-field.cjs");
const opponents=['Pool-1',...previous];
const [dir,step,...args]=process.argv.slice(2);
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const file=n=>path.join(dir,n+".json"),read=n=>JSON.parse(fs.readFileSync(file(n),"utf8"));
function save(n,obj){
  if(fs.existsSync(file(n)))throw Error("Refusing overwrite: "+n);
  fs.writeFileSync(file(n)+".tmp",JSON.stringify(obj)+"\n");fs.renameSync(file(n)+".tmp",file(n));
}
const seeds={screen:[67651037],check:[81573907],holdout:[20295221,57215843,91337091,105732211]};
const candidates=["Mix-A","Mix-B","Mix-C"];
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
    const groups=[sets.slice(0,4).flat(),sets.slice(4,6).flat(),sets.slice(6).flat()];
    const groupScores=groups.map(g=>summary(g,a).wins/g.length);
    const all=sets.flat();
    const margin=all.reduce((s,g)=>s+(g.teams[g.winner]?.name===a?1:g.teams[g.winner]?-1:0)*(1800-g.seconds),0);
    const stats=summary(all,a);
    const artillery=summary(sets.slice(6,8).flat(),a).wins/(sets[6].length*2);
    const score=stats.wins/all.length*.45+Math.min(...groupScores)*.2+artillery*.2+
      Math.min(stats.left,stats.right)*2/all.length*.15;
    return {name:a,score,artillery,...stats,worst:Math.min(...groupScores),floor:Math.min(...sets.map(g=>summary(g,a).wins)),
      groupScores,margin,byOpponent:Object.fromEntries(sets.map((g,i)=>[opponents[i],summary(g,a)]))};
  }).sort((a,b)=>b.score-a.score||b.worst-a.worst||b.floor-a.floor||b.wins-a.wins||a.losses-b.losses||b.margin-a.margin);
}
if(step==="start"){
  const [pool,field,right,league]=opponents.slice(0,4).map(n=>validate(read(n)));
  child(pool,league,"Mix-A",383413,.08,{timing:172,pace:3.59,wave:5,fortify:15,capacity:68,
    counter:{memory:32,rally:5,focus:{fighter:.45,bomber:1.65,veil:1.55,breaker:-.75,volley:.5,maus:.4}}},
    {volley:.57,carrier:.38,maus:.28,howitzer:.15,bomber:.32});
  child(pool,right,"Mix-B",681729,.12,{timing:211,pace:3.9,wave:6,fortify:17,capacity:64,
    counter:{memory:44,rally:4,focus:{bomber:.9,veil:1.15,volley:.76,howitzer:.55,breaker:-.4,bastion:.35}}},
    {volley:.43,howitzer:.28,bastion:.35,carrier:.34,fighter:.35,apocalypse:.18});
  save("protocol",{seeds,opponents,candidates});
}else if(step==="pair"){
  const [stage,a,b,raw]=args,seed=Number(raw);
  if(!seeds[stage].includes(seed)||!opponents.includes(b)||!(stage==="holdout"?a==="Pool-2":candidates.includes(a)))throw Error("bad job");
  const id=name(stage,a,b,seed);
  if(fs.existsSync(file(id))){load(stage,a,b,seed);return;}
  const games=pair(read(a),opponents.slice(0,4).includes(b)?read(b):b,seed);
  save(id,games);
  console.log(stage,a,b,seed,games.map(g=>(g.teams[g.winner]?.name===a?"W":g.teams[g.winner]?"L":"-")+g.seconds).join(" "),Math.round(process.memoryUsage().rss/1048576)+"MiB");
}else if(step==="breed"){
  const rows=rank(candidates.slice(0,2),["screen"]);
  const [a,b]=rows.map(r=>read(r.name));
  const p=a.policy;
  child(a,b,"Mix-C",382646,.3,{timing:p.timing-10,pace:p.pace-.08,capacity:p.capacity+3,fortify:p.fortify+1,wave:4,
    counter:{memory:36,rally:6,focus:{fighter:.3,bomber:1.2,veil:1.4,volley:.65,breaker:-.55,carrier:.35}}},
    {maus:.15,bastion:.14,volley:.17,carrier:.25,veil:.24,howitzer:.1});
  save("breeding",rows);console.log(rows.map(r=>[r.name,r.wins,r.groupScores]));
}else if(step==="freeze"){
  const rows=rank(candidates,["screen","check"]);
  save("Pool-2",{...read(rows[0].name),name:"Pool-2",source:rows[0].name});
  save("selection",rows);console.log(rows.map(r=>[r.name,r.wins,r.groupScores]));
}else if(step==="report"){
  const result=rank(["Pool-2"],["holdout"])[0];
  console.log(JSON.stringify(result));save("report",result);
}else throw Error("Unknown phase");
