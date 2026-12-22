"use strict";
// Paired three-minute openings. Both arms pick the same build order and main
// roster. Only the stopgap purchase branch is disabled in the waiting arm.
const {parseArgs}=require("node:util");
const {Worker,workerData,isMainThread,parentPort}=require("node:worker_threads");
const assert=require("node:assert/strict");
const {fallbackPlayer}=require("./ai-benchmark.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim=globalThis.Sim;
const seeds=[2654435769,1013904242,7,83,17,19,27,113];

function opening(level,seed,fill) {
  const s=sim.create({ai:true,difficulty:level,seed});
  const p=fallbackPlayer(sim,seed,fill);
  let groupSeconds=0;
  while(s.time<180 && s.winner===null) {
    const order=p.decide(sim.playerView(s,0));
    if(order)assert.equal(sim.command(s,0,order),"");
    sim.step(s,1);
    const live=s.units.filter(u=>!u.side && u.hp>0 && sim.catalog[u.id].speed);
    groupSeconds+=new Set(live.map(sim.unitKey)).size;
  }
  assert.equal(s.time,180);
  const {profile,mainOrders:main,filling:{cooldown,gold},orders}=p.stats;
  assert.equal(main+cooldown+gold,orders);
  if(!fill)assert.equal(main,orders);
  const team=s.teams[0];
  return {profile,main,cooldown,gold,orders,live:groupSeconds/180,
    damage:team.stats.damage,income:team.income,balance:team.gold};
}

function paired(level,seed) {
  const fill=opening(level,seed,true), wait=opening(level,seed,false);
  assert.deepEqual(fill.profile,wait.profile);
  return {level,seed,wait,fill};
}

async function run() {
  const {values:{json}}=parseArgs({options:{json:{type:"boolean"}}});
  const groups=await Promise.all(sim.difficulties.map((_,level)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:level});
    worker.once("message",resolve);
    worker.once("error",reject);
  })));
  const rows=groups.flat();
  if(json)return console.log(JSON.stringify(rows));
  console.log("180 秒开局对照，每对采用相同种子、难度、开局计划与主力次序。后续操作随战况改变。");
  console.log("难度\t操作\t场次\t主力订单\t冷却补位\t缺金补位\t平均在场编队\t总实伤\t每秒收入\t余额");
  for(const group of [...groups,rows])for(const key of ["wait","fill"]) {
    const average=k=>(group.reduce((v,r)=>v+r[key][k],0)/group.length).toFixed(1);
    console.log([group===rows?"合计":sim.difficulties[group[0].level].name,key==="wait"?"等待":"补位",
      group.length,...["main","cooldown","gold","live","damage","income","balance"].map(average)].join("\t"));
  }
}
if(isMainThread)run().catch(e=>{console.error(e);process.exitCode=1;});
else parentPort.postMessage(seeds.map(seed=>paired(workerData,seed)));
