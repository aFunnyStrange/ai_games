"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {schedule,rate,choose}=require("../ai/mixed.cjs");
test("mixed schedule mirrors the parent and keeps intervention weights at 40/30/30",()=>{
  const games=schedule(100);
  assert.deepEqual(games.slice(0,2),[["self",100,0],["self",100,1]]);
  for(const [index,expected] of [.4,.3,.3].entries()){
    assert.equal(rate(games.map((_,i)=>({score:Number(Math.floor(i/2)===index)}))).score,expected);
  }
  assert.throws(()=>rate([]));
});
test("no promotion for sacrificing an external opponent group",()=>{
  const base={wins:[1,1,2],score:.1};
  const lostBot={wins:[2,0,2],score:.2},lostPlayer={wins:[2,2,1],score:.3};
  const better={wins:[2,1,2],score:.4};
  assert.equal(choose([base,lostBot,lostPlayer]),base);
  assert.equal(choose([base,lostBot,better,lostPlayer]),better);
});
