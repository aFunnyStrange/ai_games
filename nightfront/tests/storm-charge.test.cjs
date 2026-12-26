"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const S=Sim;
const tick=1/30;
for(const side of [0,1]){
  function setup(n=1){
    const groups=[[{id:"storm",x:30,count:1}],[{id:"wall",x:30,count:n}]];
    const s=S.training(side?groups.reverse():groups,30);
    const u=s.units.find(v=>v.id==="storm");
    return {s,u,targets:s.units.filter(v=>v.side!==side)};
  }
  test("discharges partial charge immediately and rebuilds between normal shots "+side,()=>{
    const {s,u,targets:[v]}=setup();
    u.cooldown=0;
    S.step(s,tick);
    assert.equal(u.capacitor,0);
    S.step(s,.3);
    assert.equal(v.maxHp-v.hp,48);
    S.step(s,1.3);
    assert.equal(v.maxHp-v.hp,48+59);
  });
  test("retained charge boosts a single chain and is visible only in sight "+side,()=>{
    const {s,u,targets}=setup(3);
    u.cooldown=4;
    S.step(s,3.9);
    assert.equal(u.capacitor,1);
    assert.equal(S.playerView(s,1-side).units.find(v=>v.uid===u.uid).capacitor,1);
    S.step(s,.8);
    assert.deepEqual(targets.map(v=>v.maxHp-v.hp).sort((a,b)=>b-a),[81,61,46]);
    assert.ok(u.capacitor>0 && u.capacitor<.25);
    u.x+=side?1200:-1200;
    S.step(s,4.1); // Wait out the firing reveal.
    S.updateVision(s);
    assert.ok(!S.playerView(s,1-side).units.some(v=>v.uid===u.uid));
  });
}
