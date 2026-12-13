const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const sources=[...fs.readFileSync(path.join(root,"index.html"),"utf8").matchAll(/<script src="([^"]+)"/g)]
  .map(m=>fs.readFileSync(path.join(root,m[1]),"utf8"))
  .map(s=>s.includes("const Art =")?"const Art={colors:['red']};":s.includes("const Sound =")?"const Sound={effect(){},wake(){},music(){}};":s);
function pilot(seed){
  let state=seed;
  const math=Object.create(Math);
  math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const elements=new Map();
  const element=()=>({append(){},replaceChildren(){},firstChild:{focus(){}},addEventListener(){},getContext(){return {}}});
  const document={getElementById(id){if(!elements.has(id))elements.set(id,element());return elements.get(id);},
    addEventListener(){},createElement:element,querySelectorAll(){return [];}};
  return simulate(document,{addEventListener(){}},()=>{},math,seed);
}
// Sample a solo pilot that aims at bosses, seeks nearby supplies, and periodically
// chooses the least exposed of nine movement directions over a short horizon.
function flyTrial(seed){
  keyboardCount=1;selectedFrames[0]=seed%3;start();
  const p=players[0],dt=1/30;
  for(let tick=0;tick<30*1800;tick++){
    if(mode==="reward"){
      const priorities=["lanes","power","rate","hull","speed"];
      const best=offers.reduce((a,b)=>priorities.indexOf(a.key)<priorities.indexOf(b.key)?a:b);
      selectUpgrade(offers.indexOf(best));
    }
    if(mode!=="play")return {stage:level+1,won:mode==="win",seconds:Math.round(battleSeconds)};
    if(tick%5===0){
      const foe=enemies.find(e=>e.boss)||enemies.reduce((a,b)=>!a||Math.abs(b.x-p.x)<Math.abs(a.x-p.x)?b:a,null);
      const loot=drops.find(d=>d.y>190&&near(d,p,220));
      const aim=loot||{x:foe?.x??450,y:450};
      let bestCost=Infinity,chosen=[];
      for(const [dx,kx] of [[-1,"KeyA"],[0,""],[1,"KeyD"]])for(const [dy,ky] of [[-1,"KeyW"],[0,""],[1,"KeyS"]]){
        const speed=frames[p.frame].speed/(Math.hypot(dx,dy)||1);
        let cost=0;
        for(const t of [.16,.32,.48]){
          const x=clamp(p.x+dx*speed*t,20,880),y=clamp(p.y+dy*speed*t,35,510);
          cost+=Math.abs(aim.x-x)*.8+Math.abs(aim.y-y)*.5;
          for(const b of hazards){
            const dist=Math.hypot(x-b.x-(b.vx||0)*t,y-b.y-(b.vy||0)*t);
            if(dist<40)cost+=(40-dist)*15;
          }
        }
        if(cost<bestCost){bestCost=cost;chosen=[kx,ky];}
      }
      keys.clear();for(const k of chosen)if(k)keys.add(k);
      if(foe&&p.signatureCd<=0&&near(foe,p,450))keys.add("KeyH");
    }
    update(dt,[]);
  }
  throw Error("trial exceeded 30 minutes");
}
const simulate=new Function("document","window","requestAnimationFrame","Math","seed",sources.join("\n")+"\nreturn ("+flyTrial.toString()+")(seed)");
const count=Number(process.argv[2]||30);
let wins=0;
for(let i=1;i<=count;i++){const r=pilot(i);wins+=Number(r.won);console.log(i,r.stage,r.won,r.seconds);}
console.log(wins+"/"+count+" clears");
