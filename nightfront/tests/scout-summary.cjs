"use strict";
const fs=require("node:fs"),path=require("node:path");
const dir=process.argv[2]||"training/scout-run";
const pairs=fs.readdirSync(dir).filter(n=>/^pair-\d+-\d+\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(path.join(dir,n),"utf8")));
const labels={"0":"简单","1":"中等","2":"困难","3":"精英","4":"噩梦","1500":"玩家托管 1500","810":"玩家托管 810"};
const rows=["对手,种子,模型,结果,时长秒,基地耐久,对方基地耐久,峰值兵力,对方峰值兵力,峰值收入,对方峰值收入,累计伤害,累计支出"];
const avg=a=>Math.round(a.reduce((a,b)=>a+b,0)/a.length);
const score=(cases,key)=>{
  const games=cases.map(p=>p[key]),wins=games.filter(g=>g.result==="win").length;
  return [wins+"/"+games.length,(wins/games.length*100).toFixed(1)+"%",avg(games.map(g=>g.seconds))+"s",
    "peak",avg(games.map(g=>g.scout.peak)),"income",avg(games.map(g=>g.scout.income)),"damage",avg(games.map(g=>g.scout.damage))].join(" ");
};
for(const o of ["0","1","2","3","4","1500","810","bots","assist"]){
  const cases=pairs.filter(p=>o==="bots"?+p.opponent<5:o==="assist"?+p.opponent>4:p.opponent===o);
  if(!cases.length)continue;
  console.log(labels[o]||o,score(cases,"before"),"->",score(cases,"after"));
  if(!labels[o])continue;
  for(const p of cases)for(const key of ["before","after"]){
    const g=p[key],a=g.scout,b=g.enemy;
    rows.push([labels[o],p.seed,g.model,g.result,g.seconds,a.hp,b.hp,a.peak,b.peak,a.income,b.income,a.damage,a.spent].join(","));
  }
}
if(pairs.length)fs.writeFileSync(path.join(dir,"matches.csv"),"\ufeff"+rows.join("\r\n")+"\r\n");
