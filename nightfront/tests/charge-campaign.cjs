"use strict";

// Full-map counterpart to charge-benchmark. As in ai-ladder, the scripted
// player gets one tap a second and only sees Sim.playerView. No free spawns,
// injected income, shortened cooldowns, sandbox combat or forced AI doctrine.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { parseArgs } = require("node:util");
const { Worker, isMainThread, workerData, parentPort } = require("node:worker_threads");

const plans = {
  ground: ["sapper","ram"],
  swarm: ["sapper","ram","kamikaze"],
  escort: ["tank","sapper","ram","kamikaze","tank"],
  balanced: ["tank","rocket","heavy","flak","howitzer","fighter","behemoth","mortarCrew","bomber","hunter","gunship","volley"],
  steel: ["behemoth","fortress","apocalypse","carrier","prismTank","bastion","lancer","storm"]
};
const opening = ["mine","factory","mine","mine","factory","mine"];
const economy = { mines:18, factories:10, interval:6 };
const round = x => Math.round(x*100)/100;
const total = numbers => numbers.reduce((a,b)=>a+b,0);
const sum = map => round(total(Object.values(map)));

function player(plan) {
  const rotation=plans[plan], cards=Sim.catalog, escort=plan==="escort";
  const orders={main:0,raid:0,charge:0,groups:0,withCover:0,following:0};
  let first=0, cursor=0, nextSite=0, nextMain=24, nextRaid=24, nextSkill=0, lastRush=0;
  function decide(s) {
    const team=s.teams[0], time=s.time;
    const own=s.units.filter(u=>u.side===0), enemy=s.units.filter(u=>u.side===1);
    const buy=id=>Sim.reason(s,0,id) ? null : {type:"buy",id};
    if (first<opening.length) {
      const order=buy(opening[first]);
      if (order) {first++;nextSite=time+economy.interval;}
      return order;
    }
    const ready=Sim.chargeStatus(s,0);
    const tanks=own.filter(u=>u.id==="tank");
    const cover=tanks.some(u=>Sim.coverActive(s,u));
    const fighting=tanks.some(u=>enemy.some(v=>!v.y && Math.abs(v.x-u.x)<cards.tank.range+55));
    // Send columns on the actual main-wave command so ground charges can
    // attach to their tanks. Never release a parked jet via a selected attack.
    const regular=own.some(u=>cards[u.id].speed && !cards[u.id].suicide && !cards[u.id].flyby &&
      !u.returning && (u.holding || u.guard || u.destination!=null || u.counterUid));
    if (time>=nextMain && (regular || (escort && ready.canJoin))) {
      nextMain=time+8;
      orders.main++;
      return {type:"attack",wave:"main"};
    }
    const rush=escort && tanks.length ? cover || (fighting && ready.following>0) || time-lastRush>=27 :
      (ready.count>=2 && time-lastRush>=7) || time-lastRush>=14;
    if (ready.count && rush) {
      lastRush=time;
      orders.charge++;
      orders.groups+=ready.count;
      orders.following+=ready.following;
      if (cover) orders.withCover++;
      return {type:"charge"};
    }
    if (time>=nextRaid && Sim.raidReady(s,0).length) {
      nextRaid=time+7;
      orders.raid++;
      return {type:"attack",wave:"raid"};
    }
    // Same support policy across all rosters. No Airdrop to add extra troops.
    if (time>=nextSkill && team.energy>=40 && enemy.length) {
      for (const [id,min] of [["emp",3],["shield",300],["repair",260]]) {
        if (Tactics.reason(s,0,id)) continue;
        const {position,restored}=Tactics.plan(s,0,id);
        if (restored>=min && Number.isFinite(position) && !Tactics.reason(s,0,id,position)) {
          nextSkill=time+6;
          return {type:"skill",id,position};
        }
      }
    }
    if (team.queue.length>=3) return;
    if (time>=nextSite && time<Sim.OVERTIME-25) {
      const count=id=>total([...own,...team.queue].map(u=>u.id===id ? u.stacks||1 : 0));
      const mines=count("mine"), factories=count("factory");
      const id=factories<economy.factories && (mines>=factories*2+1 || mines>=economy.mines)
        ? "factory" : mines<economy.mines ? "mine" : null;
      if (id) {
        const order=buy(id);
        if (order) nextSite=time+economy.interval;
        if (order || team.gold<cards[id].cost) return order;
      }
    }
    for (let i=0;i<rotation.length;i++) {
      const id=rotation[(cursor+i)%rotation.length];
      if (Sim.buyCooldown(s,0,id)) continue;
      const order=buy(id);
      if (order) cursor=(cursor+i+1)%rotation.length;
      return order;
    }
  }
  return {decide,orders};
}

