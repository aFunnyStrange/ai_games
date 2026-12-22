"use strict";

// node tests/air-interception.cjs [--gap 110] [--hp 185] [--speed 225] [--json]
// Live 30 Hz sandbox. Only deploy the units directly; use real orders,
// targeting, vision, movement, ammunition, damage and casualty events.
const assert = require("node:assert/strict");
const {values:args} = require("node:util").parseArgs({options:{
  gap:{type:"string",default:"110"}, hp:{type:"string"}, speed:{type:"string"}, json:{type:"boolean"}
}});
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim} = globalThis;
const {catalog, WIDTH} = Sim, tick = 1/30;
// --speed uses the unscaled card value passed to add() in sim.js.
// Mutate only this script's in-memory catalog, never the assets on disk.
if(args.speed!==undefined) {
  const speed=Number(args.speed);
  assert.ok(Number.isInteger(speed) && speed>=130 && speed<=500);
  catalog.kamikaze.speed=Math.round(speed*1.5);
}
const speed=catalog.kamikaze.speed;
const gap=Number(args.gap);
assert.ok(Number.isInteger(gap) && gap>=55 && gap<=250);
const hp=Number(args.hp??catalog.kamikaze.hp);
assert.ok(Number.isInteger(hp) && hp>0 && hp<1000);
const defenses = [
  [], ["tower"], ["flak"], ["flakTower"], ["sam"], ["harpoon"],
  ["tower","tower"], ["flak","flak"], ["flakTower","flakTower"], ["sam","sam"],
  ["flakTower","sam"], ["sam","flakTower"], ["harpoon","sam"],
  ["fighter"], ["fighter","sam"],
];
const distances = [620,1030,1510];
const round = n => Math.round(n*100)/100;

function exercise(ids,count,distance,side,screen) {
  const s=Sim.create({ai:false,sandbox:true,seed:8173});
  s.units=[];
  s.supplyPlan.nextAt=1000;
  const local=(owner,x)=>owner?WIDTH-x:x;
  function place(id,owner,dx) {
    const d=catalog[id], x=local(side,WIDTH/2+dx);
    const u={uid:s.nextUid++,id,side:owner,x,y:d.altitude||0,hp:d.hp,maxHp:d.hp,
      moving:false,holding:owner===side,guard:owner!==side && !!d.speed && !d.flyby,cooldown:.25};
    if(id==="kamikaze")u.hp=u.maxHp=hp;
    if(!d.speed)u.slot=local(owner,x);
    s.units.push(u);
    return u;
  }
  // A ground-only heavy target survives a full flight, so a second or third
  // jet cannot be miscounted as a loss just because the objective is gone.
  const objective=place("apocalypse",1-side,screen && ids.length?gap+110:0);
  const guns=ids.map((id,i)=>place(id,1-side,(screen?i:i+1)*gap));
  const jets=Array.from({length:count},(_,i)=>place("kamikaze",side,-distance-i*(catalog.kamikaze.width+8)));
  Sim.updateVision(s);
  assert.equal(Sim.command(s,side,{type:"charge"}),"");
  assert.ok(jets.every(u=>u.ramming));
  const sorties=new Map(jets.map(u=>[u.uid,{seen:0,shots:0}]));
  let lost=0, contacts=0, blast=0, interceptedBlast=0, defensiveShots=0;
  while (s.time<14 && (lost+contacts<count || s.shots.some(p=>p.side===side))) {
    for (const u of jets) {
      if(u.hp>0 && Sim.visible(s,1-side,u))sorties.get(u.uid).seen+=tick;
    }
    const seq=s.seq;
    Sim.step(s,tick);
    for (const e of s.events) {
      if(e.seq<=seq)continue;
      if(e.side!==side && e.type==="shot")defensiveShots++;
      const row=sorties.get(e.uid);
      if(!row || e.id!=="kamikaze")continue;
      if(e.type==="shot"){
        row.first??=e.time;
        row.shots++;
      } else if(e.type==="death"){
        assert.ok(e.ram && ["contact","shot"].includes(e.charge));
        row.end=e.time;
        if(e.charge==="contact")contacts++;
        else {lost++;interceptedBlast+=e.actualDamage;}
        blast+=e.actualDamage;
      }
    }
  }
  assert.equal(lost+contacts,count,"unresolved sortie: "+JSON.stringify({ids,distance,side,screen,count}));
  const damage=s.teams[side].stats.byUnit.kamikaze||0;
  const objectiveDamage=objective.maxHp-objective.hp;
  const aaDamage=s.teams[1-side].stats.damage;
  const fighterDamage=guns.filter(u=>u.id==="fighter").reduce((n,u)=>n+u.maxHp-u.hp,0);
  assert.equal(damage,objectiveDamage+guns.reduce((n,u)=>n+u.maxHp-u.hp,0));
  assert.ok(blast<=damage);
  const rows=[...sorties.values()];
  return {side,distance,launched:count,contacts,lost,gunDamage:damage-blast,blast,interceptedBlast,
    objectiveDamage,defensiveShots,aaDamage,fighterDamage,shots:rows.reduce((n,r)=>n+r.shots,0),
    strafingSeconds:rows.reduce((n,r)=>n+(r.first==null?0:r.end-r.first),0),
    visibleSeconds:rows.reduce((n,r)=>n+r.seen,0)};
}

