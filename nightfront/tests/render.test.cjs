const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

test("one short mushroom cloud per charge on contact or shootdown, with a slightly larger vehicle cloud",()=>{
  const noop=()=>{}, sizes=[];
  let origin=false;
  const pen=new Proxy({
    createLinearGradient:()=>({addColorStop:noop}),measureText:()=>({width:50}),
    translate(x,y){origin=x===6700 && y===-2;},
    scale(x,y){if(origin && x===y)sizes.push(x);origin=false;}
  },{get:(obj,key)=>obj[key]??noop});
  const env=vm.createContext({innerWidth:900,innerHeight:410,devicePixelRatio:2,
    document:{querySelector:()=>({getContext:()=>pen})},addEventListener:noop,Path2D:class {},
    Scenery:{paint:()=>({h:530}),glow:noop,disk:noop}});
  for(const file of ["tactics.js","sim.js","art.js","renderer.js"]){
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),env,{filename:file});
  }
  const {Sim,Renderer}=env;
  const s=Sim.create({ai:false,seed:140,sandbox:true});
  Renderer.center(6700);
  s.units=[];
  for(const id of ["sapper","ram"])for(const charge of ["contact","shot"]){
    const e={id,uid:44,x:6700,time:0,side:0};
    s.events=[{...e,type:"hit",radius:Sim.catalog[id].splash,y:9,seq:1},{...e,type:"death",charge,y:0,seq:2}];
    for(const age of [0,.31,.81,1]){
      sizes.length=0;
      s.time=age;
      Renderer.frame(s,0,age);
      assert.deepEqual(sizes,age<1?[id==="ram"?1.18:1]:[]);
    }
  }
});

test("every tutorial page animates the production silhouettes, then loops without a running battle",()=>{
  const noop=()=>{};
  let commands=[];
  const pen=new Proxy({createRadialGradient:()=>({addColorStop:noop}),createLinearGradient:()=>({addColorStop:noop})},
    {get:(obj,key)=>obj[key]??((...args)=>commands.push([key,...args]))});
  const env=vm.createContext({Path2D:class {},Scenery:{paint:()=>({sky:{}}),glow:noop,disk:noop}});
  for (const file of ["tactics.js","sim.js","art.js","tutorial.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),env,{filename:file});
  }
  const art=env.Art;
  env.Art={...art,draw(c,id,side,size,t,moving,...args){
    commands.push(["unit",id,side,moving]);
    art.draw(c,id,side,size,t,moving,...args);
  },chargeCloud(c,event,age,...args){
    if(age>=0 && age<.96)commands.push(["blast",event.id,event.x,event.y]);
    art.chargeCloud(c,event,age,...args);
  }};
  const paint=env.Tutorial.create({width:1200,height:720,getContext:()=>pen});
  assert.equal(env.Tutorial.assistStart,14);
  assert.equal(env.Tutorial.tacticsStart-env.Tutorial.assistStart,3);
  assert.ok(env.Tutorial.steps.slice(0,env.Tutorial.tacticsStart).some(step=>step.title==="神风突击机俯冲"));
  for(const [i,step] of env.Tutorial.steps.entries()) {
    const frame=t=>{
      commands=[];
      paint(i,t);
      assert.ok(commands.some(([name])=>name==="translate"),step.title);
      assert.ok(commands.every(row=>row.every(arg=>typeof arg!=="number" || Number.isFinite(arg))),step.title);
      return commands;
    };
    const initial=frame(0);
    if(step.title==="神风突击机俯冲"){
      const raid=frame(.8).filter(row=>row[0]==="unit" && !row[2]);
      assert.ok(raid.some(([,id,,moving])=>id==="fighter" && moving));
      assert.ok(raid.some(([,id,,moving])=>id==="kamikaze" && !moving));
      const dive=frame(2);
      assert.ok(dive.some(([op,id,,moving])=>op==="unit" && id==="kamikaze" && moving));
      assert.ok(dive.some(([op,id,side])=>op==="unit" && id==="gunship" && side===1));
      const hit=frame(3), down=frame(5.2);
      const cloud=rows=>rows.filter(([op,id])=>op==="blast" && id==="kamikaze");
      assert.equal(cloud(hit).length,1);
      assert.equal(cloud(down).length,1);
      assert.ok(cloud(down)[0][2]<cloud(hit)[0][2],"AA stops the dive short");
      assert.ok(hit.some(([op,text])=>op==="fillText" && text.includes("100%")));
      assert.ok(down.some(([op,text])=>op==="fillText" && text.includes("50%")));
    }
    if(step.ids){
      assert.ok(step.ids.reduce((sum,id)=>sum+env.Sim.catalog[id].cost,0)<=1450);
      commands=[];
      paint(i,0,true);
      const labels=commands.filter(row=>row[0]==="fillText").map(row=>row[1]);
      for(const id of step.ids)assert.ok(labels.includes(env.Sim.catalog[id].name));
    }
    assert.notDeepEqual(frame(2).filter(c=>c[0]==="translate"),initial.filter(c=>c[0]==="translate"),step.title);
    for(let tick=1;tick<60;tick++) frame(tick/10);
    assert.deepEqual(frame(6),initial);
  }
});

// Run the production canvas pipeline on a recording surface. A firing turret
// supplies a numeric angle while the tactical overlay expects a set of IDs.
test("AA fire, parachutes and tactical targeting render together from both phones",()=>{
  const noop=()=>{};
  const fog=[];
  const pen=new Proxy({ createLinearGradient:(left,y,right)=>({addColorStop:(stop,color)=>{
    if(color==="#061026dd")fog.push([left+24,right-24]);
  }}),
    createRadialGradient:()=>({addColorStop:noop}), measureText:()=>({width:50}) },
    {get:(obj,key)=>obj[key]??noop});
  const env=vm.createContext({ innerWidth:900,innerHeight:410,devicePixelRatio:2,
    document:{querySelector:()=>({getContext:()=>pen})}, addEventListener:noop,
    Scenery:{paint:()=>({h:530}),glow:noop,disk:noop}, Path2D:class {} });
  for (const file of ["tactics.js","sim.js","art.js","renderer.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),env,{filename:file});
  }
  const {Sim,Renderer}=env;
  const state=Sim.create({ai:false,seed:95});
  for(const side of [0,1]){
    const view=Sim.playerView(state,side);
    Renderer.center(Sim.WIDTH-Sim.LINES[2],view,side);
    fog.length=0;
    Renderer.frame(view,side,0);
    assert.ok(fog.length);
    assert.ok(fog.every(([left,right])=>right<=Sim.WIDTH-Sim.LINES[2]));
    assert.ok(!view.units.some(u=>u.side!==side && u.line===3));
  }
  const front=Sim.WIDTH-Sim.LINES[0];
  state.units.find(u=>!u.side&&u.id==="tank").x=front-290;
  state.teams[0].energy=100;
  assert.equal(Sim.command(state,0,{type:"skill",id:"drop"}),"");
  Sim.step(state,.4);
  assert.ok(state.teams[0].drop.units.length);
  assert.ok(state.events.some(e=>e.type==="shot" && e.id==="tower" && e.ty>80));
  for(const side of [0,1]) {
    const x=side?Sim.LINES[0]:front;
    const view=side?Sim.playerView(state,side):state;
    Renderer.center(x);
    view.cruises=[{side:0,start:0,due:1.8,x:front,left:front-100,right:front+100}];
    for(const id of [null,"repair","shield","emp","cruise"]) {
      Renderer.frame(view,side,view.time,null,null,null,id?{id,position:x,valid:true}:null);
    }
  }
});
