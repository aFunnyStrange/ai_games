"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
require("./train.cjs");
const field=require("./field.cjs");
const {Sim,Commander:C}=globalThis;
const read=f=>JSON.parse(fs.readFileSync(f,"utf8"));
function write(file,obj){
  fs.writeFileSync(file+".tmp",JSON.stringify(obj)+"\n");
  fs.renameSync(file+".tmp",file);
}
function shift(model,name,deltas){
  const weights=model.weights.slice();
  deltas.forEach((delta,i)=>{
    const j=C.size-(C.outputs-i)*(C.hidden+1);
    weights[j]=Math.round(Math.max(-8,Math.min(8,weights[j]+delta))*1e4)/1e4;
  });
  return C.validate({...model,name,weights});
}
function game(m,seed){
  const s=Sim.create({seed,difficulty:4}),clock={},history=[];
  while(s.winner===null&&s.time<1800){
    if(m.policy)field.turn(s,0,clock,m);
    else C.turn(s,0,clock,x=>C.infer(m,x));
    Sim.step(s,1);
    if(s.time%60===0)history.push([s.time,...s.teams.map(t=>[t.income,Sim.armyCount(s,t.side),t.line,t.gold])]);
  }
  const teams=s.teams.map(t=>({hp:t.hp,line:t.line,army:Sim.armyCount(s,t.side),peak:t.stats.peakArmy,
    income:t.income,damage:Math.round(t.stats.damage),orders:t.stats.orders,skills:t.stats.skills}));
  return {name:m.name,seed,win:s.winner===0,winner:s.winner,seconds:Math.round(s.time),teams,history};
}
function run(dir,name,seeds){
  const model=read(path.join(dir,name+".json"));
  if(!model.policy)C.validate(model);
  for(const seed of seeds){
    const file=path.join(dir,name+"-"+seed+".json");
    if(fs.existsSync(file))continue;
    const r=game(model,seed);
    write(file,r);
    console.log(name,seed,r.win?"win":"nonwin",r.seconds,"s",r.teams.map(t=>t.peak).join("/"),Math.round(process.memoryUsage().rss/1048576)+"MiB");
  }
}
if(require.main===module){
  os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [dir,action,...args]=process.argv.slice(2);
  if(action==="init"){
    fs.mkdirSync(dir,{recursive:true});
    const base=C.validate(read(args[0]));
    write(path.join(dir,"base.json"),base);
    // Mutate the nine output biases by role. Keep the observation and executor unchanged.
    const offsets=[
      [2,-2,-1,.6,2,-1,1.7,-2,-2],
      [1,-2,0,1,-1,0,3,-2,-2],
      [1,0,-1,1,2,0,1.2,2,-1],
      [2,-2,-2,2,3,-1,0,-1,2],
      [2,0,0,0,-.5,2,2,1,-2],
      [1,-2,1,1,0,-.5,1.6,-1,2],
    ];
    offsets.forEach((d,i)=>write(path.join(dir,"N"+i+".json"),shift(base,"N"+i,d)));
  }else if(action==="breed"){
    const base=read(path.join(dir,"base.json"));
    const pop=[
      [[3.6,62,5,1,13,155],[3,2.9,0,0, 2.6,1,0,0, 3,2.2,.2,0, 3.1,2,1.9,0, 2.6,.2,.2,1, 2.7,1.4,.1,.4]],
      [[3.2,80,8,1,22,180],[2.7,3,.2,0, 2.9,2,1,0, 3.1,2.6,.2,0, 3.2,2.1,2.4,.2, 2.8,.8,.1,1.9, 3,2.4,1,1]],
      [[4.2,52,3,1,8,95],[2.2,2,0,0, 3,2.7,0,0, 3,2.8,1,1, 3.3,2.9,2.7,0, 2.3,1,1,1, 2.9,2.3,1,1]],
      [[3,94,12,1,12,240],[3,3.2,1,0, 3,1.8,0,0, 3,2,.5,.5, 3.1,2,2,0, 2.6,1,1,1.4, 2.9,2.3,1,1]]
    ];
    pop.forEach(([p,c],i)=>write(path.join(dir,"F"+i+".json"),field.spawn(base,"F"+i,p,c)));
  }else run(dir,action,args.map(Number));
}
module.exports={shift,game};