function totals(team,blasts) {
  const units={};
  for (const [id,count] of Object.entries(team.orders)) {
    const d=Sim.catalog[id];
    if (!d.speed) continue;
    const spent=count*d.cost, damage=team.byUnit[id]||0;
    units[id]={count,spent,damage,damagePerGold:round(damage/spent),
      losses:team.lossesByUnit[id]||0,lostValue:round(team.lostValueByUnit[id]||0),
      killedValue:round(team.dealtValueByUnit[id]||0)};
  }
  const charge=Object.keys(units).filter(id=>Sim.catalog[id].suicide);
  const chargeGold=total(charge.map(id=>units[id].spent));
  const chargeDamage=total(charge.map(id=>units[id].damage));
  const armyGold=total(Object.values(units).map(u=>u.spent));
  return {hp:team.hp,linesLost:team.line-1,gold:team.gold,income:team.income,earned:team.earned,spent:team.spent,
    armyGold,chargeGold,chargeDamage,chargeDamagePerGold:chargeGold?round(chargeDamage/chargeGold):null,
    damage:team.damage,kills:team.kills,losses:team.losses,lostValue:sum(team.lostValueByUnit),
    killedValue:sum(team.dealtValueByUnit),supplies:team.supplies,peakArmy:team.peakArmy,skills:team.skills,
    orders:team.orders,units,blasts};
}

function run({plan,level,seed,seconds}) {
  const s=Sim.create({ai:true,difficulty:level,seed}), policy=player(plan);
  const breakthroughs=[], last=[1,1], blasts=[{},{}];
  while (s.winner===null && s.time<seconds) {
    const action=policy.decide(Sim.playerView(s,0));
    if (action) {
      const error=Sim.command(s,0,action);
      if (error) throw Error(JSON.stringify({plan,level,seed,time:s.time,action,error}));
    }
    const previous=s.seq;
    Sim.step(s,1); // All internal ticks, death records retained for 1.5s.
    for (const event of s.events) {
      if (event.seq<=previous || event.type!=="death" || !event.charge) continue;
      const e=blasts[event.side][event.id]??={contact:0,shot:0,zero:0,damage:0,targets:0};
      e[event.charge]++;
      e.damage+=event.actualDamage;
      e.targets+=event.targets;
      if (!event.actualDamage) e.zero++;
    }
    for (const t of s.teams) while (last[t.side]<t.line)
      breakthroughs.push([round(s.time),t.side,last[t.side]++]);
  }
  const report=Sim.report(s);
  const telemetry=report.history.filter(p=>p.time%60===0 || p.time===s.time);
  for (const [side,byId] of blasts.entries()) for (const [id,b] of Object.entries(byId)) {
    if (b.contact+b.shot!==report.teams[side].lossesByUnit[id]) throw Error("Missing blast events for "+id);
  }
  return {plan,level,seed,result:s.winner===null?"timeout":["win","loss","draw"][s.winner],
    duration:round(s.time),orders:policy.orders,breakthroughs,teams:report.teams.map((t,i)=>totals(t,blasts[i])),telemetry};
}

