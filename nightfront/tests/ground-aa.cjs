"use strict";
// node tests/ground-aa.cjs [--baseline]  (isolate the missile car vs Zeppelin bonus)
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {catalog,training,step}=globalThis.Sim;
const ground=Object.keys(catalog).filter(id=>catalog[id].speed && catalog[id].air && !catalog[id].altitude);
if(process.argv.includes("--baseline"))delete catalog.lancer.zeppelinBonus;
function fight(group,enemy,gap,side){
  const rows=ids=>ids.split("+").map((unit,i)=>{
    const [id,count=1]=unit.split("*");
    return {id,count:+count,x:gap/2+i*60};
  });
  const armies=[rows(group),rows(enemy)];
  const s=training(side?armies.reverse():armies,60);
  let bombs=0,last=0;
  while(s.winner===null){
    step(s,.1);
    for(const e of s.events)if(e.seq>last){
      last=e.seq;
      if(e.type==="shot" && e.id==="zeppelin")bombs++;
    }
  }
  return [s.winner===side?1:s.winner===2?0:-1,bombs];
}
function series(group,enemy="zeppelin",gaps=[420,600,900,1200]){
  const results=gaps.flatMap(g=>[0,1].map(side=>fight(group,enemy,g,side)));
  const wins=results.filter(r=>r[0]===1).length,draw=results.filter(r=>!r[0]).length;
  const bombs=results.map(r=>r[1]);
  return [wins+"/"+draw,Math.min(...bombs),Math.max(...bombs)];
}

const groups=[...ground.flatMap(id=>[id,id+"*2"]),"rifle*7","rocket*3","heavy*3",
  "flak+rocket","flak+heavy","flak+scout","flak+apc","lancer+rocket","coil+rocket",
  "lancer+heavy","tank+flak","tank+flak*2","tank+lancer*2","flak*3","lancer*3"];
const enemies=["drone*3","heli*2","fighter*2","bomber","veil","gunship","airship","kamikaze",
  "fortress","carrier","storm","bastion","tank+zeppelin","zeppelin*2"];
console.log("formation gold zeppelin(W/D,min,max) close(W/D,min,max)",enemies.join(" "));
for(const g of groups){
  const cost=g.split("+").reduce((n,p)=>{const [id,k=1]=p.split("*");return n+catalog[id].cost*k},0);
  console.log(g,cost,...series(g),...series(g,"zeppelin",[200]),...enemies.map(e=>series(g,e,[600,900])[0]));
}
