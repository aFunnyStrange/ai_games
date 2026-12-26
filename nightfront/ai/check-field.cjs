"use strict";
// Run a frozen PC model against a single stock or scripted opponent.
const fs=require("node:fs"),os=require("node:os");
const {match}=require("./mixed.cjs");
const field=require("./field.cjs");
const allowed=["nightmare","elite","810","1500","combined","fallback","random","airarmor"];
function validate(m){
  if(m?.format!=="nightfront-field-1")throw Error("Expected a field model");
  Commander.validate({...m,format:"nightfront-1"});
  const p=m.policy;
  for(const id of field.ids)if(!Number.isFinite(p?.card?.[id]))throw Error("Missing card score: "+id);
  for(const id of ["pace","capacity","wave","reserve","fortify","timing"]){
    if(!Number.isFinite(p[id])||p[id]<0)throw Error("Invalid field parameter: "+id);
  }
  if(p.pace<1)throw Error("Invalid expansion pace");
  if(p.counter!==undefined){
    const {memory,rally,focus}=p.counter;
    if(!Number.isInteger(memory)||memory<1||memory>90||!Number.isInteger(rally)||rally<0||rally>20||
      !focus||Object.entries(focus).some(([id,x])=>!field.ids.includes(id)||!Number.isFinite(x)||Math.abs(x)>4))
      throw Error("Invalid counter policy");
  }
  return m;
}
if(require.main===module){
  const [file,kind="nightmare",raw="96000",out]=process.argv.slice(2),seed=Number(raw);
  if(!allowed.includes(kind)||!Number.isSafeInteger(seed)||seed<1||seed>0xffffffff)
    throw Error("Expected opponent "+allowed.join("/")+" and a positive 32-bit seed");
  os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
  const model=validate(JSON.parse(fs.readFileSync(file,"utf8")));
  const result=match(model,null,[kind,seed,["nightmare","elite"].includes(kind)?0:1],field.turn);
  console.log(JSON.stringify(result));
  if(out)fs.writeFileSync(out,JSON.stringify(result)+"\n",{flag:"wx"});
}
module.exports={validate};
