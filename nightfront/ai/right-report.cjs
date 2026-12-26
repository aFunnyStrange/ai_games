"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const dir=process.argv[2],read=id=>JSON.parse(fs.readFileSync(path.join(dir,id+".json"),"utf8"));
const plans=["shell","rockets","pierce"],seeds=[871352,1947359],names=["stock","Field-1","Right-1"];
const selected=read("selection")[0].name;
assert.deepEqual(read("Right-1"),{...read(selected),name:"Right-1",source:selected});
const rows=[];
for(const plan of plans)for(const seed of seeds)for(const name of names){
  const g=read(name+"-"+plan+"-"+seed);
  assert(g.name===name && g.seed===seed && g.plan===plan);
  const [a,b]=g.teams;
  if(g.winner===0||g.winner===1)assert.equal(g.teams[1-g.winner].hp,0);
  const at180=g.history.find(h=>h[0]===180);
  rows.push({name,plan,seed,result:g.winner===1?"win":g.winner===0?"loss":"open",seconds:g.seconds,
    ours:b.hp,theirs:a.hp,army180:at180[2][1],enemy180:at180[1][1],income180:at180[2][0],
    peak:b.peak,peakIncome:b.peakIncome,howitzer:b.orders.howitzer||0,breaker:b.orders.breaker||0,
    maus:b.orders.maus||0,apocalypse:b.orders.apocalypse||0,damage:b.damage});
}
const report={};
for(const name of names){
  const games=rows.filter(r=>r.name===name);
  const avg=key=>+(games.reduce((n,r)=>n+r[key],0)/games.length).toFixed(1);
  const stats=list=>[list.filter(g=>g.result==="win").length,list.filter(g=>g.result==="loss").length,list.filter(g=>g.result==="open").length];
  report[name]={total:stats(games),...Object.fromEntries(plans.map(p=>[p,stats(games.filter(r=>r.plan===p))])),
    ...Object.fromEntries(["seconds","army180","enemy180","income180","peak","peakIncome","howitzer","breaker","maus","apocalypse","damage"].map(k=>[k,avg(k)]))};
}
report.regression=["810","1500","combined","fallback","random"].map(id=>read("check-"+id));
assert(report.regression.every(r=>r.side===1&&r.seed===154777));
console.log(JSON.stringify(report));
fs.writeFileSync(path.join(dir,"report.json"),JSON.stringify(report,null,2)+"\n");
fs.writeFileSync(path.join(dir,"holdout.csv"),[Object.keys(rows[0]),...rows.map(Object.values)].map(r=>r.join(",")).join("\r\n")+"\r\n");
