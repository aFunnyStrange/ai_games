"use strict";

// Fixed positions in a local skirmish. The simulation owns sight, targeting,
// splash, firing clocks, return passes, deaths, and transport dismounts.
const {parseArgs}=require("node:util");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim=globalThis.Sim;
const settings={budget:600,seconds:20,distances:[400,700],spread:210};
const cards=Object.values(sim.catalog);
const guns=cards.filter(d=>!d.speed && d.damage);
const enemies=cards.filter(d=>d.speed && d.damage);
const groups=d=>Math.max(1,Math.round(settings.budget/d.cost));

function trial(gun,enemy,distance,side,spacing=0) {
  const s=sim.create({ai:false,sandbox:true,seed:37});
  s.units=[];
  s.supplyPlan.nextAt=100;
  // Keep HQ fire, repairs and HQ damage outside the measured duel.
  for(const t of s.teams) {
    t.cooldown=100;
    t.line=1;
  }
  const mid=sim.WIDTH/2;
  function place(d,owner,depth,squadId) {
    const x=mid+(owner?1:-1)*depth;
    const u={id:d.id,uid:s.nextUid++,side:owner,x,y:d.altitude,hp:d.hp,maxHp:d.hp,
      holding:!!d.speed,moving:false,cooldown:.25};
    if (d.droneCap) Object.assign(u,{drones:d.droneCap,inFlight:0,rebuild:0});
    if (!d.speed) u.slot=owner?sim.WIDTH-x:x;
    if (squadId) u.squadId=squadId;
    s.units.push(u);
    return u;
  }
  const n=groups(gun), k=groups(enemy), size=enemy.squad || 1;
  for(let i=0;i<n;i++)place(gun,side,i*Math.max(spacing,sim.spacing(gun.id,gun.id)));
  for(let i=0;i<k;i++){
    const key=s.nextUid;
    for(let j=0;j<size;j++) {
      const u=place(enemy,1-side,distance+(i*size+j)*(enemy.width+8),enemy.squad?key:null);
      u.cooldown+=j*.1;
    }
  }
  sim.updateVision(s);
  assert.equal(sim.command(s,1-side,{type:enemy.suicide?"charge":"attack"}),"");
  let held=true,attacking=true;
  while(s.tick<settings.seconds*30) {
    sim.step(s,.1);
    held=s.units.some(u=>u.side===side);
    attacking=s.units.some(u=>u.side!==side);
    // Resolve airborne shells even after a lethal exchange.
    if ((!held || !attacking) && !s.shots.some(p=>!s.units.some(u=>u.side===p.side))) break;
  }
  assert.equal(s.winner,null);
  const remaining=owner=>s.units.reduce((sum,u)=>sum+(u.side===owner?u.hp:0),0);
  return {distance,result:held?attacking?"unresolved":"wins":attacking?"losses":"draws",
    damage:s.teams[side].stats.damage,received:s.teams[1-side].stats.damage,
    remaining:remaining(side)/(n*gun.hp),enemyRemaining:remaining(1-side)/(k*size*enemy.hp)};
}

function summarize(trials) {
  const n=trials.length;
  const data={runs:n,wins:0,losses:0,draws:0,unresolved:0};
  for(const row of trials)data[row.result]++;
  for(const key of ["damage","received","remaining","enemyRemaining"]) {
    data[key]=+(trials.reduce((v,r)=>v+r[key],0)/n).toFixed(4);
  }
  return data;
}

function matchup({tower,enemy}) {
  const d=sim.catalog[tower], foe=sim.catalog[enemy];
  const trials=settings.distances.flatMap(x=>[0,1].map(side=>trial(d,foe,x,side)));
  const byDistance=Object.fromEntries(settings.distances.map(x=>[x,summarize(trials.filter(t=>t.distance===x))]));
  const canHit=foe.altitude>0?!!d.air:!d.airOnly;
  const row={tower,enemy,canHit,count:groups(d),groups:groups(foe),
    price:groups(d)*d.cost,enemyPrice:groups(foe)*foe.cost,...summarize(trials),byDistance};
  if(!canHit)assert.equal(row.damage,0,tower+" vs "+enemy);
  // A tight battery can lose multiple guns to the same bomb. Retest
  // the same orders with more than two blast radii between each pair.
  if(canHit && enemy==="bomber" && row.count>1) {
    row.spread=summarize(settings.distances.flatMap(x=>[0,1].map(side=>trial(d,foe,x,side,settings.spread))));
  }
  return row;
}

async function main(){
  const {values:args}=parseArgs({options:{jobs:{type:"string",default:"3"},json:{type:"boolean"}}});
  const jobs=Number(args.jobs);
  assert(Number.isInteger(jobs) && jobs>0 && jobs<=16);
  const tasks=guns.flatMap(d=>enemies.map(e=>({tower:d.id,enemy:e.id})));
  const lanes=Array.from({length:jobs},(_,i)=>tasks.filter((_,j)=>j%jobs===i));
  const batches=await Promise.all(lanes.map(lane=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:lane});
    w.once("error",reject);
    w.once("message",resolve);
  })));
  const rows=batches.flat().sort((a,b)=>a.tower.localeCompare(b.tower)||a.enemy.localeCompare(b.enemy));
  if (args.json) return console.log(JSON.stringify({settings,rows}));
  console.log("防守方　可交战局数　胜/负/平/未决");
  for(const d of guns){
    const matches=rows.filter(r=>r.tower===d.id&&r.canHit);
    const total=k=>matches.reduce((s,r)=>s+r[k],0);
    console.log(d.name,total("runs"),["wins","losses","draws","unresolved"].map(total).join("/"));
  }
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1;});
else parentPort.postMessage(workerData.map(matchup));
