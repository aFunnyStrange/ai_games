"use strict";
// One paired evaluation per process. Runs from the nightfront directory.
const {play}=require("./assist-pressure.cjs");
require("../app/src/main/assets/commander.js");
const {Commander,Sim}=globalThis;
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const [directory,opponent,rawSeed]=process.argv.slice(2);
const seed=Number(rawSeed);
if(!directory || !/^(0|1|2|3|4|810|1500)$/.test(opponent) || !Number.isInteger(seed) || seed<0 || seed>4294967295)
  throw Error("Expected directory, difficulty (0..4) or assist threshold (810/1500), and seed");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
function match(model){
  const side=+opponent>4?1:0;
  let s;
  if(side){
    s=play(1,+opponent,seed,model).state;
  }else{
    s=Sim.create({difficulty:+opponent,seed});
    const clock={};
    while(s.winner===null && s.time<1800){
      Commander.turn(s,0,clock,x=>Commander.infer(model,x));
      Sim.step(s,1);
    }
  }
  const summary=t=>({hp:t.hp,line:t.line,peak:t.stats.peakArmy,income:t.stats.peakIncome,
    damage:Math.round(t.stats.damage),earned:Math.round(t.stats.earned),spent:t.stats.spent,
    orders:t.stats.orders,skills:t.stats.skills});
  return {model:model.name,side,result:s.winner===side?"win":s.winner===1-side?"loss":s.winner===null?"timeout":"draw",
    seconds:Math.round(s.time),scout:summary(s.teams[side]),enemy:summary(s.teams[1-side])};
}
const pair={seed,opponent};
for(const key of ["before","after"]){
  const model=Commander.validate(JSON.parse(fs.readFileSync(path.join(directory,key+".json"),"utf8")));
  pair[key]=match(model);
  console.log(opponent,seed,key,model.name,pair[key].result,pair[key].seconds,"s",Math.round(process.memoryUsage().rss/1048576),"MiB");
}
const file=path.join(directory,"pair-"+opponent+"-"+seed+".json");
fs.writeFileSync(file+".tmp",JSON.stringify(pair)+"\n");
fs.renameSync(file+".tmp",file);
