"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const scripts=["tactics.js","sim.js","review.js"].map(file=>
  new vm.Script(readFileSync(path.join(__dirname,"../app/src/main/assets",file),"utf8"),{filename:file}));

function report(side=0) {
  const at=(time,side)=>({damage:time*(side?3:2),income:time+(side?9:4),hp:7600,army:side?8:3});
  const history=Array.from({length:481},(_,i)=>({time:i*5,teams:[at(i*5,0),at(i*5,1)]}));
  const common={...at(2400,0),orders:{sapper:2},byUnit:{sapper:90},killsByUnit:{sapper:5},
    lossesByUnit:{sapper:6},dealtValueByUnit:{sapper:831},lostValueByUnit:{sapper:240},repairsByUnit:{supply:50}};
  return {side,outcome:1,difficulty:4,duration:2400,date:1000,history,
    teams:[common,{...common,...at(2400,1),byUnit:{sapper:710,fortress:1200},
      killsByUnit:{sapper:4,fortress:1},lossesByUnit:{sapper:3},repairsByUnit:{repair:77}}],
    events:[{time:0,side:0,text:"首次生产矿场"},{time:31,side:1,text:"发动铁幕"},
      {time:31,side:0,text:"发动抢修"},{time:45,side:2,text:"决战 <img src=x>"},
      {time:61,side:0,text:"攻破第 1 道防线"},{time:2400,side:1,text:"战斗结束"}]};
}

function viewer(initial=[report()]){
  const nodes=new Map();
  const $=key=>{
    if(!nodes.has(key))nodes.set(key,{style:{},setPointerCapture(){},getBoundingClientRect(){return {left:0,width:400};}});
    return nodes.get(key);
  };
  let body,stored=JSON.stringify(initial);
  const env=vm.createContext({document:{querySelector:$},localStorage:{getItem:()=>stored,setItem:(k,v)=>{stored=v;}}});
  scripts.forEach(script=>script.runInContext(env));
  const {BattleReview:b,Sim}=env;
  const open=()=>b.open((_,title,html)=>{body=html;});
  open();
  return {$,select:b.select,open,html:()=>body,Sim,save:b.save,records:()=>JSON.parse(stored)};
}

test("40 minute chart retains both endpoints, pans and changes metrics without losing the time window",()=>{
  const {$,select}=viewer();
  select({analysis:"trends"});
  const chart=$("#trendGraph");
  assert.match($("#readTime").textContent,/40:00/);
  assert.match($("#readOwn").textContent,/2,404/);
  assert.equal($("#scaleOut").disabled,true);
  chart.onpointerdown({pointerId:1,clientX:200});
  chart.onpointerup({type:"pointerup",pointerId:1,clientX:200});
  assert.match($("#readTime").textContent,/20:00/);
  select({scale:"in"});
  assert.equal($("#timeWindow").style.width,"50%");
  assert.equal($("#timeWindow").style.left,"25%");
  chart.onpointerdown({pointerId:2,clientX:200});
  chart.onpointermove({pointerId:2,clientX:100});
  chart.onpointerup({type:"pointerup",pointerId:2,clientX:100});
  assert.equal($("#timeWindow").style.left,"37.5%");
  assert.match($("#readTime").textContent,/25:00/);
  select({axis:"damage"});
  assert.equal($("#timeWindow").style.left,"37.5%");
  assert.match($("#readTime").textContent,/25:00.*伤害/);
  assert.match($("#readOwn").textContent,/3,000/);
  assert.match($("#readFoe").textContent,/4,500/);
  select({step:"1"});
  assert.match($("#readTime").textContent,/25:05/);
  $("#trendGraph").onkeydown({key:"End",preventDefault(){}});
  assert.match($("#readTime").textContent,/40:00/);
  select({scale:"all"});
  assert.equal($("#timeWindow").style.width,"100%");
  assert.equal($("#timeWindow").style.left,"0%");
});

