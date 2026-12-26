"use strict";
// PC-only approximation of the player's 39-mine/32-factory classic game.
// Both opponents face the same script, which only reads side zero's filtered view.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {validate}=require("./check-field.cjs");
const field=require("./field.cjs");
const {Sim,Tactics}=globalThis;
const plans={shell:["howitzer","breaker"],rockets:["volley","howitzer"],pierce:["breaker","lancer"]};
function play(plan,seed,model){
  const s=Sim.create({difficulty:4,seed}),clock={},ai={},orders={},history=[];
  if(model)s.customAI=model.name;
  const [primary,other]=plans[plan];
  const cfg={armyLimit:110,orders:true,casts:true,
    buy:[{min:850,ids:["maus",primary,"carrier"]},{min:750,ids:["bastion",other,"fighter"]},
      {min:720,ids:["bomber","hunter","kamikaze"]}],
    skill:[{min:65,ids:["shield","emp","repair"]},{min:40,ids:["haste","drop","strike"]}]};
  const send=a=>{
    if(Sim.command(s,0,a))return false;
    if(a.type==="buy")orders[a.id]=(orders[a.id]||0)+1;
    return true;
  };
  let towerAt=135,tower=0;
  const towers=["sam","antitank","rail","scrambler","flakTower","missile"];
  while(s.time<1800&&s.winner===null){
    const now=s.time,v=Sim.playerView(s,0),t=v.teams[0];
    if(Number.isInteger(now)){
      const buy=(id,dist)=>{
        const position=dist===undefined?undefined:Sim.previewSite(v,0,id,t.buildEdge-dist);
        return position!==null&&send({type:"buy",id,position});
      };
      if(now>=135&&now%9===0)send({type:"attack",wave:"main"});
      if(now>=110&&now%6===0)send({type:"attack",wave:"raid"});
      if(now>=145&&now%12===0)send({type:"charge"});
      if(now>=33&&!orders.apocalypse)buy("apocalypse");
      else if(now>=43&&!orders.radar)buy("radar",460);
      else if(now>=52&&!orders.carrier)buy("carrier");
      else if(now>=57&&!orders.bastion)buy("bastion");
      else if(now>=87&&!orders.maus)buy("maus");
      else if(now>=towerAt&&t.gold>600&&buy(towers[tower%towers.length],90)){
        tower++;towerAt=now+10;
      }else{
        if((orders.mine||0)<Math.min(39,6+Math.floor(now/5)))buy("mine");
        if((orders.factory||0)<Math.min(32,1+Math.floor(Math.max(0,now-28)/8)))buy("factory");
      }
      if(now%60===0)history.push([now,...s.teams.map(t=>[t.income,Sim.armyCount(s,t.side),t.line])]);
    }
    if(now>=70)Tactics.assist(Sim.playerView(s,0),0,cfg,clock,send);
    if(model&&Number.isInteger(now))field.turn(s,1,ai,model);
    Sim.step(s,.25);
  }
  const teams=s.teams.map(t=>({hp:t.hp,line:t.line,peak:t.stats.peakArmy,peakIncome:t.stats.peakIncome,
    damage:Math.round(t.stats.damage),orders:t.stats.orders,skills:t.stats.skills}));
  return {name:model?.name||"stock",plan,seed,winner:s.winner,seconds:Math.round(s.time),teams,history};
}
if(require.main===module){
  os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [dir,source,plan,raw]=process.argv.slice(2),seed=Number(raw);
  if(!Object.hasOwn(plans,plan)||!Number.isInteger(seed)||seed<=0)throw Error("Invalid game");
  const model=source==="stock"?null:validate(JSON.parse(fs.readFileSync(source,"utf8")));
  const row=play(plan,seed,model);
  fs.writeFileSync(path.join(dir,row.name+"-"+plan+"-"+seed+".json"),JSON.stringify(row)+"\n",{flag:"wx"});
  console.log(row.name,plan,seed,row.winner===1?"win":row.winner===0?"loss":"open",row.seconds,
    row.teams.map(t=>t.peak+"@"+t.peakIncome).join(" vs "),Math.round(process.memoryUsage().rss/1048576)+"MiB");
}
module.exports={play,plans};
