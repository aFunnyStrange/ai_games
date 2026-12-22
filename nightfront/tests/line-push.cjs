"use strict";

// node tests/line-push.cjs --assets build/release136/baseline --jobs 2
// Independent attempts on each live fortification. Only the earlier lines
// and opening troops are removed. No attacker is teleported into range.
const assert = require("node:assert/strict");
const path = require("node:path");
const {parseArgs} = require("node:util");
const {Worker,isMainThread,workerData,parentPort} = require("node:worker_threads");

const plans = {
  armor: ["主战与天启",{apocalypse:3,tank:11}],
  siege: ["地面攻城",{apocalypse:3,volley:5,howitzer:3}],
  jets: ["空军掠袭",{bomber:10,fighter:7}],
  joint: ["空地协同",{apocalypse:3,tank:3,bomber:5,fighter:2}],
  trio: ["天启三辆",{apocalypse:3}],
};
const defenses = {
  bare:[],reserve:["tank","rocket"],aa:["flakTower"],both:["tank","rocket","flakTower"],
};
const config = {seed:141,save:200,window:135,budget:4000,fps:30};
const start = config.save+config.window;
const round = n=>Math.round(n*10)/10;
const sum = (rows,f)=>rows.reduce((n,u)=>n+f(u),0);
const ids = s=>[...new Set(s.split(","))];
const local = (side,x)=>side ? Sim.WIDTH-x : x;
const count = list=>list.reduce((r,id)=>{r[id]=(r[id]||0)+1;return r;},{});
const moving = u=>Sim.catalog[u.id].speed>0;

function stockpile() {
  const s=Sim.create({ai:false,seed:config.seed});
  assert.ok(!s.sandbox);
  s.units=s.units.filter(u=>u.line);
  s.supplyPlan.nextAt=1e5;
  Sim.updateVision(s);
  Sim.step(s,config.save);
  return s;
}

function train(saved,{side,line,defense,plan}) {
  const s=structuredClone(saved), defender=1-side;
  const team=s.teams[side], enemy=s.teams[defender];
  s.units=s.units.filter(u=>u.side!==defender||u.line>=line);
  enemy.line=s.supplyPlan.lines[defender]=line;
  enemy.buildEdge=Sim.LINES[line-1]+190;
  const towers=s.units.filter(u=>u.side===defender&&u.line===line);
  const rear=Math.min(...towers.map(u=>u.slot));
  for(const id of defenses[defense]){
    const action={type:"buy",id};
    if(!Sim.catalog[id].speed)action.position=rear-90;
    assert.equal(Sim.command(s,defender,action),"");
  }
  const want=plans[plan][1];
  const pending=Object.entries(want).flatMap(([id,n])=>Array(n).fill(id));
  const orders=[];
  let ready=0;
  while(s.time<start){
    while(pending.length && team.queue.length<Sim.MAX_QUEUE){
      const i=pending.findIndex(id=>!Sim.buyCooldown(s,side,id));
      if(i<0 || team.gold<Sim.catalog[pending[i]].cost)break;
      const [id]=pending.splice(i,1);
      assert.ok(team.stats.spent+Sim.catalog[id].cost<=config.budget);
      assert.equal(Sim.command(s,side,{type:"buy",id}),"");
      orders.push({id,paid:round(s.time-config.save)});
    }
    Sim.step(s,.1);
    while(ready<orders.length-team.queue.length) orders[ready++].ready=round(s.time-config.save);
  }
  assert.equal(team.queue.length+enemy.queue.length+pending.length,0,"生产窗口不足 "+plan);
  const army=s.units.filter(u=>u.side===side&&moving(u));
  assert.deepEqual(count(army.map(u=>u.id)),want);
  assert.ok(s.teams.every(t=>!t.stats.damage && !t.stats.supplies));
  const homeEdge=(Math.floor(Sim.LINES[0]/Sim.SCREEN)+1)*Sim.SCREEN;
  assert.ok(army.every(u=>u.holding && local(side,u.x)<homeEdge));
  return {s,towers,army,rear,orders};
}