test("pinch zoom is anchored at the fingers, the overview track scrolls, and events jump to the closest sample",()=>{
  const {$,select,html}=viewer([report(1)]);
  select({analysis:"trends"});
  const chart=$("#trendGraph");
  chart.onpointerdown({pointerId:1,clientX:100});
  chart.onpointerdown({pointerId:2,clientX:200});
  chart.onpointermove({pointerId:2,clientX:300});
  chart.onpointerup({pointerId:2,clientX:300,type:"pointerup"});
  chart.onpointerup({pointerId:1,clientX:100,type:"pointerup"});
  assert.equal($("#zoomValue").textContent,"2×");
  assert.equal($("#timeWindow").style.left,"12.5%");
  const track=$("#timeTrack");
  track.onpointerdown({pointerId:4,clientX:120});
  track.onpointermove({pointerId:4,clientX:300});
  track.onpointercancel();
  assert.equal($("#timeWindow").style.left,"50%");
  select({analysis:"events"});
  assert.match(html(),/战场.*&lt;img src=x&gt;/);
  select({category:"skills"});
  assert.match(html(),/发动铁幕.*00:31.*发动抢修/);
  assert.doesNotMatch(html(),/首次生产|攻破/);
  select({moment:"31"});
  assert.equal($("#zoomValue").textContent,"2×");
  assert.match($("#readTime").textContent,/00:30/);
  assert.match($("#plotHint").textContent,/00:31/);
  assert.match($("#lastOwn").textContent,/发动铁幕/);
  assert.match($("#lastFoe").textContent,/发动抢修/);
  assert.match($("#readOwn").textContent,/39/);
  assert.match($("#readFoe").textContent,/34/);
});

test("per-unit statistics use the guest's perspective and expose lossless kills, value and support",()=>{
  const {html,select}=viewer([report(1)]);
  select({analysis:"roster"});
  assert.match(html(),/4 \/ 3.*1\.33.*自爆兵.*0\.83.*5 \/ 6/);
  assert.match(html(),/无损.*空中堡垒/);
  select({rank:"0-1"});
  assert.ok(html().indexOf("自爆兵")<html().indexOf("空中堡垒"));
  select({detail:"value"});
  assert.match(html(),/831.*240.*3\.46.*自爆兵/);
  select({detail:"output"});
  assert.match(html(),/77.*抢修/);
  assert.match(html(),/维修补给.*50/);
  assert.match(html(),/9\.9%.*自爆兵.*1\.9%/);
});

test("a malformed old entry cannot mask a valid legacy game or invent per-unit losses",()=>{
  const old=report();
  for(const team of old.teams){
    for(const key of Object.keys(team))if(key.endsWith("ByUnit"))delete team[key];
  }
  const {select,html}=viewer([null,old]);
  select({analysis:"roster"});
  assert.match(html(),/旧战报.*未记录/);
  assert.doesNotMatch(html(),/data-detail="battle"|data-detail="value"/);
  assert.match(html(),/自爆兵/);
  assert.match(html(),/1,200.*空中堡垒|空中堡垒.*1,200/);
  assert.match(html(),/伤害占比/);
  assert.match(html(),/1 \/ 1/);
});

test("long reports round trip through the same bounded and sanitized local history",()=>{
  const {Sim,save,records}=viewer([]);
  const incoming=report();
  incoming.teams[0].byUnit["<fake>"]=12;
  incoming.teams[0].killsByUnit.unknown=14;
  incoming.teams[0].repairsByUnit.strike=Infinity;
  const match={report:incoming,winner:incoming.outcome,time:incoming.duration};
  assert.equal(save(match,1,false),true);
  const first=records()[0];
  assert.equal(first.history.length,481);
  assert.equal(first.history[0].time,0);
  assert.equal(first.side,1);
  assert.deepEqual(first.teams[0].byUnit,{sapper:90});
  assert.deepEqual(first.teams[0].killsByUnit,{sapper:5});
  assert.deepEqual(first.teams[0].repairsByUnit,{supply:50});
  assert.ok(Sim.catalog.sapper);
});
