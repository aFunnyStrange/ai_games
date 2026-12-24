const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["tactics.js", "sim.js", "art.js", "renderer.js"].map(file =>
  new vm.Script(fs.readFileSync(path.join(__dirname, "../app/src/main/assets", file), "utf8"), {filename:file}));

// Record world-space poses and overlays while drawing through the real art code.
function fixture() {
  const noop = () => {};
  let trace, origin, dir, model;
  const pen = new Proxy({
    createLinearGradient: () => ({addColorStop: noop}), measureText: () => ({width:50}),
    translate(x,y) {origin = [x,y];},
    scale(x) {dir = x;},
    fill(path) {if (model === "carrier" && path) trace.shapes++;},
    fillRect(x,y,w,h) {
      if (trace && !model && h === 6 && w <= 10) trace.slots.push([x,w,this.fillStyle]);
    },
    stroke() {if (trace && this.strokeStyle === "#9fceff") trace.chevrons++;},
  }, {get:(obj,key) => obj[key] ?? noop});
  const env = vm.createContext({
    innerWidth:900, innerHeight:410, devicePixelRatio:2, Path2D:class {},
    document:{querySelector:()=>({getContext:()=>pen})}, addEventListener:noop,
    Scenery:{paint:()=>({h:530}),disk:noop,glow(c,x,y){trace.lights.push([x,y]);}},
  });
  for (const script of scripts) script.runInContext(env);
  const {Art,Renderer,Sim} = env;
  env.Art = {...Art, draw(...args) {
    model = args[1];
    if (model === "fighter") trace.wings.push([...origin,dir]);
    Art.draw(...args);
    model = null;
  }};
  const s = Sim.create({sandbox:true, ai:false, seed:177});
  const mid = Sim.WIDTH/2;
  s.units = [];
  for (const team of s.teams) team.sightBands = [{left:mid-100, right:mid+100}];
  Renderer.center(mid);
  function frame(side=0) {
    trace = {wings:[],lights:[],slots:[],shapes:0,chevrons:0};
    Renderer.frame(s,side,s.time);
    return trace;
  }
  return {frame,mid,s,Renderer};
}

test("launch events never draw phantom drones, real wings mirror, obey fog and cannot be selected", () => {
  const {frame,mid,s,Renderer} = fixture();
  assert.equal(s.wings.length, 0);
  s.events = [{type:"shot",id:"carrier",x:mid,y:180,tx:mid+40,ty:64,side:0,duration:.8,time:0}];
  s.time = .2;
  assert.deepEqual(frame().wings, []);
  delete s.wings; // Old snapshots can omit empty wings.
  assert.deepEqual(frame().wings, []);
  const wing = {id:"drone",uid:801,motherUid:28,side:0,hp:28,maxHp:28,x:mid+30,y:65,dir:1,back:false};
  s.wings = [wing, {...wing,uid:802,side:1,x:mid+170}, {...wing,uid:803,x:mid-900}];
  assert.deepEqual(frame().wings, [[mid+30,-65,1]]);
  assert.deepEqual(frame(1).wings, [[mid-30,-65,-1],[mid-170,-65,-1]]);
  Object.assign(wing,{x:mid-40,y:73,dir:-1,back:true});
  assert.deepEqual(frame().wings, [[mid-40,-73,-1]]);
  assert.equal(Renderer.inBox(s,0,{x1:0,y1:0,x2:900,y2:410}).length,0);
  assert.equal(Renderer.pickUnit(s,0,416,209,false),undefined);
});

test("interception spark is short-lived and invisible through fog", () => {
  const {frame,mid,s} = fixture();
  s.events = [{type:"wingLoss",id:"carrier",side:1,x:mid+170,y:58,time:0,seq:30}];
  const lit = side => frame(side).lights.some(([x,y]) => x===mid+170 && y===-58);
  s.time = .2;
  assert.equal(lit(0), false);
  assert.equal(lit(1), true);
  s.time = .41;
  assert.equal(lit(1), false);
});

test("deck and stock reflect parked, flying and rebuilding drones only for the owner", () => {
  const {frame,mid,s} = fixture();
  const ship = {id:"carrier",side:0,uid:77,x:mid,y:181,hp:325,maxHp:325,drones:10,inFlight:0,rebuild:0};
  s.units = [ship];
  const full = frame(), enemy = frame(1);
  assert.equal(full.slots.length,10);
  assert.equal(enemy.slots.length,0);
  Object.assign(ship,{drones:7,inFlight:2,rebuild:0});
  const partial = frame();
  assert.equal(full.shapes - partial.shapes,3);
  assert.equal(partial.chevrons,4);
  assert.deepEqual(partial.slots.map(([,w])=>w), Array(10).fill(10));
  assert.deepEqual(frame(1),enemy);
  Object.assign(ship,{drones:0,inFlight:10,rebuild:0});
  const airborne = frame();
  assert.equal(full.shapes - airborne.shapes,10);
  assert.equal(airborne.chevrons,20);
  assert.equal(airborne.slots.length,10);
  assert.deepEqual(frame(1),enemy);
});
