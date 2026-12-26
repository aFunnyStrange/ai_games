"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const field=require("../ai/field.cjs"),{validate}=require("../ai/check-field.cjs");
const model=field.spawn(require("../ai/example/model.json"),"Test",[3,62,4,1,12,150],[]);
test("PC field runtime validates all card and economy weights",()=>{
  assert.equal(validate(model),model);
  assert.throws(()=>validate({...model,policy:{...model.policy,pace:0}}));
  assert.throws(()=>validate({...model,policy:{...model.policy,card:{}}}));
  assert.throws(()=>Commander.validate(model));
});
test("field decisions do not use hidden enemy economy or orders",()=>{
  for(const side of [0,1]){
    const a=Sim.create({ai:false,seed:8671}),b=Sim.create({ai:false,seed:8671});
    b.teams[1-side].gold=80000;
    b.teams[1-side].energy=100;
    const ac={},bc={};
    for(let i=0;i<30;i++){
      field.turn(a,side,ac,model);
      field.turn(b,side,bc,model);
      Sim.step(a,1);Sim.step(b,1);
      assert.deepEqual(a.teams[side].stats.orders,b.teams[side].stats.orders);
      assert.equal(a.teams[side].gold,b.teams[side].gold);
      assert.ok(a.teams[side].gold>=0);
    }
    assert.ok(a.teams[side].stats.orders.mine>=2);
  }
});
