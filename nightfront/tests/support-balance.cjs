// node tests/support-balance.cjs [assets directory]
const path=require("node:path"),dir=path.resolve(process.argv[2]||"app/src/main/assets");
require(path.join(dir,"tactics.js"));
require(path.join(dir,"sim.js"));
const row=(id,x,count=1)=>({id,x,count});
function match(a,b){
  let wins=0,losses=0,damage=0;
  for(const shift of [0,150,400])for(const side of [0,1]){
    const squads=[a,b].map(team=>team.map(r=>({...r,x:r.x+shift})));
    const s=Sim.training(side?squads.reverse():squads,60);
    Sim.step(s,60);
    wins+=+(s.winner===side);losses+=+(s.winner===1-side);
    damage+=s.teams[side].stats.damage;
  }
  console.log(a.map(r=>r.count+r.id).join("+"),b.map(r=>r.count+r.id).join("+"),wins,losses,6-wins-losses,Math.round(damage/6));
}
for(const id of ["carrier","zeppelin","psychic","engineer","maus","veil"])if(Sim.catalog[id]){
  for(const foe of ["rifle","tank","apocalypse","flak","sam","fighter","heavy","airship","hunter"])
    match([row(id,160)],[row(foe,160)]);
}
for(const id of ["carrier","zeppelin","psychic","engineer","maus","veil"])if(Sim.catalog[id]){
  const n=Math.max(1,Math.round(600/Sim.catalog[id].cost));
  const team=id==="maus"?[row(id,100),row("tank",200,2)]:[row("tank",100,2),row(id,270,n)];
  for(const enemy of [[row("tank",100,3),row("flak",300,2)],[row("heavy",100,3),row("rocket",200,3),row("hunter",300)],[row("behemoth",100),row("fighter",220),row("airship",290)]])match(team,enemy);
}

for(const id of ["carrier","zeppelin","veil"])if(Sim.catalog[id]){
  for(const aa of ["sam","flakTower","flak","bastion"])match([row(id,290)],[row(aa,160,aa==="bastion"?1:2)]);
}
for(const foe of ["hunter","rocket","tank"])if(Sim.catalog.maus)match([row("maus",160)],[row(foe,160,foe==="tank"?2:3)]);

if(Sim.catalog.carrier.droneCap===10){
  // Fixed six-slot carrier allocation. The two-slot alternative also
  // requires paying for a third hull. This is a capacity test, not equal gold.
  for(const n of [2,3])for(const aa of ["flak","bastion","heavy","sam"]){
    match([row("carrier",250,n)],[row(aa,180,aa==="bastion"?1:2),row("tank",100)]);
  }
}
