"use strict";
const fs=require("node:fs"),path=require("node:path");
const {mutate}=require("./train.cjs"),{validate}=require("./check-field.cjs"),field=require("./field.cjs");
const [dir,phase]=process.argv.slice(2);
const load=id=>JSON.parse(fs.readFileSync(path.join(dir,id+".json"),"utf8"));
const save=(id,obj)=>fs.writeFileSync(path.join(dir,id+".json"),JSON.stringify(obj)+"\n",{flag:"wx"});
const parents=["Right-1","Field-1"];
const league=load("League-1");
const tournament=[7501823],holdout=[997028,2764517,3721776,6905153];
const challengers=["Blend","Guard"];
if(phase==="start"){
  const policy=load("protocol");
  if([...tournament,...holdout].some(s=>[...policy.baseline,...policy.test,...policy.holdout].includes(s)))throw Error("Repeated seed");
  save("protocol2",{tournament,holdout,parents,challengers});
  for(const [i,name] of challengers.entries()){
    const other=load(parents[i]),child=mutate(league,771621+i,true);
    child.name=name;child.source=[league.name,other.name];
    const base=league.policy;
    const alpha=i ? .25 : .5;
    const changes=i?{apocalypse:1.4,prismTank:.85,breaker:.4,carrier:-.15,volley:.25,bastion:.25}:
      {apocalypse:.98,prismTank:.45,maus:.25,breaker:.25,bomber:.55,veil:.5,volley:.32};
    const card={};
    for(const id of field.ids)card[id]=+(base.card[id]*(1-alpha)+other.policy.card[id]*alpha+(changes[id]||0)).toFixed(4);
    child.policy={...base,card,...(i?{timing:203,pace:3.52,capacity:73,fortify:11,wave:4}:
      {timing:210,pace:3.8,capacity:69,fortify:14,wave:4})};
    save(name,validate(child));
  }
}else{
  const isSelection=phase==="select";
  if(!isSelection&&phase!=="report")throw Error("Unknown stage");
  const stage=isSelection?"mutual":"final",seeds=isSelection?tournament:holdout,lines=[];
  const ranking=(isSelection?challengers:["League-2"]).map(name=>{
    const byOpponent=parents.map(p=>{
      const games=seeds.flatMap(seed=>{
        const pair=load([stage,name,p,seed].join("_"));
        if(pair.length!==2||pair.some((g,i)=>g.seed!==seed||g.teams[i].name!==name||g.teams[1-i].name!==p))throw Error("Invalid pair");
        lines.push(...pair);
        return pair;
      });
      const wins=games.filter(g=>g.teams[g.winner]?.name===name).length;
      const losses=games.filter(g=>g.teams[g.winner]?.name===p).length;
      const left=games.filter(g=>g.teams[0].name===name&&g.winner===0).length;
      return {opponent:p,wins,losses,open:games.length-wins-losses,left,right:wins-left,
        seconds:Math.round(games.reduce((n,g)=>n+g.seconds,0)/games.length),
        score:games.reduce((n,g)=>n+(g.teams[g.winner]?.name===name?1:g.teams[g.winner]?-1:0)*(3600-g.seconds),0)};
    });
    return {name,byOpponent,worst:Math.min(...byOpponent.map(r=>r.wins-r.losses)),wins:byOpponent.reduce((s,g)=>s+g.wins,0),score:byOpponent.reduce((s,g)=>s+g.score,0)};
  }).sort((a,b)=>b.worst-a.worst||b.wins-a.wins||b.score-a.score);
  console.log(JSON.stringify(ranking));
  if(isSelection){
    const name=ranking[0].name;
    save("League-2",{...load(name),name:"League-2",source:name});
    save("selection2",ranking);
  }else{
    save("report2",ranking);
    const rows=fs.readFileSync(path.join(dir,"games.csv"),"utf8").trimEnd().split(/\r?\n/);
    for(const file of fs.readdirSync(dir).filter(f=>/^(mutual|final)_.*\.json$/.test(f)).sort()){
      for(const g of load(file.slice(0,-5))){
        const [l,r]=g.teams;
        rows.push([file.split("_")[0],g.seed,l.name,r.name,g.teams[g.winner]?.name||"open",g.seconds,l.peak,r.peak,l.damage,r.damage].join(","));
      }
    }
    fs.writeFileSync(path.join(dir,"all-games.csv"),rows.join("\r\n")+"\r\n");
  }
}
