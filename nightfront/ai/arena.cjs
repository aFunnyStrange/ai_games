"use strict";
// Paired offline matches. Only the local player view reaches each policy.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {validate}=require("./check-field.cjs"),field=require("./field.cjs");
const {Sim}=globalThis;
const load=file=>JSON.parse(fs.readFileSync(file,"utf8"));
function duel(left,right,seed){
  const s=Sim.create({ai:false,seed}),clocks=[{},{}],history=[];
  const models=[left,right];
  while(s.winner===null && s.time<1800){
    // Both models get one turn per simulated second. The first side also alternates.
    const first=Math.floor(s.time)%2;
    for(const i of [first,1-first])field.turn(s,i,clocks[i],models[i]);
    Sim.step(s,1);
    if(s.time%60===0)history.push([s.time,...s.teams.map(t=>[t.income,Sim.armyCount(s,t.side),t.line])]);
  }
  const teams=s.teams.map((t,i)=>({name:models[i].name,hp:t.hp,line:t.line,peak:t.stats.peakArmy,peakIncome:t.stats.peakIncome,
    damage:Math.round(t.stats.damage),orders:t.stats.orders,skills:t.stats.skills}));
  return {seed,teams,history,winner:s.winner,seconds:Math.round(s.time),timeout:s.winner===null};
}
function run(dir,phase,a,b,seed){
  if(!Number.isInteger(seed)||seed<=0||seed>0xffffffff||a===b)throw Error("Invalid pair");
  const models=[a,b].map(n=>{
    const m=validate(load(path.join(dir,n+".json")));
    if(m.name!==n)throw Error("Model name mismatch");
    return m;
  });
  const file=path.join(dir,[phase,a,b,seed].join("_")+".json");
  if(fs.existsSync(file))throw Error("Pair already exists");
  const games=[];
  for(const [l,r] of [models,models.slice().reverse()]){
    const g=duel(l,r,seed);
    console.log(phase,seed,l.name,r.name,g.teams[g.winner]?.name||"open",g.seconds,g.teams.map(t=>t.peak).join("/"),Math.round(process.memoryUsage().rss/1048576)+"MiB");
    games.push(g);
  }
  fs.writeFileSync(file+".tmp",JSON.stringify(games)+"\n");
  fs.renameSync(file+".tmp",file);
}
if(require.main===module){
  os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [dir,phase,a,b,seed]=process.argv.slice(2);
  run(dir,phase,a,b,+seed);
}
module.exports={duel};
