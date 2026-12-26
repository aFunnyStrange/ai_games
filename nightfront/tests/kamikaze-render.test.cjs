const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["tactics.js","sim.js","art.js","renderer.js"].map(file =>
  new vm.Script(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),{filename:file}));

// Follow the Canvas transform stack to compare the actual drawn cannon with
// its tracer in screen space, including the guest's mirrored battlefield.
function fixture() {
  let m = [1,0,0,1,0,0], trace;
  const stack=[], noop=()=>{};
  const at = (x,y) => [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
  const pen = new Proxy({
    save(){stack.push(m);}, restore(){m=stack.pop();},
    setTransform(...args){m=args;},
    translate(x,y){
      m=[...m.slice(0,4),...at(x,y)];
      if(trace && x===53 && y===17)trace.muzzle=at(0,0);
      if(trace && x===56 && y===14){trace.propeller=at(0,0);trace.scale=Math.hypot(m[0],m[1]);}
    },
    scale(x,y){m=[m[0]*x,m[1]*x,m[2]*y,m[3]*y,m[4],m[5]];},
    rotate(angle){
      const [a,b,c,d,x,y]=m, u=Math.cos(angle),v=Math.sin(angle);
      m=[a*u+c*v,b*u+d*v,c*u-a*v,d*u-b*v,x,y];
    },
    createLinearGradient:()=>({addColorStop:noop}),measureText:()=>({width:50}),
    fill(p){if(trace && p?.source)trace.paths.push(p.source);},
  },{get:(obj,k)=>obj[k]??noop});
  const env=vm.createContext({
    innerWidth:1520,innerHeight:800,devicePixelRatio:1,addEventListener:noop,
    Path2D:class {constructor(source){this.source=source;}},
    document:{querySelector:()=>({getContext:()=>pen})},
    Scenery:{paint:()=>({h:530}),disk:noop,glow(c,x,y,r,ink){
      if(ink==="#ffba41")trace.tracer=at(x,y);
      if(ink==="#ffc659")trace.spark=at(x,y);
      if(ink==="#ff9623")trace.clouds.push(at(0,0));
    }},
  });
  for(const script of scripts)script.runInContext(env);
  const {Art,Renderer,Sim}=env, s=Sim.create({ai:false,sandbox:true,seed:90}), mid=Sim.WIDTH/2;
  Renderer.center(mid);
  s.units=[];
  for(const team of s.teams)team.sightBands=[{left:mid-460,right:mid+460}];
  function frame(side){
    trace={paths:[],clouds:[]};
    Renderer.frame(side?Sim.playerView(s,side):s,side,s.time);
    assert.equal(stack.length,0);
    return trace;
  }
  function icon(id){
    trace={paths:[]};
    Art.draw(pen,id,0,60,0,false,0,true);
    return trace.paths;
  }
  return {s,mid,frame,icon,Sim,Art};
}

test("the propeller aircraft has its own silhouette and fires from its tilted cannon on both screens",()=>{
  const {s,mid,frame,icon,Sim,Art}=fixture();
  assert.equal(Art.widths.kamikaze,Sim.catalog.kamikaze.width);
  assert.ok(icon("kamikaze").length);
  assert.notDeepEqual(icon("kamikaze"),icon("fighter"));
  const jet={id:"kamikaze",uid:55,side:0,x:mid,y:149,hp:185,maxHp:185,ramming:true,moving:true};
  s.units=[jet];
  s.time=.02;
  for(const angle of [.61,-.4]){
    jet.diveAngle=angle;
    const origin={id:jet.id,uid:jet.uid,side:0,time:0,automatic:true};
    s.events=[
      {...origin,type:"shot",seq:1,x:mid+23,y:158,platformX:mid,platformY:jet.y,
        diveAngle:angle,tx:mid+180,ty:angle>0?14:198,duration:.1},
      {...origin,type:"hit",seq:2,x:mid+170,y:90},
    ];
    for(const side of [0,1]){
      const {muzzle,tracer,propeller,spark,scale}=frame(side);
      assert.ok(spark && propeller && muzzle && tracer);
      assert.ok(Math.hypot(muzzle[0]-tracer[0],muzzle[1]-tracer[1])<1e-6);
      const dx=(propeller[0]-muzzle[0])*(side?-1:1);
      const dy=propeller[1]-muzzle[1];
      assert.ok(Math.abs(Math.hypot(dx,dy)-scale*Math.hypot(3,3))<1e-6);
      assert.equal(dx>-dy,angle>0);
    }
  }
  s.teams[1].sightBands=[];
  const hidden=frame(1);
  assert.ok(!hidden.tracer && !hidden.propeller && !hidden.muzzle && !hidden.spark);
});

test("one burst per aerial impact or interception at the actual projected altitude",()=>{
  const {s,mid,frame,Sim}=fixture();
  for(const [charge,y] of [["contact",18],["shot",185]]){
    const origin={id:"kamikaze",uid:51,side:0,x:mid,y,time:0,ram:true};
    s.events=[
      {...origin,type:"hit",seq:1,radius:Sim.catalog.kamikaze.ramRadius},
      {...origin,type:"death",seq:2,charge},
    ];
    s.time=.05;
    const height=y<=78?y:78+(y-78)*(349/1.65-78)/163;
    for(const side of [0,1]){
      const {clouds}=frame(side);
      assert.equal(clouds.length,1);
      assert.ok(Math.abs(clouds[0][1]-(531-height*1.65))<1e-6);
    }
    s.time=1;
    assert.equal(frame(0).clouds.length,0);
  }
});
