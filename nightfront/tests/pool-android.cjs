"use strict";
// Run against the assets extracted from the debug APK.
const assert=require("node:assert/strict"),path=require("node:path");
const dir=path.resolve(process.argv[2]);
const {player}=require("../ai/pool-match.cjs");
for(const f of ["tactics","sim","commander","pool"])require(path.join(dir,f+".js"));
const {Sim,NightmarePool}=globalThis;
for(const options of [{ai:false},{difficulty:3},{relay:true},{attacker:0},{attacker:1},{sandbox:true},{variant:"trial"}]){
  const s=Sim.create({difficulty:4,...options});
  assert(!NightmarePool.available(s));
  Sim.step(s,1);
  assert(!NightmarePool.active(s));
}
const custom=Sim.create({difficulty:4});
custom.customAI="AI · Scout";
Sim.step(custom,1);
assert(!NightmarePool.active(custom));
const seed=91337091, s=Sim.create({difficulty:4,seed}),opponent=player(0,"rockets");
const original=Commander.infer;
let calls=0;
Commander.infer=(m,x)=>{assert.equal(s.time,calls++);return original(m,x)};
while(s.winner===null&&s.time<1800){
  opponent(s);
  Sim.step(s,.25);
}
assert.equal(s.customAI,"AI · Pool-2");
assert.equal(calls,Math.ceil(s.time));
console.log({calls,winner:s.winner,time:s.time,orders:s.teams[1].stats.orders});
const reference=process.argv[3];
if(reference){
  const game=require(path.resolve(reference))[1];
  assert.equal(game.winner,s.winner);
  assert.equal(game.seconds,Math.round(s.time));
  assert.deepEqual(game.teams[1].orders,s.teams[1].stats.orders);
  assert.deepEqual(game.teams[1].skills,s.teams[1].stats.skills);
}
