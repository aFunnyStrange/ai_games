"use strict";
// Deterministic pressure test using the public player view and normal assist.
const path=require("node:path");
const assets=path.resolve(process.env.NF_ASSETS||"app/src/main/assets");
require(path.join(assets,"tactics.js"));require(path.join(assets,"sim.js"));
function play(difficulty,min,seed,model,controller){
  const s=Sim.create({difficulty,seed});
  const opponent={};
  if(model)s.customAI=model.name;
  const cfg={orders:true,casts:true,armyLimit:110,
    buy:[{min:1500,ids:["apocalypse","carrier","bastion"]},{min:1000,ids:["fighter","bomber","maus"]},
      {min,ids:["breaker","prismTank","kamikaze"]}],
    skill:[{min:65,ids:["shield","emp","repair"]},{min:40,ids:["haste","drop","strike"]},{min:100,ids:[]}]};
  const n={},clock={},samples=[];
  const send=a=>{
    if(Sim.command(s,0,a))return false;
    if(a.type==="buy")n[a.id]=(n[a.id]||0)+1;
    return true;
  };
  const defense=["sam","antitank","prism","flakTower","interceptor","scrambler","missile"];
  const extras=["hunter","sniper","veil","sapper","ram","kamikaze"];
  let nextWave=136,tower=0,nextSite=130,extra=0,nextExtra=110,raid=100,charge=150;
  while(s.winner===null && s.time<1800){
    const v=Sim.playerView(s,0),t=v.teams[0],now=s.time;
    const buy=(id,x)=>{
      const position=x==null?undefined:Sim.previewSite(v,0,id,x);
      return position!==null && !Sim.reason(v,0,id,position) && send({type:"buy",id,position});
    };
    if(now>=36)Tactics.assist(v,0,cfg,clock,send);
    if(!(now%1)){
      if(now>=nextWave){send({type:"attack",wave:"main"});nextWave+=12;}
      if(now>=raid){send({type:"attack",wave:"raid"});raid+=6;}
      if(now>=charge){send({type:"charge"});charge+=15;}
      if(now>=38 && !n.apocalypse)buy("apocalypse");
      else if(now>=43 && !n.radar)buy("radar",Sim.LINES[0]-200);
      else if(now>=49 && !n.carrier)buy("carrier");
      else if(now>=80 && !n.bastion)buy("bastion");
      else if(now>=nextSite && buy(defense[tower%defense.length],t.buildEdge-85)){
        tower++;nextSite=now+10;
      }else if(now>=nextExtra && t.gold>1250 && buy(extras[extra%extras.length])){
        extra++;nextExtra=now+9;
      }else{
        if((n.mine||0)<Math.min(30,Math.ceil(now/6)+5))buy("mine");
        if((n.factory||0)<Math.min(20,1+Math.floor(Math.max(0,now-46)/9)))buy("factory");
      }
      if([60,120,180,300].includes(now))samples.push(s.teams.map(u=>[u.income,Sim.armyCount(s,u.side)]));
    }
    if(model && !(now%1)){
      if(controller)controller(s,1,opponent,model);
      else Commander.turn(s,1,opponent,x=>Commander.infer(model,x));
    }
    Sim.step(s,.25);
  }
  return {...(model?{state:s}:{}),difficulty,min,seed,seconds:Math.round(s.time),winner:s.winner,samples,orders:s.teams.map(t=>t.stats.orders),peak:s.teams.map(t=>t.stats.peakArmy)};
}
if(require.main===module)for(const level of (process.argv[2]||"4").split(","))for(const seed of (process.argv[3]||"84").split(","))for(const min of [810,1500])
 console.log(JSON.stringify(play(+level,min,+seed)));
module.exports={play};
