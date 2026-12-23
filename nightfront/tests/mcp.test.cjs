"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const readline=require("node:readline");
const path=require("node:path");
const {Player}=require("../mcp/player.cjs");
const {LanLink}=require("../pc/link.cjs");
const {Sim}=globalThis;

function setup() {
  const player=new Player();
  const game=Sim.create({ai:false,seed:7});
  const sent=[];
  player.link={send:b=>sent.push(JSON.parse(b)),close(){}};
  player.lobby=[true,true];
  const refresh=()=>player.receive("message",JSON.stringify({type:"state",s:Sim.playerView(game,1)}));
  refresh();
  return {player,game,refresh,sent};
}

test("the guest can pan only across scouted contacts, never the hidden map or report",()=>{
  const {player,game,refresh,sent}=setup();
  const frame=player.observe(), tank=frame.units.find(u=>u.id==="tank");
  assert.equal(frame.screen[1]-frame.screen[0],Sim.SCREEN);
  assert.equal(frame.front,Sim.WIDTH-Sim.front(game,1));
  assert.ok(frame.units.every(u=>u.own));
  assert.ok(tank && tank.x===Sim.WIDTH-game.units.find(u=>u.side && u.id==="tank").x);
  assert.deepEqual(player.observe(Sim.WIDTH).units,[]);
  assert.throws(()=>player.observe(-1));
  const foe=game.units.find(u=>!u.side && u.id==="tank");
  const pos=Sim.WIDTH-foe.x;
  assert.equal(player.observe(pos).units.length,0);
  game.wings=[{side:0,x:foe.x,id:"drone",hp:22}];
  foe.firedUntil=2;
  foe.firedAt=foe.x+10;
  foe.cooldown=.32;
  Sim.updateVision(game);
  refresh();
  assert.ok(player.observe().units.every(u=>u.own));
  const revealed=player.observe(pos);
  assert.equal(revealed.airborne.length,1);
  const contact=revealed.units.find(u=>!u.own && u.id==="tank");
  assert.deepEqual(Object.keys(contact).sort(),["hp","id","maxHp","own","ref","x"]);
  assert.ok(!("events" in revealed || "seq" in revealed || "teams" in revealed || "seed" in revealed));
  const focus={op:"focus",units:[tank.ref],target:contact.ref};
  player.act(focus);
  assert.equal(sent[0].target,foe.uid);
  assert.equal(Sim.command(game,1,sent[0]),"");
  delete foe.firedUntil;
  Sim.updateVision(game);
  refresh();
  assert.deepEqual(player.observe(pos).units,[]);
  assert.deepEqual(player.observe(pos).airborne,[]);
  assert.throws(()=>player.act(focus),/vision/);
  foe.hitUntil=1;
  Sim.updateVision(game);
  refresh();
  assert.notEqual(player.observe(pos).units[0].ref,contact.ref);
  assert.throws(()=>player.act(focus),/vision/);
  game.winner=1;
  game.teams[0].hp=0;
  refresh();
  assert.deepEqual(player.observe(),{phase:"finished",outcome:"win",seconds:0,yourHQ:7600,enemyHQ:0});
  assert.throws(()=>player.act({op:"main"}));
});

test("orders use player coordinates, the normal host checks, and no per-command acknowledgement",()=>{
  const {player,game,refresh,sent}=setup();
  const {units}=player.observe();
  const tank=units.find(u=>u.id==="tank");
  for(const command of [
    {op:"buy",id:"rifle"},{op:"buy",id:"mine"},{op:"buy",id:"factory"},
    {op:"move",units:[tank.ref,tank.ref],x:5100},{op:"advance",units:[tank.ref]},
    {op:"main"},{op:"retreat"}
  ]) assert.equal(player.call("act",command).sent,true);
  assert.equal(sent.length,7);
  assert.equal(sent[3].position,5100);
  assert.equal(sent[3].ids.length,1);
  for(const packet of sent)assert.equal(Sim.command(game,1,packet),"");
  refresh();
  assert.deepEqual(player.observe().queue.map(q=>q.id),["rifle","mine","factory"]);
  assert.throws(()=>player.act({op:"buy",id:"rifle"}),/冷却/);
  assert.throws(()=>player.act({op:"buy",id:"tower",x:8000}),/金币不足|占领/);
  assert.throws(()=>player.act({op:"skill",id:"shield",x:5900}),/能量/);
  player.receive("message",JSON.stringify({type:"error",error:"没有待命的掠袭机"}));
  assert.equal(player.observe().lastError,"没有待命的掠袭机");
  assert.equal(player.observe().lastError,null);
  game.teams[1].gold=1000;
  game.teams[1].energy=100;
  refresh();
  for(const order of [{op:"buy",id:"tower",x:800},{op:"skill",id:"shield",x:5900}]) {
    player.act(order);
    assert.equal(Sim.command(game,1,sent.at(-1)),"");
  }
  assert.equal(game.teams[1].energy,35);
  assert.equal(game.teams[0].gold,500);
});

