"use strict";
// Isolated process only. Change in-memory source for causal probes, never the game files.
const fs=require("node:fs"),vm=require("node:vm"),os=require("node:os");
require("./check-field.cjs");
const field=require("./field.cjs");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const [dir,mode,raw="9351181"]=process.argv.slice(2);
const seed=+raw, m=JSON.parse(fs.readFileSync(dir+"/Pool-1.json"));
function inject(file,changes){
 let source=fs.readFileSync(__dirname+"/../app/src/main/assets/"+file+".js","utf8");
 for(const [from,to] of changes){
   if(!source.includes(from))throw Error(from);
   source=source.replace(from,to);
 }
 vm.runInThisContext(source);
}
const changes=[];
if(mode.includes("grid"))changes.push(["for (const team of s.teams) sweep(s, team);",
 "for(const u of s.units)u.x=Math.round(u.x*1048576)/1048576; for (const team of s.teams) sweep(s, team);"]);
if(mode.includes("step"))changes.push(["Math.abs(dx) > distance;","Math.abs(dx) > distance+1e-8;"],["behind > 680","behind > 680+1e-8"],["Math.floor(x),","Math.floor(x+1e-8),"]);
// Only swap the opening riflemen's stagger inputs. Keep actual IDs and combat order intact.
if(mode.includes("swap"))changes.push(["((u.uid*7)%29)","(((u.id==='rifle' && u.uid<=30 ? u.uid+(u.side?-15:15) : u.uid)*7)%29)"]);
if(mode.includes("inf"))changes.push(["((u.uid*7)%29)","14"]);
if(mode.includes("skill"))inject("tactics",[["sort((a,b) => a.x-b.x)","sort((a,b) => (side?-1:1)*(a.x-b.x))"]]);
if(changes.length)inject("sim",changes);
const s=Sim.create({ai:false,seed}), clocks=[{},{}],first={},trace=[];
const brief=u=>u&&[u.id,u.uid,u.x,u.post,u.moving,u.hp,u.cooldown];
let old=new Map();
while(s.time<300){
 if(s.tick%30===0){
   let side=s.time%2;
   for(const i of [side,1-side])field.turn(s,i,clocks[i],m);
 }
 Sim.step(s,1/30);
 if(s.time%30===0)trace.push([s.time,...s.teams.map(t=>[t.buildEdge,Sim.armyCount(s,t.side),Math.round(t.stats.damage)])]);
 if(!first.death){
   const [l,r]=[0,1].map(side=>s.units.filter(u=>u.side===side));
   if(l.length!==r.length)first.death=[s.time,l.length,r.length];
   if(s.teams[0].buildEdge!==s.teams[1].buildEdge&&!first.edge)first.edge=[s.time,...s.teams.map(t=>t.buildEdge)];
   for(let i=0;i<l.length;i++){
     const a=l[i],b=r[i];if(!b||a.id!==b.id)break;
     for(const [k,test] of [["moving",a.moving!==b.moving],["x",Math.abs(a.x+b.x-Sim.WIDTH)>1e-6],["hp",a.hp!==b.hp],["fire",Math.abs(a.cooldown-b.cooldown)>1e-6]]){
       if(test&&!first[k])first[k]=[s.time,old.get(a.uid),old.get(b.uid),brief(a),brief(b)];
     }
   }
   old=new Map(s.units.map(u=>[u.uid,brief(u)]));
 }
}
console.log(mode,first.x?.[0],first.fire?.[0],first.death,trace.at(-1));
fs.writeFileSync(dir+"/probe_"+mode+"_"+seed+".json",JSON.stringify({mode,seed,first,trace}),{flag:"wx"});
