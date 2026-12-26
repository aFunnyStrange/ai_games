"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {train}=require("../ai/train.cjs"),{createServer}=require("../ai/serve.cjs");
require("../app/src/main/assets/scout.js");
require("../app/src/main/assets/custom-ai.js");
const {ScoutModel:m,CustomAI:ai,Sim,Commander:C}=globalThis;

test("embedded champion matches checkpoint, filters enemy data and replaces stock planner",()=>{
  assert.deepEqual(C.validate(m),require("../ai/example/model.json"));
  assert.throws(()=>C.validate({...m,weights:[]}));
  const s=Sim.create({difficulty:4,seed:6}),bot=ai.attach(s);
  const observe=()=>C.observe(Sim.playerView(s,1),1).x;
  const x=observe();
  assert.equal(x.length,16);
  assert.ok(C.vector(C.infer(m,x),9));
  s.teams[0].gold=99999;
  s.teams[0].energy=100;
  assert.deepEqual(x,observe());
  const ref=Sim.create({ai:false,seed:6});
  Sim.step(s,12);Sim.step(ref,12);
  assert.deepEqual(s.teams[1].queue,ref.teams[1].queue);
  assert.equal(s.teams[1].gold,ref.teams[1].gold);
  ai.tick(s,bot);
  assert.ok(s.teams[1].gold<ref.teams[1].gold);
  assert.equal(s.teams[1].queue[0].id,"mine");
});

test("LAN policy is identical to local inference, rejects malformed requests",async t=>{
  const server=createServer(m);
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const base="http://127.0.0.1:"+server.address().port;
  const original=fetch;
  t.mock.method(globalThis,"fetch",(url,args)=>{
    assert.equal(url,"http://127.0.0.1:8765/v1/policy");
    assert.deepEqual(Object.keys(JSON.parse(args.body)),["x"]);
    return original(base+"/v1/policy",args);
  });
  const x=Array(16).fill(.25);
  assert.deepEqual((await ai.query("127.0.0.1",x)).scores,C.infer(m,x));
  for(const bad of ["8.8.8.8","192.168.1.256","010.0.0.1","localhost","10.0.0.1/path"])
    await assert.rejects(ai.query(bad));
  for(const [origin,status] of [["null",400],["https://example.org",403]]){
    const r=await original(base+"/v1/policy",{method:"POST",headers:{origin},body:'{"x":[2]}'});
    assert.equal(r.status,status);
  }
});

test("native asynchronous results wait for game frame, invalid service switches offline",async t=>{
  const s=Sim.create(),bot=ai.attach(s,"10.1.1.1",m.name);
  let broken=false,fallback=0;
  globalThis.Room={policy(id,host,x){
    assert.equal(host,bot.host);
    globalThis.policyReply(id,broken?"{}":JSON.stringify({name:m.name,format:m.format,scores:C.infer(m,JSON.parse(x))}));
  }};
  t.after(()=>delete globalThis.Room);
  const frame=()=>ai.tick(s,bot,()=>fallback++);
  frame();
  await new Promise(setImmediate);
  assert.equal(s.teams[1].gold,500);
  frame();
  assert.equal(s.teams[1].queue[0].id,"mine");
  Sim.step(s,1);
  broken=true;frame();
  await new Promise(setImmediate);
  frame();
  assert.equal(fallback,1);
  assert.equal(bot.host,"");
  assert.match(s.customAI,/→/);
});

test("training resumes from a completed mirrored pair",t=>{
  const dir=fs.mkdtempSync(require("node:path").join(require("node:os").tmpdir(),"nftrain-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  assert.equal(train({dir,seconds:60}).generation,1);
  assert.equal(train({dir,seconds:60}).generation,2);
  assert.equal(fs.readFileSync(dir+"/results.jsonl","utf8").trim().split("\n").length,2);
});

test("local training perturbs one output and preserves all other scores",()=>{
  const {mutate}=require("../ai/train.cjs"),x=Array(C.inputs).fill(.3);
  const original=C.infer(m,x);
  for(let i=0;i<C.outputs;i++){
    const child=mutate(m,900+i,true),scores=C.infer(child,x);
    assert.notEqual(scores[i],original[i]);
    assert.deepEqual(scores.filter((_,j)=>j!==i),original.filter((_,j)=>j!==i));
    assert.ok(child.weights.every((w,j)=>Math.abs(w-m.weights[j])<=.1801));
  }
});