function assault(saved,task,settings) {
  const {side,line,plan,defense}=task;
  const {s,towers,army,rear,orders}=train(saved,task);
  const team=s.teams[side],enemy=s.teams[1-side];
  const targetHP=sum(towers,u=>u.hp),targetEdge=Sim.WIDTH-rear;
  const lead=Sim.WIDTH-Sim.LINES[line-1];
  const jets=army.filter(u=>Sim.catalog[u.id].flyby);
  const ground=army.filter(u=>!u.y);
  const perJet=settings.spacing>0 && jets.length>0;
  const send=list=>{
    const action={type:"attack"};
    if(list)action.ids=list.map(u=>u.uid);
    assert.equal(Sim.command(s,side,action),"");
  };
  // Ground units use the game's regular attack command. Separate fighters
  // and bombers by order time, without moving them or changing their speed.
  if(!perJet)send();
  else if(ground.length)send(ground);
  let nextJet=0,launchAt=0,firstJet=perJet?null:jets.length?0:null;
  let contact=null,breach=null,crossed=null,front=0,passes=0,sortieCount=0;
  let firstShot=null,firstIncoming=null;
  const rounds={};
  const passState=new Map();
  let breachCost=null,stop="timeout";
  const hp=()=>sum(towers,u=>u.hp);
  const remains=()=>army.filter(u=>u.hp>0);
  const value=()=>sum(remains(),u=>Sim.catalog[u.id].cost*u.hp/u.maxHp);
  const nextLine=()=>s.units.some(u=>u.side===side&&moving(u)&&!u.y&&local(side,u.x)>targetEdge);
  while(s.time<start+settings.seconds && s.winner===null){
    const now=round(s.time-start);
    if(perJet&&nextJet<jets.length&&now>=launchAt){
      // Wait for the ground column to approach the fort before launching
      // close air support. Solo raids instead take off at the start.
      if(nextJet||!ground.length||front>=lead-Sim.SCREEN||!ground.some(u=>u.hp>0)){
        if(!nextJet)firstJet=now;
        send([jets[nextJet++]]);
        launchAt=round(now+settings.spacing);
      }
    }
    const seq=s.seq;
    Sim.step(s,.1);
    const elapsed=round(s.time-start);
    for(const e of s.events){
      if(e.seq<=seq||e.type!=="shot")continue;
      if(e.side!==side){
        firstIncoming??=round(e.time-start);
        continue;
      }
      firstShot??=round(e.time-start);
      rounds[e.id]=(rounds[e.id]||0)+1;
    }
    for(const u of jets) {
      if(u.hp<=0) continue;
      const state=u.holding||u.returning?0:u.passEnd!=null?2:1;
      const old=passState.get(u.uid)||0;
      if(state&&!old)sortieCount++;
      if(state===2&&old!==2)passes++;
      passState.set(u.uid,state);
    }
    for(const u of ground)if(u.hp>0)front=Math.max(front,local(side,u.x));
    if(contact===null && hp()<targetHP)contact=elapsed;
    if(breach===null && enemy.line>line){
      breach=elapsed;
      breachCost=round(value());
    }
    if(breach!==null){
      if(nextLine()){crossed=elapsed;stop="crossed";break;}
      if(!ground.some(u=>u.hp>0)){stop="cleared";break;}
      if(elapsed-breach>=35){stop="cleared";break;}
    }
    if(!remains().length&&!s.shots.length){stop="lost";break;}
    // A breach can schedule a new pickup; this isolated test has none.
    s.supply=null;
  }
  assert.ok(s.time<Sim.OVERTIME);
  assert.ok(s.teams.every(t=>!t.stats.supplies && !Object.keys(t.stats.skills).length));
  assert.equal(hp()===0,breach!==null,"未清空预置塔不得判作破线");
  const roster=Object.entries(plans[plan][1]).map(([id,n])=>Sim.catalog[id].name+" ×"+n).join("，");
  return {...task,name:plans[plan][0],roster,cost:team.stats.spent,defenseCost:enemy.stats.spent,orders,
    ready:orders.at(-1).ready,composition:plans[plan][1],targetHP,towerDamage:targetHP-hp(),
    percent:round((1-hp()/targetHP)*100),down:towers.filter(t=>!t.hp).length,
    towers:towers.map(u=>({id:u.id,hp:u.hp,maxHp:u.maxHp})),contact,breach,crossed,stop,
    elapsed:round(s.time-start),breachCost,remaining:round(value()),survivors:count(remains().map(u=>u.id)),
    firstJet,sortieCount,passes,groundFront:round(front),firstShot,firstIncoming,rounds,
    totalDamage:team.stats.damage,byUnit:team.stats.byUnit,defenseDamage:enemy.stats.damage,
    defenseByUnit:enemy.stats.byUnit};
}