function summary(rows) {
  const results={};
  for (const plan of new Set(rows.map(r=>r.plan))) {
    const matches=rows.filter(r=>r.plan===plan), done=matches.filter(r=>r.result!=="timeout");
    const groups=matches.map(r=>r.teams[0]);
    const chargeGold=total(groups.map(t=>t.chargeGold)), damage=total(groups.map(t=>t.chargeDamage));
    results[plan]={...Object.fromEntries(["win","loss","draw","timeout"].map(outcome=>[outcome,matches.filter(r=>r.result===outcome).length])),
      meanSeconds:done.length?round(total(done.map(r=>r.duration))/done.length):null,
      tookFirstLine:matches.filter(r=>r.teams[1].linesLost>0).length,
      chargeGold,chargeDamage:damage,chargeDamagePerGold:chargeGold?round(damage/chargeGold):null};
  }
  return results;
}

async function main() {
  const {values:a}=parseArgs({options:{
    levels:{type:"string",default:"1,2,4,0,3"},seeds:{type:"string",default:"2654435769"},
    plans:{type:"string",default:Object.keys(plans).join(",")},seconds:{type:"string",default:"1800"},
    jobs:{type:"string",default:"4"},output:{type:"string"},read:{type:"string"},
    assets:{type:"string",default:path.join(__dirname,"../app/src/main/assets")}
  }});
  if(a.read) return console.table(summary(JSON.parse(fs.readFileSync(a.read,"utf8")).rows));
  function number(x,min,max) {
    if(!/^\d+$/.test(x) || +x<min || +x>max) throw Error("Invalid number "+x);
    return +x;
  }
  const unique=x=>[...new Set(x.split(","))];
  const seeds=unique(a.seeds).map(x=>number(x,0,0xffffffff)), levels=unique(a.levels).map(x=>number(x,0,4));
  const selected=unique(a.plans),seconds=number(a.seconds,1,3600),jobs=number(a.jobs,1,4);
  for(const id of selected) if(!Object.hasOwn(plans,id)) throw Error("Unknown plan "+id);
  const tasks=seeds.flatMap(seed=>levels.flatMap(level=>selected.map(plan=>({plan,seed,level,seconds}))));
  // Pin one in-memory copy for the entire matrix even during local development.
  const files=["tactics.js","sim.js"].map(name=>({name,src:fs.readFileSync(path.join(a.assets,name),"utf8")}));
  const hashes=Object.fromEntries(files.map(f=>[f.name,createHash("sha256").update(f.src).digest("hex")]));
  const rows=[], start=Date.now(), count=tasks.length;
  function save() {
    if(!a.output)return;
    fs.mkdirSync(path.dirname(a.output),{recursive:true});
    const data={hashes,seeds,levels,seconds,plans,selected,opening,economy,completed:rows.length,total:count,
      notes:["teams[0] scripted, teams[1] AI. Breakthroughs = [second, losing side, fixed line].",
        "Paid purchases include unfinished orders. Initial tank and two riflemen are free. Unit damage includes free units of that type.",
        "Blast damage excludes strafing. Charge damage includes strafing. Units are ordered in squads, casualties counted per body."],
      summary:summary(rows),rows};
    fs.writeFileSync(a.output,JSON.stringify(data));
  }
  await Promise.all(Array.from({length:Math.min(jobs,count)},()=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:files});
    w.on("message",row=>{
      rows.push(row);
      rows.sort((a,b)=>a.level-b.level || selected.indexOf(a.plan)-selected.indexOf(b.plan) || a.seed-b.seed);
      console.log(rows.length+"/"+count,round((Date.now()-start)/1000)+"s",row.plan,row.level,row.seed,row.result,row.duration);
      save();
      if(tasks.length)w.postMessage(tasks.shift());else w.postMessage(null);
    });
    w.once("error",reject);
    w.once("exit",code=>code?reject(Error("Worker exited "+code)):resolve());
    w.postMessage(tasks.shift());
  })));
  console.table(summary(rows));
}
if(!isMainThread) {
  for(const f of workerData)vm.runInThisContext(f.src,{filename:f.name});
  parentPort.on("message",task=>task?parentPort.postMessage(run(task)):parentPort.close());
} else main().catch(error=>{console.error(error);process.exit(1);});
