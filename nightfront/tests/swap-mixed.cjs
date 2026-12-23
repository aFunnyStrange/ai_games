// node tests/swap-mixed.cjs [seeds per difficulty and plan] [fast]
const {Worker,isMainThread,workerData,parentPort}=require("node:worker_threads");
const {improvisedPlayer}=require("./ai-benchmark.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
function play(difficulty,plan,seed){
  const s=Sim.create({...Sim.scenario("swap"),difficulty,seed});
  const interval=workerData.fast ? 0.5 : 1;
  const player=improvisedPlayer(Sim,seed,plan==="fallback",true,interval);
  let raid=false,orders=0;
  // Only play leg one: the scripted player attacks. Use the public view
  // and spend a separate tap on flybys, just as in the mobile HUD.
  while(!s.first){
    const v=Sim.playerView(s,0);
    let a;
    if(raid){
      raid=false;
      if(Sim.raidReady(v,0).length)a={type:"attack",wave:"raid"};
    }
    a??=player.decide(v);
    if(a?.type==="attack" && !a.wave){
      a.wave="main";
      raid=Sim.raidReady(v,0).length>0;
    }
    if(a && !Sim.command(s,0,a))orders++;
    Sim.step(s,interval);
  }
  return {difficulty,plan,seed,interval,orders,...s.first};
}
if(isMainThread){
  const n=Number(process.argv[2]||10);
  if(!Number.isInteger(n)||n<1)throw Error("Expected positive sample count");
  for(let difficulty=0;difficulty<5;difficulty++){
    new Worker(__filename,{workerData:{difficulty,n,fast:process.argv[3]==='fast'}}).on("message",r=>console.log(JSON.stringify(r)));
  }
}else{
  const {difficulty,n}=workerData;
  for(let i=0;i<n;i++)for(const plan of ["random","fallback"])parentPort.postMessage(play(difficulty,plan,420+i));
}
