"use strict";
// Single-process (1+1) neuroevolution. Each challenger plays both sides.
const fs=require("node:fs"),path=require("node:path");
for(const id of ["tactics","sim","commander"])require("../app/src/main/assets/"+id+".js");
const {Sim,Commander}=globalThis;
function rng(seed){
  let x=seed>>>0||1;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
const round=x=>Math.round(x*10000)/10000;
function initial(seed){
  const random=rng(seed);
  return {format:"nightfront-1",name:"Scout-0",weights:Array.from({length:Commander.size},()=>round((random()-.5)*.72))};
}
function mutate(parent,seed,local=false){
  const random=rng(seed);
  // After a plateau, change only one decision head, preserving the other eight.
  const width=Commander.hidden+1, start=Commander.size-Commander.outputs*width+(seed%Commander.outputs)*width;
  return {...parent,weights:parent.weights.map((w,i)=>{
    if(local && (i<start || i>=start+width))return w;
    return round(Math.max(-4,Math.min(4,w+(random()+random()-1)*(local ? .18 : .45))));
  })};
}
function duel(models,seed,seconds){
  const s=Sim.create({ai:false,seed}),clocks=[{},{}];
  while(s.time<seconds && s.winner===null){
    for(const side of [0,1])Commander.turn(s,side,clocks[side],x=>Commander.infer(models[side],x));
    Sim.step(s,1);
  }
  const [a,b]=s.teams;
  const value=(t,side)=>t.hp/t.maxHp-(t.line-1)+Math.min(t.stats.damage,300000)/600000+
    Sim.armyCount(s,side)/480+t.income/1600;
  const score=(s.winner===0?10:s.winner===1?-10:0)+value(a,0)-value(b,1);
  return {winner:s.winner,seconds:Math.round(s.time),score:round(score),hp:[a.hp,b.hp]};
}
function save(file,obj){
  const tmp=file+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(obj)+"\n");
  fs.renameSync(tmp,file);
}
function train({dir,generations=1,seconds=1500,seed=1717,local=false}){
  if(!Number.isInteger(generations)||generations<1||!Number.isInteger(seconds)||seconds<60||seconds>3600||
    !Number.isSafeInteger(seed))throw Error("Invalid generations, seconds or seed");
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,"model.json");
  let model=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):{...initial(seed),generation:0,seed};
  Commander.validate(model);
  if(!Number.isSafeInteger(model.generation)||!Number.isSafeInteger(model.seed))throw Error("Not a training checkpoint");
  for(let i=0;i<generations;i++){
    const generation=model.generation+1,gameSeed=(model.seed+generation*7919)>>>0;
    const child=mutate(model,gameSeed,local);
    const left=duel([child,model],gameSeed,seconds);
    const right=duel([model,child],gameSeed,seconds);
    const accepted=left.score>right.score;
    model={...(accepted?child:model),generation,name:accepted?"Scout-"+generation:model.name};
    const log={generation,gameSeed,...(local?{head:gameSeed%Commander.outputs}:{}),seconds,left,right,accepted,champion:model.name};
    save(file,model);
    fs.appendFileSync(path.join(dir,"results.jsonl"),JSON.stringify(log)+"\n");
    console.log(JSON.stringify(log));
  }
  return model;
}
if(require.main===module){
  const {values}=require("node:util").parseArgs({options:{local:{type:"boolean"},dir:{type:"string",default:"training"},
    generations:{type:"string",default:"1"},seconds:{type:"string",default:"1500"},seed:{type:"string",default:"1717"}}});
  require("node:os").setPriority(0,require("node:os").constants.priority.PRIORITY_BELOW_NORMAL);
  train({local:values.local,dir:path.resolve(values.dir),generations:+values.generations,seconds:+values.seconds,seed:+values.seed});
}
module.exports={initial,mutate,duel,train};