function run({assets,tasks,settings}){
  require(path.join(assets,"tactics.js"));
  require(path.join(assets,"sim.js"));
  assert.ok(start+settings.seconds<Sim.OVERTIME,"试验不能进入加时");
  const saved=stockpile();
  return tasks.map(task=>assault(saved,task,settings));
}

async function main() {
  const {values:v}=parseArgs({options:{
    help:{type:"boolean",short:"h"},json:{type:"boolean"},assets:{type:"string"},
    lines:{type:"string",default:"1,2,3"},plans:{type:"string",default:Object.keys(plans).join(",")},
    defense:{type:"string",default:"bare"},sides:{type:"string",default:"0"},
    jobs:{type:"string",default:"2"},seconds:{type:"string",default:"360"},spacing:{type:"string",default:"0.8"},
  }});
  if(v.help){
    console.log("node tests/line-push.cjs [--assets 资源目录] [--jobs 1..4] [--json]");
    console.log("--lines 1,2,3 --plans armor,siege,jets,joint,trio --sides 0,1");
    console.log("--defense bare,reserve,aa,both  仅预置塔、加主战与火箭班、加高射炮、两者兼有");
    console.log("--spacing 0.8  掠袭机间隔起飞，协同编队等地面进入前线一屏再起飞。0 为全军同时出动。");
    console.log("--seconds 360  出击后的时限。各线独立，统计清塔和地面部队越过最后一座预置塔。");
    return;
  }
  const settings={...config,seconds:Number(v.seconds),spacing:Number(v.spacing)};
  const jobs=Number(v.jobs),assets=path.resolve(v.assets||path.join(__dirname,"../app/src/main/assets"));
  assert.ok(Number.isInteger(jobs)&&jobs>=1&&jobs<=4);
  assert.ok(Number.isInteger(settings.seconds)&&settings.seconds>0);
  assert.ok(settings.spacing>=0&&settings.spacing<=10&&Number.isInteger(settings.spacing*10));
  const tasks=[];
  for(const defense of ids(v.defense))for(const line of ids(v.lines).map(Number))
    for(const plan of ids(v.plans))for(const side of ids(v.sides).map(Number)){
      assert.ok(Object.hasOwn(plans,plan)&&Object.hasOwn(defenses,defense));
      assert.ok([0,1].includes(side)&&[1,2,3].includes(line));
      tasks.push({plan,side,line,defense});
    }
  const shards=Array.from({length:Math.min(jobs,tasks.length)},()=>[]);
  tasks.forEach((task,i)=>shards[i%shards.length].push(task));
  const results=await Promise.all(shards.map(part=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{assets,settings,tasks:part}});
    w.once("message",resolve);
    w.once("error",reject);
    w.once("exit",code=>{if(code)reject(Error("worker exited "+code));});
  })));
  const rows=tasks.map((_,i)=>results[i%shards.length][Math.floor(i/shards.length)]);
  if(v.json)return console.log(JSON.stringify({settings,defenses,rows}));
  console.log("储金 200 秒后限额 4000，生产 135 秒。各线独立，按正常路线行军，无技能、补给或加时。");
  console.log("清塔与越线均从出击起算，掠袭机飞过不记占领。伤害仅统计该线预置塔损失的耐久。");
  const seen=new Set();
  for(const r of rows)if(!seen.has(r.plan)){
    seen.add(r.plan);
    console.log(r.name+" · "+r.cost+" 金 · "+r.ready+" 秒出齐 · "+r.roster);
  }
  console.log("防守\t线\t方\t编队\t成本\t伤害/总耐久\t破坏率\t倒塔\t清塔秒\t越线秒\t末存价值");
  for(const r of rows)console.log([r.defense,r.line,r.side,r.name,r.cost,r.towerDamage+"/"+r.targetHP,
    r.percent+"%",r.down+"/"+r.towers.length,r.breach??"—",r.crossed??"—",r.remaining].join("\t"));
}

if(!isMainThread)parentPort.postMessage(run(workerData));
else main().catch(e=>{console.error(e);process.exitCode=1;});
