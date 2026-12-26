"use strict";
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {training,step,catalog}=globalThis.Sim;
// Snapshot after the first six drops and their flight time, before a second sortie.
function raid(ids,gap=600,spacing=18,side=0,enemy="bomber",count=1){
  const rows=[ids.map((id,i)=>({id,x:gap/2+i*spacing,count:1})),[{id:enemy,x:gap/2,count}]];
  const s=training(side?rows.reverse():rows,60);
  const cars=s.units.filter(u=>u.side===side),planes=s.units.filter(u=>u.side!==side);
  const sorties=[];
  let bombs=0,last=0,first,pass=0;
  while(s.winner===null){
    const returning=planes[0].returning;
    step(s,1/30);
    // A homing missile can catch the bomber after its last bomb lands.
    if(count===1 && !returning && (planes[0].returning || planes[0].hp<=0) && sorties.at(-1)!==0)
      sorties.push(Math.max(0,planes[0].hp));
    for(const e of s.events)if(e.seq>last){
      last=e.seq;
      if(e.type==="shot" && e.id===enemy){
        if(!bombs)pass=s.time;
        bombs++;
      }
    }
    if(!first && (s.winner!==null || (bombs && s.time>=pass+1.4))){
      first={hp:cars.map(u=>Math.max(0,u.hp)),air:planes.map(u=>Math.max(0,u.hp)),drops:bombs};
    }
  }
  return {...first,sorties,bombs,result:s.winner===side?"W":s.winner===2?"D":"L",time:+s.time.toFixed(1)};
}
function run(ids,spacing=18,enemy="bomber",count=1){
  return [420,500,600,900,1200].flatMap(gap=>[0,1].map(side=>raid(ids,gap,spacing,side,enemy,count)));
}

const test=require("node:test"),assert=require("node:assert/strict");
test("mirrored AA pairs survive one pass and need spacing to defeat the returning bomber",()=>{
  for(const spacing of [18,140]){
    const results=run(["flak","flak"],spacing);
    for(let i=0;i<results.length;i+=2){
      const r=results[i];
      assert.deepEqual(r,results[i+1]);
      assert.equal(r.drops,6);
      assert.ok(r.hp.every(h=>h>0));
      assert.equal(r.result,spacing===18?"L":"W");
      assert.ok(r.bombs>6);
    }
  }
});
test("one mobile AA gun remains vulnerable, three repel a solo raid and a pair cannot tank two bombers",()=>{
  for(const r of run(["flak"]))assert.deepEqual(r.hp,[0]);
  for(const r of run(["flak","flak","flak"]))assert.equal(r.result,"W");
  for(const r of run(["flak","flak"],18,"bomber",2))assert.deepEqual(r.hp,[0,0]);
});
test("a tight missile pair inflicts lasting damage but remains vulnerable on the next pass",()=>{
  for(const r of run(["lancer","lancer"])){
    assert.ok(r.hp.every(h=>h>0));
    assert.equal(r.air[0],catalog.bomber.hp-2*42);
    assert.equal(r.sorties[0],catalog.bomber.hp-4*42);
    assert.equal(r.result,"L");
    assert.ok(r.bombs>6);
  }
});
test("a stationary screen needs enough spacing for advancing missile cars",()=>{
  for(const side of [0,1]){
    // With no ground objective the screen stays put while the cars advance.
    const close=raid(["tank","lancer","lancer"],600,140,side);
    assert.deepEqual(close.sorties,[142,78,98]);
    assert.equal(close.result,"L");
    const rear=raid(["maus","lancer","lancer"],600,240,side);
    assert.deepEqual(rear.sorties,[184,120,98,118,180,242]);
    assert.equal(rear.result,"D");
    for(const screen of ["tank","maus"]){
      const spaced=raid([screen,"lancer","lancer"],600,300,side);
      assert.deepEqual(spaced.sorties,[184,78,14,0]);
      assert.equal(spaced.result,"W");
    }
  }
});
test("missile tracking changes only the standard bomber matchup",()=>{
  const pair=["lancer","lancer"];
  const probe=()=>["fighter","veil","zeppelin"].map(id=>raid(pair,600,18,0,id));
  const before=probe(),tracking=catalog.lancer.bomberTracking;
  try{
    delete catalog.lancer.bomberTracking;
    assert.deepEqual(probe(),before);
    assert.equal(raid(pair).sorties[0],222);
  }finally{catalog.lancer.bomberTracking=tracking;}
});
test("standard bomber resistance changes neither smoke bombs nor Zeppelin bombs",()=>{
  const pair=["flak","flak"];
  const probe=()=>["veil","zeppelin"].map(id=>raid(pair,600,18,0,id));
  const before=probe(),resist=catalog.flak.bombResist;
  try{
    catalog.flak.bombResist=0;
    assert.deepEqual(probe(),before);
    assert.deepEqual(raid(pair).hp,[0,0]);
  }finally{catalog.flak.bombResist=resist;}
});
