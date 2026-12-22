const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

// Run the production canvas pipeline on a recording surface. A firing turret
// supplies a numeric angle while the tactical overlay expects a set of IDs.
test("AA fire, parachutes and tactical targeting render together from both phones",()=>{
  const noop=()=>{};
  const pen=new Proxy({ createLinearGradient:()=>({addColorStop:noop}),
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
    for(const id of [null,"repair","shield","emp"]) {
      Renderer.frame(view,side,view.time,null,null,null,id?{id,position:x,valid:true}:null);
    }
  }
});
