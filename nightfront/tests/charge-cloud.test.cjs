"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function fixture() {
  const idle=[], sheets=[], screenDraws=[], atlasPixels=[];
  const noop=()=>{};
  function pen(surface) {
    const stack=[];
    return new Proxy({
      globalAlpha:1,
      save(){stack.push(this.globalAlpha);},
      restore(){this.globalAlpha=stack.pop();},
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
      putImageData(im){atlasPixels.push(im.data);},
      drawImage(source,...coords){
        if(!sheets.includes(source))return;
        if(surface)surface.draws++;
        else screenDraws.push({source,alpha:this.globalAlpha});
        assert.ok(coords.every(Number.isFinite));
      },
      createLinearGradient:()=>({addColorStop:noop}),measureText:()=>({width:50}),
    },{get:(obj,k)=>obj[k]??noop});
  }
  const screen=pen(null);
  const env=vm.createContext({
    Math,performance,innerWidth:900,innerHeight:410,devicePixelRatio:2,Path2D:class {},
    Scenery:{paint:()=>({h:530}),disk:noop,glow:noop},addEventListener:noop,
    requestIdleCallback:fn=>idle.push(fn),
    document:{
      querySelector:()=>({getContext:()=>screen}),
      createElement(){
        const sheet={draws:0,getContext:()=>pen(sheet)};
        sheets.push(sheet);
        return sheet;
      },
    },
  });
  for(const file of ["tactics.js","sim.js","art.js","renderer.js"])
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),env,{filename:file});
  function drain(){
    let calls=0;
    while(idle.length){
      // Force the warmup to yield at every available slice.
      idle.shift()({timeRemaining:()=>0});
      assert.ok(++calls<200);
    }
    return calls;
  }
  return {screen,screenDraws,sheets,atlasPixels,drain,...env};
}

test("idle work bakes only the noise texture, then 120 simultaneous bursts share a frame",()=>{
  const {screen,screenDraws,sheets,atlasPixels,drain,Art}=fixture();
  assert.ok(drain()>1);
  assert.equal(sheets.length,1);
  assert.equal(atlasPixels.length,1);
  assert.ok(atlasPixels[0].some((v,i)=>i%4===3 && v>0 && v<255));
  const event={id:"kamikaze",ram:true,x:360,y:125,seq:1};
  Art.chargeCloud(screen,event,.3);
  assert.equal(sheets.length,2);
  const frame=sheets[1], layers=frame.draws;
  assert.ok(layers>20);
  for(let i=1;i<120;i++)Art.chargeCloud(screen,{...event,x:360+i,seq:i+1},.3);
  assert.equal(frame.draws,layers);
  assert.equal(screenDraws.filter(d=>d.source===frame).length,120);
  for(let i=0;i<60;i++)Art.chargeCloud(screen,event,i/60);
  assert.equal(sheets.length,30); // one atlas plus 29 time samples
  assert.ok(sheets.reduce((n,c)=>n+c.width*c.height*4,0)<10*1024*1024);
  assert.ok(screenDraws.at(-1).alpha<.05);
  assert.equal(screen.globalAlpha,1);
});

test("a chain reaction before warmup draws immediately and coalesces only nearby bursts",()=>{
  const {screenDraws,sheets,drain,Renderer,Sim}=fixture();
  const s=Sim.create({ai:false,seed:177,sandbox:true});
  s.units=[];
  const center=Sim.WIDTH/2;
  Renderer.center(center);
  s.time=.3;
  s.events=Array.from({length:120},(_,i)=>({
    id:"ram",seq:i+1,type:"death",charge:"shot",x:center+Math.floor(i/40)*96,y:0,side:0,time:0,
  }));
  Renderer.frame(s,0,s.time);
  assert.equal(sheets.length,2);
  assert.equal(screenDraws.filter(d=>d.source===sheets[1]).length,3);
  assert.equal(s.events.length,120);
  drain();
  assert.equal(sheets.length,2);
});
