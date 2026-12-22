"use strict";

// Same opponent, seed, command cadence and time limit for every commander.
const path = require("node:path");
const fs = require("node:fs");
const { parseArgs } = require("node:util");
const { Worker } = require("node:worker_threads");
const { availableParallelism } = require("node:os");
const { values: args } = parseArgs({options:{
  levels:{type:"string",default:"0,1,2,3,4"}, plans:{type:"string",default:"casual,assault,airarmor,combined,expansion,random,fallback"},
  seeds:{type:"string",default:"2654435769,1013904242"}, seconds:{type:"string",default:"1800"},
  jobs:{type:"string",default:String(Math.min(8,availableParallelism()))},
  assets:{type:"string",default:path.join(__dirname,"../app/src/main/assets")},
  output:{type:"string"}, read:{type:"string"},
}});
const numbers = (value,lo,hi) => [...new Set(value.split(",").map(n=>{
  if (!/^\d+$/.test(n) || Number(n)<lo || Number(n)>hi) throw Error("Invalid value "+n);
  return Number(n);
}))];
const levels=numbers(args.levels,0,4), seeds=numbers(args.seeds,0,0xffffffff);
const scalar=(value,min,max)=>{
  if(value.includes(",")) throw Error("Expected one number: "+value);
  return numbers(value,min,max)[0];
};
const seconds=scalar(args.seconds,120,3600), jobs=scalar(args.jobs,1,32);
const plans=[...new Set(args.plans.split(","))];
const known = ["casual","assault","airarmor","combined","expansion","random","fallback",...Object.keys(require("./ai-benchmark.cjs").plans)];
for(const id of plans) if(!known.includes(id)) throw Error("未知玩家脚本 "+id);
const assets=path.resolve(args.assets);
const worker=path.join(__dirname,"ai-benchmark.cjs");

async function simulate(){
  const tasks=seeds.flatMap(seed=>plans.flatMap(plan=>levels.map(level=>({seed,plan,level,seconds}))));
  const lanes=Array.from({length:Math.min(jobs,tasks.length)},()=>[]);
  tasks.forEach((task,i)=>lanes[i%lanes.length].push(task));
  const runs=await Promise.all(lanes.map(tasks=>new Promise((resolve,reject)=>{
    const w=new Worker(worker,{workerData:{tasks,assets}});
    w.once("error",reject);
    w.once("message",resolve);
    w.once("exit",code=>{if(code)reject(Error("Worker exited "+code));});
  })));
  const rows=runs.flat().sort((a,b)=>a.level-b.level||a.plan.localeCompare(b.plan)||a.seed-b.seed);
  if(args.output) {
    fs.mkdirSync(path.dirname(args.output),{recursive:true});
    fs.writeFileSync(args.output,JSON.stringify(rows));
  }
  return rows;
}

function report(rows){
  const plans=[...new Set(rows.map(r=>r.plan))];
  const average=list=>list.length?Math.round(list.reduce((a,b)=>a+b,0)/list.length):"-";
  const counts=group=>["win","loss","draw","timeout"].map(k=>group.filter(r=>r.result===k).length).join("/");
  console.log("玩家胜/负/平/未决，时长只计已结束对局，破线按最先失守的一方统计。");
  console.log(["难度",...plans,"合计","均时(秒)","玩家先破线","电脑先破线","平均首次破线(秒)","电脑180秒收入"].join("\t"));
  for(const level of [...new Set(rows.map(r=>r.level))].sort()){
    const g=rows.filter(r=>r.level===level);
    const first=g.flatMap(r=>r.breakthroughs.slice(0,1));
    console.log([level,...plans.map(plan=>counts(g.filter(r=>r.plan===plan))),counts(g),
      average(g.filter(r=>r.result!=="timeout").map(r=>r.duration)),
      first.filter(x=>x[1]===1).length,first.filter(x=>x[1]===0).length,
      average(first.map(x=>x[0])),average(g.flatMap(r=>r.telemetry.filter(t=>t.time===180).map(t=>t.income[1])))].join("\t"));
  }
}
const run=args.read?Promise.resolve(JSON.parse(fs.readFileSync(args.read,"utf8"))):simulate();
run.then(report).catch(e=>{console.error(e);process.exitCode=1;});
