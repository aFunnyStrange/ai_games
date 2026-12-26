"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {catalog,training,step,playerView}=globalThis.Sim;
function field(id,ids,side=0,gap=140){
  const rows=[[{id,x:gap/2,count:1}],ids.map((id,i)=>({id,x:gap/2+i*30,count:1}))];
  const s=training(side?rows.reverse():rows,60);
  const foes=s.units.filter(u=>u.side!==side);
  const own=s.units.find(u=>u.side===side);
  if(!catalog[id].flyby)own.cooldown=0;
  return {s,foes,own};
}

test("saved infantry and vehicle IDs retain their production and weapon roles",()=>{
  const {hunter,breaker}=catalog;
  assert.deepEqual([hunter.name,hunter.group,hunter.kind,hunter.squad],["反坦克枪兵","inf","inf",3]);
  assert.deepEqual([breaker.name,breaker.group,breaker.kind,breaker.effect],["坦克杀手","elite","armor","rail"]);
});

for(const side of [0,1]){
  test("fighter attacks one infantry target at a time and uses reduced armor damage and preserves AA damage "+side,()=>{
    const {s,foes,own}=field("fighter",["rifle"],side,600);
    for(let i=0;i<90 && !foes.some(u=>u.hp<u.maxHp);i++)step(s,1/30);
    assert.deepEqual(foes.filter(u=>u.hp<u.maxHp).map(u=>u.maxHp-u.hp),[13]);
    let passes=0;
    while(s.winner===null){
      const returning=own.returning;
      step(s,1/30);
      if(!returning && own.returning)passes++;
    }
    assert.equal(s.winner,side);
    assert.ok(passes<=3);
    const d=catalog.fighter;
    assert.deepEqual([d.air,d.armor,d.build,d.reload],[1.9,.30,.2,.12]);
  });
  test("only the primary armored target stops, and chain damage still jumps "+side,()=>{
    const {s,foes,own}=field("coil",["scout","tank","behemoth"],side);
    for(const u of foes)u.cooldown=5;
    step(s,.55);
    assert.ok(foes.every(u=>u.hp<u.maxHp));
    assert.deepEqual(foes.map(u=>u.empUntil>s.time),[true,false,false]);
    assert.ok(playerView(s,side).units.find(u=>u.uid===foes[0].uid).empUntil>s.time);
    const end=foes[0].stoppedUntil;
    own.cooldown=0;
    step(s,.2);
    assert.equal(foes[0].stoppedUntil,end);
    const remaining=foes[0].cooldown;
    step(s,.5);
    assert.ok(foes[0].cooldown<remaining);
  });
  test("cryo freezes infantry but only slows armor in the same blast "+side,()=>{
    const {s,foes}=field("cryo",["tank","heavy"],side);
    for(const u of foes)u.cooldown=5;
    step(s,.25);
    const [tank,man]=foes;
    assert.ok(tank.slowUntil>s.time && man.slowUntil>s.time);
    assert.ok(!tank.stoppedUntil && man.stoppedUntil>s.time);
    assert.ok(playerView(s,side).units.find(u=>u.uid===man.uid).stoppedUntil>s.time);
    assert.ok(man.maxHp-man.hp>tank.maxHp-tank.hp);
    const timer=man.cooldown;
    step(s,.2);
    assert.equal(man.cooldown,timer);
    step(s,.4);
    assert.ok(man.cooldown<timer && man.slowUntil>s.time);
  });
}

for(const side of [0,1]){
  test("land mines arm once and ignore air and structures "+side,()=>{
    for(const id of ["tank","rifle","heli","wall"]){
      const {s,own,foes}=field("landmine",[id],side,160);
      step(s,.9);
      assert.equal(own.hp,35);
      step(s,4);
      const result=s.range.bursts[side];
      assert.equal(result.contact,Number(id==="tank" || id==="rifle"));
      if(id==="tank")assert.equal(foes[0].maxHp-foes[0].hp,165);
      if(id==="rifle")assert.equal(result.targets,3);
    }
    const {s,own}=field("landmine",["howitzer"],side,270);
    step(s,6);
    assert.equal(own.hp,0);
    assert.equal(s.range.bursts[side].contact,0);
  });

  test("signal jamming measures shooter distance at launch and does not stack "+side,()=>{
    function power(distances,emp=false){
      const {s,own,foes}=field("tank",["wall",...distances.map(()=>"scrambler")],side,170);
      foes.slice(1).forEach((u,i)=>{
        u.x=own.x+(side?-1:1)*distances[i];
        if(emp)u.empUntil=3;
      });
      step(s,1/30);
      return s.shots.find(v=>v.uid===own.uid || v.sourceUid===own.uid).power;
    }
    const full=power([]);
    assert.ok(full>0);
    assert.ok(Math.abs(power([300])-full*.82)<1e-8);
    assert.equal(power([270,280]),power([300]));
    assert.equal(power([301]),full);
    assert.equal(power([270],true),full);
  });
}