test("no host, arbitrary packets, raw ids, solo modifiers, public addresses or premature orders",async()=>{
  const {player,sent}=setup();
  for(const a of [{op:"main",side:0},{op:"main",freeGold:true},{op:"buy",id:"__proto__"},
    {op:"skill",id:"constructor"},{op:"move",x:42,units:[29]},{op:"main",type:"ready"},
    {op:"sell",target:player.observe().units.find(u=>u.fixedLine).ref},
    {op:"buy",id:"tower"},{op:"buy",id:"mine",x:1500},{op:"buy",id:"tank",army:true}])
    assert.throws(()=>player.call("act",a));
  for(const name of ["host","modifiers","eval","solo","state"])assert.throws(()=>player.call(name,{}));
  assert.deepEqual(sent,[]);
  player.clear();
  for(const address of ["8.8.8.8","localhost","1.1.1.1:38261","0.0.0.0"])await assert.rejects(player.join(address));
  assert.throws(()=>player.act({op:"main"}));
  await assert.rejects(player.ready(true));
  assert.equal(player.observe().phase,"disconnected");
});

test("MCP guest exchanges readiness and live orders with the production IP transport",{timeout:9000},async t=>{
  const game=Sim.create({ai:false,seed:8});
  let guest=false,hostReady=false,identified=false;
  const send=obj=>host.send(Buffer.from(JSON.stringify(obj)));
  const lobby=()=>send({type:"lobby",ready:[hostReady,guest]});
  const state=()=>send({type:"state",s:Sim.playerView(game,1)});
  const options={port:0,hosts:()=>["127.0.0.1"]};
  let start,done;
  const listening=new Promise(r=>start=r), orders=new Promise(r=>done=r);
  const host=new LanLink((type,data)=>{
    if(type==="hosting")return start([...host.listeners][0].address().port);
    if(type==="connected")return lobby();
    if(type!=="message")return;
    const m=JSON.parse(data);
    if(m.type==="player"){identified=m.kind==="mcp";return;}
    if(m.type==="ready"){
      guest=m.ready;lobby();
      if(guest && hostReady)state();
      return;
    }
    assert.ok(guest && hostReady);
    assert.equal(Sim.command(game,1,m),"");
    state();
    if(game.teams[1].queue.length===2)done();
  },options);
  t.after(()=>host.close());
  host.host();
  const p=new Player({port:await listening});
  t.after(()=>p.clear());
  assert.deepEqual(await p.join("127.0.0.1"),{phase:"lobby",hostReady:false,youReady:false});
  assert.equal((await p.ready(true)).youReady,true);
  assert.ok(identified);
  assert.throws(()=>p.act({op:"main"}));
  assert.equal((await p.ready(false)).youReady,false);
  hostReady=true;lobby();
  const first=await p.ready(true);
  assert.equal(first.phase,"battle");
  assert.equal(first.seconds,0);
  await assert.rejects(p.ready(false));
  p.act({op:"buy",id:"mine"});p.act({op:"buy",id:"tank"});
  await orders;
  assert.deepEqual(game.teams[1].queue.map(q=>q.id),["mine","tank"]);
  assert.equal(p.call("leave",{}).phase,"disconnected");
});

test("MCP stdio negotiates, lists six tools and rejects non-PvP operations",{timeout:8000},async t=>{
  const proc=spawn(process.execPath,[path.resolve(__dirname,"../mcp/server.cjs")],{windowsHide:true});
  t.after(()=>proc.kill());
  const lines=readline.createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  const send=(id,method,params)=>proc.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n");
  const read=async id=>{
    const msg=JSON.parse((await lines.next()).value);
    assert.equal(msg.id,id);
    return msg;
  };
  send(1,"tools/list");
  assert.ok((await read(1)).error);
  send(2,"initialize",{protocolVersion:"2025-06-18",clientInfo:{name:"test",version:"1"},capabilities:{}});
  assert.equal((await read(2)).result.protocolVersion,"2025-06-18");
  send(undefined,"notifications/initialized");
  send(3,"tools/list");
  const tools=(await read(3)).result.tools;
  assert.deepEqual(tools.map(t=>t.name),["join","ready","observe","catalog","act","leave"]);
  assert.ok(tools.every(t=>t.inputSchema.additionalProperties===false));
  send(4,"tools/call",{name:"catalog",arguments:{group:"inf"}});
  assert.equal(JSON.parse((await read(4)).result.content[0].text).cards[0].id,"rifle");
  send(5,"tools/call",{name:"act",arguments:{op:"main"}});
  assert.ok((await read(5)).result.isError);
  send(6,"tools/call",{name:"host"});
  assert.ok((await read(6)).error);
  proc.stdin.end();
});

test("standalone guest writes one sanitized debrief only after the final frame",()=>{
  const reports=[];
  const player=new Player({saveReport:record=>reports.push(record)});
  const s=Sim.create({ai:false});
  player.lobby=[true,true];
  const send=()=>player.receive("message",JSON.stringify({type:"state",s:Sim.playerView(s,1)}));
  send();
  assert.equal(reports.length,0);
  s.teams[0].hp=0;
  s.winner=Sim.outcome(s);
  send();send();
  assert.equal(reports.length,1);
  assert.equal(reports[0].side,1);
  assert.equal(reports[0].mcp,true);
  assert.ok(reports[0].history.length);
  assert.equal(player.observe().phase,"finished");
  assert.equal(player.observe().history,undefined);
});
