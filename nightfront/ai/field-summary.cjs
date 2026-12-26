"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const dir=process.argv[2],read=n=>JSON.parse(fs.readFileSync(path.join(dir,n+".json"),"utf8"));
const seeds=read("holdout"),model=read("Field-1"),ranking=read("selection");
assert.deepEqual(model,{...read(ranking[0].name),name:"Field-1",source:ranking[0].name});
assert.equal(new Set(seeds).size,20);
const training=new Set([31001,...read("round").seeds,84,141,2654435769,1013904242,960424,10960424]);
const games=seeds.map(seed=>{
  assert(!training.has(seed));
  const g=read("Field-1-"+seed);
  assert.equal(g.seed,seed);assert.equal(g.name,model.name);
  assert.equal(g.win,g.winner===0);
  if(g.win)assert.equal(g.teams[1].hp,0);
  return g;
});
const avg=f=>+(games.reduce((n,g)=>n+f(g),0)/games.length).toFixed(1);
const times=games.map(g=>g.seconds);
const result={model:model.name,games:games.length,wins:games.filter(g=>g.win).length,losses:games.filter(g=>g.winner===1).length,
  seconds:avg(g=>g.seconds),min:Math.min(...times),max:Math.max(...times),
  firstLineHeld:games.filter(g=>g.teams[0].line===1).length,
  bySide:[0,1].map(i=>({peak:avg(g=>g.teams[i].peak),damage:avg(g=>g.teams[i].damage),
    income180:avg(g=>g.history.find(h=>h[0]===180)[i+1][0]),
    army180:avg(g=>g.history.find(h=>h[0]===180)[i+1][1])}))};
const csv=["seed,winner,seconds,modelHp,nightmareHp,modelLine,modelPeak,nightmarePeak,modelDamage,nightmareDamage"];
for(const g of games){
  const [a,b]=g.teams;
  csv.push([g.seed,g.win?"Field-1":g.winner===1?"Nightmare":"unresolved",g.seconds,a.hp,b.hp,a.line,a.peak,b.peak,a.damage,b.damage].join(","));
}
fs.writeFileSync(path.join(dir,"holdout.csv"),csv.join("\r\n")+"\r\n");
fs.writeFileSync(path.join(dir,"summary.json"),JSON.stringify(result,null,2)+"\n");
console.log(result);
