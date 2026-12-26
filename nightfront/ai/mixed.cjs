"use strict";
// Offline PC experiment. Use the same player policies as the balance suite.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {mutate}=require("./train.cjs");
const {createPlayer}=require("../tests/ai-benchmark.cjs");
const {play}=require("../tests/assist-pressure.cjs");
const {Sim,Commander}=globalThis;
const read=file=>JSON.parse(fs.readFileSync(file,"utf8"));
function save(file,value){
  fs.writeFileSync(file+".tmp",JSON.stringify(value)+"\n");
  fs.renameSync(file+".tmp",file);
}
function schedule(seed,assist=1500,plan="combined"){
  return [["self",seed,0],["self",seed,1],["elite",seed+1,0],["nightmare",seed+2,0],
    [String(assist),seed+3,1],[plan,seed+4,1]];
}
function match(model,parent,[kind,seed,side],controller){
  const self=kind==="self",ai=kind==="elite"||kind==="nightmare";
  const clocks=[{},{}];
  const turn=(s,i,m)=>controller && m===model?controller(s,i,clocks[i],m):Commander.turn(s,i,clocks[i],x=>Commander.infer(m,x));
  let s;
  if(kind==="1500" || kind==="810")s=play(1,+kind,seed,model,controller).state;
  else{
    s=Sim.create({seed,ai,difficulty:kind==="elite"?3:4});
    const policy=!self && !ai && createPlayer(Sim,kind,seed);
    while(s.winner===null && s.time<1800){
      if(self){
        turn(s,0,side===0?model:parent);
        turn(s,1,side===1?model:parent);
      }else{
        if(policy){
          const action=policy.decide(Sim.playerView(s,0));
          if(action){
            const error=Sim.command(s,0,action);
            if(error)throw Error(JSON.stringify({kind,seed,action,error}));
          }
        }
        turn(s,side,model);
      }
      Sim.step(s,1);
    }
  }
  const a=s.teams[side],b=s.teams[1-side];
  const result=s.winner===side?1:s.winner===1-side?-1:0;
  // Bounded tiebreakers for front-line progress, faster wins and longer resistance.
  const progress=t=>t.hp/t.maxHp-(t.line-1);
  const margin=(progress(a)-progress(b))/4;
  return {kind,seed,side,result,timeout:s.winner===null,seconds:Math.round(s.time),
    hp:[a.hp,b.hp],lines:[a.line,b.line],score:result+.04*margin+.01*result*(1-s.time/1800)};
}
function rate(games){
  if(games.length!==6)throw Error("Incomplete evaluation");
  const groups=[0,2,4].map(i=>games.slice(i,i+2));
  const wins=groups.map(g=>g.filter(x=>x.result===1).length);
  const score=groups.reduce((sum,g,i)=>sum+[.4,.3,.3][i]*(g[0].score+g[1].score)/2,0);
  return {wins,score:+score.toFixed(7)};
}
function choose(rows){
  const base=rows[0];
  return rows.reduce((best,row)=>row.score>best.score &&
    row.wins[1]>=base.wins[1] && row.wins[2]>=base.wins[2]?row:best,base);
}
function main(dir,action,number,batch){
  os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
  const file=n=>path.join(dir,n+".json");
  if(action==="init"){
    if(fs.existsSync(file("setup")))throw Error("Use a fresh directory");
    const parent=Commander.validate(read(number));
    fs.mkdirSync(dir,{recursive:true});
    const seed=+batch;
    if(!Number.isInteger(seed)||seed<=0||seed>0x7ffffff0)throw Error("Bad seed");
    const tasks=schedule(seed,seed%2?810:1500);
    save(file("setup"),{parent,tasks});
    return;
  }
  const {parent,tasks}=read(file("setup"));
  const id=+number;
  if(!Number.isInteger(id)||id<0)throw Error("Bad candidate number");
  function candidate(i){
    if(i===0)return parent;
    const generation=parent.generation+i;
    const seed=(parent.seed+generation*7919)>>>0;
    return {...mutate(parent,seed,true),generation,name:"Mix-"+generation};
  }
  if(action==="pair" || action==="validate"){
    const start=2*Number(batch);
    if(![0,2,4].includes(start))throw Error("Bad batch");
    const validation=action==="validate";
    const model=validation && id!==0?read(file("model")):candidate(id);
    const list=validation?schedule(tasks[0][1]+10000000,tasks[4][0]==="810"?1500:810,"fallback"):tasks;
    const out=file(action+"-"+id+"-"+batch);
    if(fs.existsSync(out))return;
    const results=list.slice(start,start+2).map(task=>match(model,parent,task));
    save(out,results);
    console.log(model.name,results.map(g=>g.kind+" "+g.result+" ("+g.seconds+"s)").join(", "),Math.round(process.memoryUsage().rss/1048576)+" MiB");
  }else if(action==="select"){
    const rows=Array.from({length:id+1},(_,i)=>{
      const games=[0,1,2].flatMap(k=>read(file("pair-"+i+"-"+k)));
      return {id:i,name:candidate(i).name,...rate(games)};
    });
    const winner=choose(rows);
    save(file("ranking"),rows);
    save(file("model"),{...candidate(winner.id),generation:parent.generation+id});
    console.table(rows);
    console.log("Selected",winner.name);
  }else throw Error("Unknown command");
}
if(require.main===module)main(...process.argv.slice(2));
module.exports={schedule,rate,choose,match};
