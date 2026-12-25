const test=require("node:test");
const assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;
function duel(tower,id,side,gap){
  const rows=[[{id,x:gap-100,count:1}],[{id:tower,x:100,count:1}]];
  return Sim.training(side?rows.reverse():rows,30);
}
for(const tower of ["missile","cannon","rail","antitank","mortar","battery"]){
  test(tower+" can answer a sniper but still falls to an Apocalypse",()=>{
    for(const side of [0,1]){
      for(const gap of [360,410,580,800]){
        const s=duel(tower,"sniper",side,gap);
        Sim.step(s,30);
        assert.ok(s.teams[1-side].stats.damage>0);
        const armor=duel(tower,"apocalypse",side,gap);
        Sim.step(armor,30);
        assert.equal(armor.winner,side);
      }
      const s=duel(tower,"volley",side,410);
      s.units[0].guard=s.units[1].guard=true;
      // Simulate the artillery revealing its firing position at maximum range.
      const gun=s.units.find(u=>u.id==="volley");
      gun.firedUntil=5;gun.firedAt=s.units.find(u=>u.id===tower).x;
      Sim.updateVision(s);
      Sim.step(s,5);
      assert.ok(s.teams[1-side].stats.damage>0);
    }
  });
}
test("missile tower extension applies to ground only",()=>{
  for(const [id,gap,hit] of [["sniper",420,true],["sniper",425,false],["heli",370,false],["heli",355,true]]){
    const s=duel("missile",id,0,gap);
    for(const u of s.units.filter(u=>u.side===0)){u.guard=true;u.cooldown=50;}
    Sim.step(s,2);
    assert.equal(s.teams[1].stats.damage>0,hit,id+" "+gap);
  }
});
test("fixed batteries use their extended range only against shooters",()=>{
  for(const line of [1,2,3])for(const side of [0,1]){
    const s=Sim.create({ai:false});
    const gun=s.units.find(u=>u.side===side && u.line===line && u.openingRange);
    const enemy=s.units.find(u=>u.side!==side && !u.line);
    const gap=gun.openingRange+10;
    Object.assign(enemy,{id:"sniper",x:gun.x+(side?-gap:gap),cooldown:100,holding:true,hp:1000,maxHp:1000});
    s.units=[gun,enemy];
    s.teams[side].line=line;
    Sim.updateVision(s);
    assert.ok(Sim.visible(s,side,enemy));
    Sim.step(s,1);
    assert.equal(enemy.hp,1000);
    enemy.firedUntil=s.time+4;
    enemy.firedAt=gun.x;
    Sim.step(s,3);
    assert.ok(enemy.hp<1000,gun.id);
  }
});
