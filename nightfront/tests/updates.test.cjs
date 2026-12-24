const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const read=file=>fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8");

function client(platform,names){
  const opened=[],alerts=[],logs=[],requests=[];
  const ctx={setTimeout,clearTimeout,AbortController,console:{warn:(...args)=>logs.push(args)},
    open:(url)=>opened.push(url),fetch:async (url,options)=>{
      requests.push({url,options});
      if(names instanceof Error)throw names;
      return {ok:true,json:async()=>({tag_name:"games",assets:names.map(name=>({name}))})};
    }};
  ctx.window=ctx;
  if(platform==="html")ctx.WebPeer={};
  if(platform==="apk")ctx.Room={checkRelease:()=>requests.push("native"),openRelease:v=>opened.push(v)};
  vm.runInNewContext(read("updates.js"),ctx);
  return {ctx,opened,alerts,logs,requests,check:v=>ctx.Updates.check(v,n=>alerts.push(n))};
}
for(const platform of ["html","zip"])test("only compare published "+platform+" versions and use fixed links",async()=>{
  const c=client(platform,["nightfront_v90.0.0.apk","nightfront_pc_v8.0.0."+platform+".new-x",
    "other_v9.0.0."+platform,"nightfront_pc_v1.9.5."+platform,"nightfront_pc_v1.13.10."+platform,
    "nightfront_pc_v1.13.9."+platform,"nightfront_pc_v2.0.0."+(platform==="zip"?"html":"zip")]);
  await c.check("1.13.2");
  await c.check("1.13.2");
  assert.deepEqual(c.alerts,["1.13.10"]);
  assert.equal(c.requests.length,1);
  assert.equal(c.requests[0].options.credentials,"omit");
  assert.equal(c.requests[0].options.referrerPolicy,"no-referrer");
  c.ctx.Updates.open();
  c.ctx.Updates.open(c.alerts[0]);
  c.ctx.Updates.open("../anything");
  assert.deepEqual(c.opened,["https://github.com/aFunnyStrange/ai_games/releases/tag/games",
    "https://github.com/aFunnyStrange/ai_games/releases/download/games/nightfront_pc_v1.13.10."+platform]);
});
test("offline and missing builds only log, current and older builds stay quiet",async()=>{
  for(const names of [new Error("offline"),[],["nightfront_pc_v1.13.0.html"],["nightfront_pc_v1.9.0.html"]]){
    const c=client("html",names);
    await c.check("1.13.0");
    assert.deepEqual(c.alerts,[]);
    assert.deepEqual(c.opened,[]);
    assert.equal(c.logs.length,names.length?0:1);
  }
});
test("Android checks once through the bridge, only user action opens the APK",async()=>{
  const c=client("apk");
  await c.check("1.13.0");
  c.ctx.nightfrontRelease("1.14.0");
  assert.deepEqual(c.requests,["native"]);
  assert.deepEqual(c.alerts,["1.14.0"]);
  assert.deepEqual(c.opened,[]);
  c.ctx.Updates.open(c.alerts[0]);
  assert.deepEqual(c.opened,["1.14.0"]);
});
test("the displayed version follows the Android and MCP build",()=>{
  const gradle=fs.readFileSync(path.join(__dirname,"../app/build.gradle"),"utf8");
  const version=gradle.match(/versionName '([\d.]+)'/)[1];
  assert(read("index.html").includes('id="buildVersion">v'+version+'<'));
  assert(read("mcp.js").includes('version:"'+version+'"'));
});
