"use strict";
const fs=require("node:fs"),os=require("node:os"),{validate}=require("./check-field.cjs"),field=require("./field.cjs");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const [dir,raw,mode="normal"]=process.argv.slice(2),seed=+raw;
if(mode==="swap"){
  const src=fs.readFileSync(__dirname+"/../app/src/main/assets/sim.js","utf8");
  const expr="((u.uid*7)%29)";
  if(!src.includes(expr))throw Error("Stagger expression changed");
  require("node:vm").runInThisContext(src.replace(expr,
    "(((u.id==='rifle' && u.uid<=30 ? u.uid+(u.side?-15:15) : u.uid)*7)%29)"));
}
const m=validate(JSON.parse(fs.readFileSync(dir+"/Pool-1.json")));
const s=Sim.create({ai:false,seed}),clocks=[{},{}],first={},history=[];
function check(){
 const rows=[0,1].map(i=>s.units.filter(u=>u.side===i));
 for(let j=0;j<Math.max(...rows.map(r=>r.length));j++){
  const [a,b]=rows.map(r=>r[j]);
  for(const key of ["id","x","hp","cooldown","moving","file","post"]){
   if(first[key])continue;
   const x=a?.[key],y=b?.[key];
   if(x===undefined&&y===undefined)continue;
   if(["post","x"].includes(key)?Math.abs(x+y-Sim.WIDTH)<1e-6:x===y)continue;
   first[key]=[s.time,a?.id,b?.id,a?.uid,b?.uid,x,y];
  }
 }
}
while(s.winner===null&&s.time<1800){
 const i=(Math.floor(s.time)%2)^(mode==="reverse"?1:0);
 for(const side of [i,1-i])field.turn(s,side,clocks[side],m);
 if(s.time<240 && (!first.hp||!first.x)){
  check();for(let n=0;n<30;n++){Sim.step(s,1/30);check()}
 }else Sim.step(s,1);
 if(s.time%60===0)history.push([s.time,...s.teams.map(t=>[t.income,Sim.armyCount(s,t.side),t.line,Math.round(t.stats.damage)])]);
}
const row={seed,mode,winner:s.winner,seconds:s.time,first,history};
console.log(seed,mode,s.winner,s.time,first);
fs.writeFileSync(dir+"/mirror_"+mode+"_"+seed+".json",JSON.stringify(row),{flag:"wx"});
