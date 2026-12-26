"use strict";
const {validate}=require("./check-field.cjs"),field=require("./field.cjs");
const {duel}=require("./arena.cjs");
const {plans}=require("./maus-pressure.cjs");
const {Sim,Tactics}=globalThis;
const opponents=["Field-1","Right-1","League-2","1500","810","shell","rockets","pierce"];
// Same build, placement and cast logic as the two previous benchmark scripts.
// All command coordinates are relative to the issuing side's own base.
function player(side,plan){
  const maus=Object.hasOwn(plans,plan),[art,second]=plans[plan]||[];
  if(!maus && !["1500","810"].includes(plan))throw Error("Unknown script");
  const buy=maus?[[850,"maus",art,"carrier"],[750,"bastion",second,"fighter"],[720,"bomber","hunter","kamikaze"]]:
    [[1500,"apocalypse","carrier","bastion"],[1000,"fighter","bomber","maus"],[+plan,"breaker","prismTank","kamikaze"]];
  const cfg={orders:true,casts:true,armyLimit:110,buy:buy.map(([min,...ids])=>({min,ids})),
    skill:[{min:65,ids:["shield","emp","repair"]},{min:40,ids:["haste","drop","strike"]}]};
  const sites=maus?["sam","antitank","rail","scrambler","flakTower","missile"]:
    ["sam","antitank","prism","flakTower","interceptor","scrambler","missile"];
  const extras=["hunter","sniper","veil","sapper","ram","kamikaze"];
  const opening=maus?[[33,"apocalypse"],[43,"radar"],[52,"carrier"],[57,"bastion"],[87,"maus"]]:
    [[38,"apocalypse"],[43,"radar"],[49,"carrier"],[80,"bastion"]];
  let tower=0,towerAt=maus?135:130,extra=0,extraAt=110;
  const clock={},orders={};
  return s=>{
    const now=s.time;
    const send=a=>{
      if(Sim.command(s,side,a))return false;
      if(a.type==="buy")orders[a.id]=(orders[a.id]||0)+1;
      return true;
    };
    const assist=()=>Tactics.assist(Sim.playerView(s,side),side,cfg,clock,send);
    if(Number.isInteger(now)){
      const v=Sim.playerView(s,side),t=v.teams[side];
      if(!maus&&now>=36)Tactics.assist(v,side,cfg,clock,send);
      const place=(id,x)=>{
        const position=x===undefined?undefined:Sim.previewSite(v,side,id,x);
        return position!==null&&send({type:"buy",id,position});
      };
      if(maus?now>=135&&now%9===0:now>=136&&(now-136)%12===0)send({type:"attack",wave:"main"});
      if(maus?now>=110&&now%6===0:now>=100&&(now-100)%6===0)send({type:"attack",wave:"raid"});
      if(maus?now>=145&&now%12===0:now>=150&&now%15===0)send({type:"charge"});
      const next=opening.find(([at,id])=>now>=at&&!orders[id]);
      if(next)place(next[1],next[1]==="radar"?(maus?t.buildEdge-460:Sim.LINES[0]-200):undefined);
      else if(now>=towerAt&&(!maus||t.gold>600)&&place(sites[tower%sites.length],t.buildEdge-(maus?90:85))){
        tower++;towerAt=now+10;
      }else if(!maus&&now>=extraAt&&t.gold>1250&&place(extras[extra%extras.length])){
        extra++;extraAt=now+9;
      }else{
        const mine=maus?Math.min(39,6+Math.floor(now/5)):Math.min(30,5+Math.ceil(now/6));
        const factory=maus?Math.min(32,1+Math.floor(Math.max(0,now-28)/8)):Math.min(20,1+Math.floor(Math.max(0,now-46)/9));
        if((orders.mine||0)<mine)place("mine");
        if((orders.factory||0)<factory)place("factory");
      }
    }else if(!maus&&now>=36)assist();
    if(maus&&now>=70)assist();
  };
}
function scripted(model,plan,seed,side,limit=1800){
  const s=Sim.create({ai:false,seed}),clock={},history=[];
  const opponent=player(1-side,plan);
  while(s.winner===null&&s.time<limit){
    // Match the original scripts: human issues first, then model; no built-in CPU.
    opponent(s);
    if(Number.isInteger(s.time))field.turn(s,side,clock,model);
    Sim.step(s,.25);
    if(s.time%60===0)history.push([s.time,...s.teams.map(t=>[t.income,Sim.armyCount(s,t.side),t.line])]);
  }
  const teams=s.teams.map((t,i)=>({name:i===side?model.name:plan,hp:t.hp,line:t.line,peak:t.stats.peakArmy,peakIncome:t.stats.peakIncome,
    damage:Math.round(t.stats.damage),orders:t.stats.orders,skills:t.stats.skills}));
  return {seed,teams,history,winner:s.winner,seconds:Math.round(s.time),timeout:s.winner===null};
}
function pair(m,other,seed){
  validate(m);
  return typeof other==="string"?[scripted(m,other,seed,0),scripted(m,other,seed,1)]:
    [duel(m,validate(other),seed),duel(other,m,seed)];
}
module.exports={opponents,player,scripted,pair};
