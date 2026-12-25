const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {stage,current}=require("../pc/update.cjs");

function fixture(t){
  const base=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"nf-stage-"));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  for(const file of ["Nightfront-PC.html","pc/node.exe","pc/server.cjs","app/src/main/assets/index.html"]){
    fs.mkdirSync(path.dirname(path.join(base,file)),{recursive:true});
    fs.writeFileSync(path.join(base,file),'<small id="buildVersion">v1.0.0</small>');
  }
  return base;
}
function mock(v,data,digest){
  const asset={name:"nightfront_pc_v"+v+".zip",id:1,size:data.length,digest};
  return async url=>url.endsWith("/tags/games")?Response.json({tag_name:"games",assets:[asset]}):new Response(data);
}
test("PC rejects older versions, abort and bad digest leave launcher unchanged",async t=>{
  const base=fixture(t),v="1.0.1",events=[];
  const get=mock(v,Buffer.from("not a zip"),"sha256:"+"a".repeat(64));
  const send=version=>stage(base,base,version,new AbortController().signal,s=>events.push(s),get);
  for(const invalid of ["../x","1.0.0","0.99.99"])await assert.rejects(send(invalid));
  await send(v);
  assert.equal(events.at(-1),"invalid");
  await assert.rejects(stage(base,base,v,AbortSignal.abort(),()=>{},get));
  assert.equal(current(base),base);
  assert.equal(fs.readdirSync(base).some(f=>f.startsWith(".download-")),false);
});

const bundle=path.join(__dirname,"../dist/Nightfront-PC.zip");
test("packaged PC archive stages and reopens from original launcher path",{skip:!fs.existsSync(bundle)},async t=>{
  const base=fixture(t);
  const v=fs.readFileSync(path.join(__dirname,"../dist/Nightfront-PC.html"),"utf8").match(/id="buildVersion">v([\d.]+)</)[1];
  const data=fs.readFileSync(bundle),events=[];
  const get=mock(v,data,"sha256:"+crypto.createHash("sha256").update(data).digest("hex"));
  await stage(base,base,v,new AbortController().signal,s=>events.push(s),get);
  assert.equal(events.at(-1),"staged");
  assert.equal(current(base),path.join(base,"nightfront-v"+v));
  assert.ok(fs.existsSync(path.join(current(base),"pc/update.cjs")));
});
