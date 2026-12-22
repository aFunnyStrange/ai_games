"use strict";

// node tests/charge-balance.cjs --jobs 3 --out build/release140/charge-balance.json
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {parseArgs}=require("node:util");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const {proposals,produce,place,empty,saving,windowSeconds,budget,seed}=require("./roster-mixed.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
const {catalog,WIDTH}=Sim, fps=30, start=saving+windowSeconds, seconds=24;
const convoy="tank ram sapper kamikaze tank ram sapper sapper";
const extra={
  groundRush:["纯地面自爆","ram sapper ram sapper ram sapper ram sapper ram sapper sapper"],
  triRush:["三军自爆","ram sapper kamikaze ram sapper kamikaze ram sapper"],
  escort:["坦克掩护后冲锋",convoy],
  instant:["同队立即冲锋",convoy],
  kamikaze:["纯神风机群","kamikaze kamikaze kamikaze kamikaze kamikaze kamikaze"],
  screen:["反爆混编","prismTank cryo heavy flak hunter inferno pyro grenadier"],
};
const scenes=[240,600].flatMap(distance=>[
  {distance,formation:"dense",frontage:420,spacing:.72},
  {distance,formation:"spread",frontage:880,spacing:1.2},
]);
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const round=n=>Math.round(n*100)/100;
const mean=(xs,k)=>round(sum(xs,x=>x[k])/xs.length);
const d=u=>catalog[u.id];
const value=u=>d(u).cost/(d(u).squad||1);
const escort=id=>id==="escort" || id==="instant";
const order=(s,side,type)=>assert.equal(Sim.command(s,side,{type}),"");

function muster() {
  const idle=empty(Sim);
  Sim.step(idle,saving);
  const queue=proposals(Sim,[]).filter(p=>p.kind==="regular");
  assert.equal(queue.length,14);
  for(const [id,[name,ids]] of Object.entries(extra))
    queue.push({id,name,kind:"charge-test",requested:ids.split(" ")});
  const roster={};
  for(const p of queue)roster[p.id]=produce(Sim,idle,p);
  assert.deepEqual(roster.escort.info.deployed,roster.instant.info.deployed);
  return roster;
}

function deploy(s,side,id,scene,front,roster) {
  const n=s.units.length, {units,info}=roster[id];
  // Each encounter has a private copy of the entire weapon state, including
  // per-barrel timers. A previous fight must never delay this one's first shot.
  place(Sim,s,side,structuredClone(units),scene);
  const group=s.units.slice(n), dir=side?-1:1;
  const shift=front-(WIDTH/2-dir*scene.distance/2);
  for(const u of group)u.x+=shift;
  const tanks=group.filter(u=>u.id==="tank"), bombs=group.filter(u=>d(u).suicide);
  // Compare only release timing for these two: same tank rank, same
  // trailing explosives, identical locations and purchase order.
  if(escort(id)) {
    tanks.forEach((u,i)=>u.x=front-dir*i*86*scene.spacing);
    let depth=220;
    for(const u of bombs) {
      u.x=front-dir*(u.y?220:depth);
      if(!u.y)depth+=(d(u).width+6)*scene.spacing;
    }
  }
  return {id,side,group,tanks,bombs,fielded:info.fielded,charges:bombs.length,
    contacts:0,intercepts:0,blast:0,shotBlast:0,hits:0,spentCharges:0,launches:0,
    shotHits:0,launchAt:null};
}

function release(s,t) {
  const ready=Sim.chargeCount(s,t.side);
  if(!ready)return;
  const troops=t.bombs.filter(u=>u.hp>0);
  order(s,t.side,"charge");
  assert.equal(Sim.chargeCount(s,t.side),0);
  assert(troops.every(u=>!u.holding && !u.guard && !u.followUid && (!d(u).rammer || u.ramming)));
  t.launches=troops.length;
  t.launchAt=round(s.time-start);
}

function trial(roster,{a,b,line},scene,side) {
  const enemy=1-side;
  const s=line ? Sim.create({ai:false,seed}) : empty(Sim);
  s.supplyPlan.nextAt=10000;
  s.time=start;
  s.tick=start*fps;
  for(const t of s.teams) {
    t.cooldown=10000;
    t.line=s.supplyPlan.lines[t.side]=line && t.side===enemy?line:1;
  }
  if(line) {
    s.units=s.units.filter(u=>u.line && (u.side===side || u.line>=line));
    for(const [i,g] of Sim.GAPS.entries()) {
      s.teams[side].scouting[i]=g.ticks;
      s.teams[side].scoutReach[i]=g.required;
    }
  }
  const towers=s.units.filter(u=>u.side===enemy && u.line===line);
  const front=owner=>WIDTH/2+(owner?1:-1)*scene.distance/2;
  const offset=Sim.LINES[line-1]+scene.distance;
  // Preserve the simulation's home-before-guest iteration order while
  // mirroring. Swapping the coordinates alone can bias equal-range ties.
  const teams=line ? [deploy(s,side,a,scene,side?offset:WIDTH-offset,roster)] :
    [0,1].map(owner=>deploy(s,owner,owner===side?a:b,scene,front(owner),roster));
  const A=line?teams[0]:teams[side], B=line?null:teams[enemy];
  Sim.updateVision(s);
  for(const t of teams) {
    // Pure suicide teams have no regular troops. An all-out order alone
    // would leave all of them waiting, including the air rammers.
    if(t.group.some(u=>!d(u).suicide))order(s,t.side,"attack");
    if(t.charges && t.id!=="escort")release(s,t);
    if(t.id==="escort")assert(t.bombs.filter(u=>!u.y).every(u=>u.followUid));
  }
  let armed=3, combat=false;
  const totals=new Map(teams.map(t=>[t.side,t]));
  while(s.tick<(start+seconds)*fps) {
    for(const t of teams)if(t.id==="escort" && t.launchAt===null &&
        (s.time>=start+7 || t.tanks.some(u=>u.hp<=0 || u.firedUntil>s.time || u.hitUntil>s.time))) release(s,t);
    const seq=s.seq;
    Sim.step(s,.1);
    for(let i=s.events.length-1;i>=0 && s.events[i].seq>seq;i--){
      const e=s.events[i];
      if(e.type==="shot")combat=true;
      if(e.type!=="death" || !e.charge)continue;
      const t=totals.get(e.side);
      assert(t && Number.isFinite(e.actualDamage));
      if(e.charge==="contact")t.contacts++;
      else {
        assert.equal(e.charge,"shot");
        t.intercepts++;
        t.shotBlast+=e.actualDamage;
        if(e.actualDamage)t.shotHits++;
      }
      t.blast+=e.actualDamage;
      t.hits+=e.targets;
      t.spentCharges+=value(e);
      if(e.actualDamage)combat=true;
    }
    armed=0;
    let burning=false;
    for(const u of s.units) {
      if(!u.line && d(u).damage)armed|=1<<u.side;
      if(u.burnUntil>s.time)burning=true;
    }
    if(line && s.teams[enemy].line>line)break;
    if((line?!(armed&(1<<side)):armed!==3) && !burning && !s.shots.length)break;
  }
  const duration=round(s.time-start);
  function stats(t) {
    const {id,fielded,charges,contacts,intercepts,blast,shotBlast,hits,spentCharges,launches,launchAt,shotHits}=t;
    const team=s.teams[t.side], st=team.stats;
    const alive=s.units.filter(u=>u.side===t.side && !u.line);
    assert.equal(team.hp,team.maxHp);
    assert.equal(st.supplies+Object.keys(st.skills).length,0);
    assert.equal(contacts+intercepts,t.bombs.filter(u=>u.hp<=0).length);
    const remaining=sum(alive,u=>value(u)*u.hp/u.maxHp);
    const loss=fielded-remaining;
    const explosiveDamage=sum(["sapper","ram","kamikaze"],k=>st.byUnit[k]||0);
    assert(explosiveDamage>=blast);
    return {id,damage:st.damage,remaining,loss,duration,charges,contacts,intercepts,blast,
      shotBlast,shotHits,hits,spentCharges,launches,launchAt,gun:explosiveDamage-blast,
      exhausted:+(charges>0 && contacts+intercepts===charges),noCombat:+!combat,
      killedValue:sum(Object.values(st.dealtValueByUnit),x=>x)};
  }
  const left=stats(A);
  if(line) {
    const fortHP=sum(towers,u=>u.maxHp), damage=fortHP-sum(towers,u=>u.hp);
    return {...left,line,damage,fortHP,breaches:+(s.teams[enemy].line>line),towersLost:towers.filter(u=>u.hp<=0).length};
  }
  const right=stats(B);
  function record(own,foe,player) {
    const netTrade=foe.loss-own.loss;
    return {...own,enemyLoss:foe.loss,netTrade,margin:own.remaining-foe.remaining,
      evenTrades:+(own.exhausted && netTrade>=-1e-6),
      wins:+(armed===(1<<player)),losses:+(armed===(1<<(1-player))),draws:+!armed,unresolved:+(armed===3)};
  }
  return {A:record(left,right,side),B:record(right,left,enemy)};
}

function run({roster,tasks}) {
  return tasks.map(task=>({...task,rows:scenes.flatMap(scene=>
    [0,1].map(side=>trial(roster,task,scene,side)))}));
}
function summarize(rows,roster) {
  const {id}=rows[0], {name,spent,fielded}=roster[id].info;
  const result={id,name,spent,fielded,runs:rows.length};
  const counts=new Set(["wins","losses","draws","unresolved","noCombat","breaches","exhausted","evenTrades"]);
  for(const k of Object.keys(rows[0])) {
    if(k==="id" || k==="launchAt")continue;
    result[k]=counts.has(k)?sum(rows,r=>r[k]):mean(rows,k);
  }
  const sent=rows.filter(r=>r.launchAt!==null);
  result.launchAt=sent.length?mean(sent,"launchAt"):null;
  return result;
}
async function main(){
  const {values:v}=parseArgs({options:{jobs:{type:"string",default:"3"},out:{type:"string"}}});
  const jobs=Number(v.jobs);
  assert(Number.isInteger(jobs) && jobs>=1 && jobs<=3);
  const roster=muster(), ids=Object.keys(roster);
  const tasks=ids.flatMap((a,i)=>ids.slice(i+1).map(b=>({a,b})));
  for(const a of ["rush","spear",...Object.keys(extra)])for(const line of [1,2,3])tasks.push({a,line});
  const chunks=await Promise.all(Array.from({length:jobs},(_,index)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{roster,tasks:tasks.filter((_,i)=>i%jobs===index)}});
    worker.once("message",resolve);
    worker.once("error",reject);
    worker.once("exit",code=>{if(code)reject(Error("worker exit "+code));});
  })));
  const trials=tasks.map((_,i)=>chunks[i%jobs][Math.floor(i/jobs)]);
  const field=trials.filter(t=>t.b);
  const side=(rows,k)=>summarize(rows.map(r=>r[k]),roster);
  const pairs=field.map(({a,b,rows})=>({a,b,A:side(rows,"A"),B:side(rows,"B"),
    scenes:scenes.map(({formation,distance},i)=>{
      const matches=rows.slice(i*2,i*2+2);
      return {formation,distance,A:side(matches,"A"),B:side(matches,"B")};
    })}));
  const summary=ids.map(id=>summarize(field.flatMap(t=>t.a===id?t.rows.map(r=>r.A):
    t.b===id?t.rows.map(r=>r.B):[]),roster));
  for(const t of summary)assert.equal(t.wins+t.losses+t.draws+t.unresolved,t.runs);
  const forts=trials.filter(t=>t.line).map(t=>summarize(t.rows,roster));
  const settings={fps,seed,saving,windowSeconds,budget,seconds,scenes,mirrored:true,queue:Sim.MAX_QUEUE,
    pairs:pairs.length,runs:sum(pairs,p=>p.A.runs),fortRuns:sum(forts,f=>f.runs),
    notes:[
      "Each plan pays for its own real queue. Only finished units fight. Field tests exclude starting units, towers, supplies and skills.",
      "Only escort and instant start with charges behind the tanks. Escort releases on tank fire, damage or loss, or after seven seconds. All other teams charge immediately.",
      "Wins require eliminating armed opponents. Armed survivors on both sides count as unresolved, neither as draws. Returning aircraft count.",
      "Loss = fielded cost minus health-weighted surviving value. Self-detonation is a full loss. Net trade = enemy loss minus own loss. Margin = own minus enemy surviving value.",
      "Counts are wins, losses, draws, unresolved, noCombat, exhausted, evenTrades and breaches. Other outcome metrics are per-battle means. Contacts count individual explosions. Exhausted means all charges spent. Even trades count exhausted runs with nonnegative net trade.",
      "Fort trials face the actual line battery without a garrison after scouting. Damage counts HP lost on that battery, breaches count all its guns destroyed."
    ]};
  const result={settings,plans:ids.map(id=>roster[id].info),summary,pairs,forts};
  if(v.out) {
    fs.mkdirSync(path.dirname(v.out),{recursive:true});
    fs.writeFileSync(v.out,JSON.stringify(result));
  }
  console.log(settings.runs,"field,",settings.fortRuns,"fort");
  console.table(summary.map(({id,fielded,wins,losses,draws,unresolved,damage,netTrade,charges,launches,contacts,blast,exhausted,evenTrades})=>
    ({id,fielded,wins,losses,draws,unresolved,damage,netTrade,charges,launches,contacts,blast,exhausted,evenTrades})));
}
if(!isMainThread)parentPort.postMessage(run(workerData));
else main().catch(e=>{console.error(e);process.exitCode=1;});