const groups=[];
for(const screen of [true,false])for(const count of [1,3])for(const ids of defenses){
  const runs=distances.flatMap(x=>[0,1].map(side=>exercise(ids,count,x,side,screen)));
  const sum=k=>runs.reduce((n,r)=>n+r[k],0);
  const mean=k=>round(sum(k)/runs.length);
  groups.push({
    formation:screen?"防空在前":"防空在后",size:count,
    defense:ids.map(id=>catalog[id].name).join("+")||"无防空",
    cost:ids.reduce((n,id)=>n+catalog[id].cost,0),
    launched:sum("launched"),contacts:sum("contacts"),lost:sum("lost"),
    gun:mean("gunDamage"),blast:mean("blast"),shotDownBlast:mean("interceptedBlast"),
    objective:mean("objectiveDamage"),reached:runs.filter(r=>r.objectiveDamage>0).length,
    shots:mean("shots"),aaShots:mean("defensiveShots"),
    aaDamage:mean("aaDamage"),fighterDamage:mean("fighterDamage"),
    strafe:round(sum("strafingSeconds")/sum("launched")),
    visible:round(sum("visibleSeconds")/sum("launched")),runs,
  });
}
if(args.json)console.log(JSON.stringify({distances,gap,hp,speed,groups},null,2));
else {
  console.log("神风 "+hp+" 血，实速 "+speed+"，各测 1 架、3 架。起飞距首个目标 "+distances.join("/")+"，双方各一次，每组 6 局。");
  console.log("保护天启坦克。防空在前时首座领先 "+(gap+110)+"，在后时首座落后 "+gap+"，两座相隔 "+gap+"。战斗机从同位置迎击。");
  console.log("起飞、撞击、击落为合计，伤害与射击为每局均值，击落爆伤已包括在总爆伤。");
  console.log("命中为天启受损局数，扫射秒为首次开火到损失，每机均值。可见秒为每机处于敌方视野的时间。");
  console.table(groups.map(g=>({
    阵型:g.formation,架:g.size,防空:g.defense,成本:g.cost,起飞:g.launched,撞击:g.contacts,击落:g.lost,
    机炮:g.gun,总爆伤:g.blast,击落爆伤:g.shotDownBlast,天启:g.objective,命中:g.reached,
    扫射数:g.shots,拦截数:g.aaShots,拦截伤:g.aaDamage,对战机:g.fighterDamage,扫射秒:g.strafe,可见秒:g.visible,
  })));
}
