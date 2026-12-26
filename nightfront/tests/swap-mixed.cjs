// node tests/swap-mixed.cjs [seeds per difficulty and plan] [fast] [--jobs 1]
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
  return {difficulty,plan,seed,interval,orders,...s.first,aiOrders:s.teams[1].stats.orders};
}
if(isMainThread){
  const n=Number(process.argv[2]||10);
  if(!Number.isInteger(n)||n<1)throw Error("Expected positive sample count");
  const jobs=Number(process.argv.includes("--jobs")?process.argv[process.argv.indexOf("--jobs")+1]:1);
  if(!Number.isInteger(jobs)||jobs<1||jobs>5)throw Error("Expected 1 to 5 workers");
  let next=0;
  function run(){
    if(next>=5)return;
    new Worker(__filename,{workerData:{difficulty:next++,n,fast:process.argv.includes("fast")}})
      .on("message",r=>console.log(JSON.stringify(r)))
      .on("exit",code=>{if(code)throw Error("Worker exited "+code);run();});
  }
  for(let i=0;i<jobs;i++)run();
}else{
  const {difficulty,n}=workerData;
  for(let i=0;i<n;i++)for(const plan of ["random","fallback"])parentPort.postMessage(play(difficulty,plan,420+i));
}
