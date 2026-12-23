// node tests/frontier-balance.cjs [number of seeds]
const {createPlayer}=require("./ai-benchmark.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
function trial(plan){
  const s=Sim.create(Sim.scenario("trial"));
  const queue=plan.slice();
  while(s.winner===null){
    const id=queue[0];
    if(id && !Sim.command(s,0,{type:"buy",id,...(!Sim.catalog[id].speed?{position:650+queue.length*70}:{})}))queue.shift();
    Sim.step(s,1);
  }
  console.log("trial",plan[0]||"idle",s.time,s.teams[0].hp,s.teams[0].stats.spent);
}
function battle(mode,level,seed,plan){
  const s=Sim.create({...Sim.scenario(mode),difficulty:level,seed});
  let player=createPlayer(Sim,plan,seed),round=0;
  const firstHit=[null,null];
  while(s.winner===null && Sim.elapsed(s)<1000){
    if(s.first && !round){round=1;player=createPlayer(Sim,plan,seed);}
    const a=player.decide(Sim.playerView(s,0));
    if(a)Sim.command(s,0,a);
    Sim.step(s,1);
    if(mode==="swap" && s.units.some(u=>u.line && u.hp<u.maxHp))firstHit[round]??=Math.round(s.time);
  }
  console.log(mode,level,seed,plan,s.winner,Sim.elapsed(s).toFixed(1),s.first?[s.first,s.second].map((a,i)=>[firstHit[i],a.seconds.toFixed(1),a.breach,a.lines,a.damage.toFixed(2),a.base.toFixed(2)]):[s.rescued,s.lost]);
}
function range(){
  const units=(...items)=>items.map(([id,x,count=1])=>({id,x,count}));
  for(const foe of ["tank","mortar","volley","tower","howitzer"]){
    const attackers=units([foe,130,2],["scout",100]);
    for(const id of ["engineer","rifle","interceptor","cannon","listener","apc"]){
      const defenders=units(["tank",110,2],[id,id==="listener" || id==="interceptor"?160:105,id==="rifle"?3:1]);
      let damage=0,blocks=0,echo=0,saved=0;
      for(const side of [0,1]){
        const s=Sim.training(side?[attackers,defenders]:[defenders,attackers],30);
        const tanks=s.units.filter(u=>u.side===side && u.id==="tank");
        const extra=s.units.find(u=>u.side===side && u.id===id);
        if(id==="listener")extra.guard=true;
        Sim.step(s,10);
        damage+=s.teams[side].stats.damage;
        saved+=tanks.reduce((n,u)=>n+Math.max(0,u.hp),0);
        blocks+=extra.blocks||0;
        echo+=Number(!!s.teams[side].echo);
      }
      console.log(foe,id,Sim.rangeCost(defenders).cost,damage/2,saved/2,blocks/2,echo/2);
    }
  }
}
if(process.argv[2]==="range")range();
else if(!process.argv[2]){
  for(const p of [[],["rail","battery","antitank","prism","jammer","rail","battery","antitank","prism"],["rail","battery","apocalypse","hunter","rocket","tank","battery","rail","hunter"],Array(10).fill("cannon"),["apocalypse","tank","howitzer","rocket","behemoth","engineer","hunter","prismTank","tank"],Array(8).fill("tank")])trial(p);
}else{
  for(let i=0;i<Number(process.argv[2]);i++)for(const mode of (process.argv.slice(3).length?process.argv.slice(3):["escort","pursuit","swap"])){
    for(const plan of (process.env.FRONTIER_PLANS?.split(",")||["casual","airarmor"]))battle(mode,i%5,420+i,plan);
  }
}
