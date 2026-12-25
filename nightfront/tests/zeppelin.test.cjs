const test=require("node:test"), assert=require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim}=globalThis;

// Count releases, not damage ticks. A bomb can land after its ship is lost.
function duel(id,gap,side){
  const rows=["zeppelin",id].map(id=>[{id,x:gap/2,count:1}]);
  const s=Sim.training(side?rows.reverse():rows,30);
  let bombs=0,shots=0,last=0;
  for(let i=0;i<300 && s.winner===null;i++){
    Sim.step(s,.1);
    for(const e of s.events)if(e.seq>last){
      last=e.seq;
      if(e.type!=="shot")continue;
      if(e.id==="zeppelin")bombs++;
      if(e.id===id)shots++;
    }
  }
  return {bombs,shots,winner:s.winner};
}
for(const side of [0,1]){
  for(const id of ["sam","flakTower","missile","harpoon"]){
    test(id+" survives a full Zeppelin approach on side "+side,()=>{
      for(const gap of [420,500,600,900,1200]){
        const r=duel(id,gap,side);
        assert.equal(r.winner,1-side,id+" at "+gap);
        assert.ok(r.bombs>=1 && r.bombs<=2,JSON.stringify({gap,...r}));
      }
    });
  }
  test("AA cruiser brings down a Zeppelin within four bursts on side "+side,()=>{
    const r=duel("bastion",600,side);
    assert.equal(r.winner,1-side);
    assert.ok(r.shots<=4*Sim.catalog.bastion.burst);
  });
  test("Zeppelin still punishes a short approach or missing AA on side "+side,()=>{
    for(const [id,gap] of [["sam",200],["tower",600],["cannon",600]]){
      const r=duel(id,gap,side);
      assert.equal(r.winner,side);
      assert.ok(r.bombs>=4);
    }
  });
}
