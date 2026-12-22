"use strict";

// From nightfront/: node tests/export-review.cjs --simulate
// Input is a pair of complete simulation reports, in doctrine order.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const assets = path.join(root,"app/src/main/assets");
const input = path.join(root,"build/release133/replay-data.json");
const output = path.join(root,"dist/Nightfront-1.3.3-Review.html");
const read = file => fs.readFileSync(file,"utf8").replace(/^\uFEFF/,"");
require(path.join(assets,"tactics.js"));
require(path.join(assets,"sim.js"));
fs.mkdirSync(path.dirname(output),{recursive:true});
if (process.argv.includes("--simulate")) {
  const {armoredPush} = require("./ai-benchmark.cjs");
  const data = [4,2].map(difficulty => {
    const seed=0x9e3779b9;
    const s=Sim.create({seed,difficulty}), player=armoredPush(Sim,seed,difficulty===2);
    while(s.winner===null && s.time<2100) {
      const order=player.decide(Sim.playerView(s,0));
      if(order) assert.equal(Sim.command(s,0,order),"");
      Sim.step(s,1);
    }
    assert.notEqual(s.winner,null);
    const report=Sim.report(s);
    console.log(s.winner,s.time,report.teams.map(t=>t.peakIncome),report.events.filter(e=>e.text.includes("攻破")));
    return {...report,side:0,outcome:s.winner,date:Date.now(),duration:s.time,difficulty};
  });
  fs.mkdirSync(path.dirname(input),{recursive:true});
  fs.writeFileSync(input,JSON.stringify(data));
}
const reports = JSON.parse(read(input));
assert.equal(reports.length,2,"Expected the armor/air and high-production simulations");
for (const game of reports) {
  assert.ok([0,1].includes(game.side) && [0,1,2].includes(game.outcome));
  assert.ok(Number.isFinite(game.duration) && game.duration>0);
  assert.ok(game.history.length>1 && game.teams.length===2 && Array.isArray(game.events));
  assert.ok(game.history[0].time===0 && Math.abs(game.history.at(-1).time-game.duration)<.1);
}
const names = objects => Object.fromEntries(Object.entries(objects).map(([id,d])=>[id,{name:d.name}]));
const meta = {
  catalog:names(Sim.catalog), difficulties:Sim.difficulties.map(d=>({name:d.name})),
  skills:names(Tactics.skills),
};
const styles=read(path.join(assets,"style.css"));
const art=read(path.join(assets,"art.js"));
// Keep the game renderer and its validation. Only substitute the storage
// backend, which is populated exclusively from the embedded simulations.
const review=read(path.join(assets,"review.js")).replaceAll("localStorage.","demoStorage.");
const embedded=value=>JSON.stringify(value).replaceAll("<","\\u003c");

function mount(games,meta) {
  const q=sel=>document.querySelector(sel);
  const cards=Array.from(document.querySelectorAll("[data-simulation]"));
  const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,"0")).join(":");
  const sideName=(game,side)=>side===game.side?"我方":"敌方";
  let selected=0;

  function paint(index) {
    const canvas=cards[index].querySelector("canvas");
    const c=canvas.getContext("2d");
    const draw=(id,x,y,size,color)=>{
      c.save();
      c.translate(x,y);
      Art.draw(c,id,0,size,0,false,0,true,color);
      c.restore();
    };
    if(index===0) {
      draw("fortress",169,66,141,"#85bcdb");
      draw("apocalypse",85,138,149,"#d3e9f7");
      draw("fighter",57,42,71,"#5990b7");
    } else {
      draw("factory",134,120,120,"#5990b7");
      draw("mine",59,138,113,"#bddcf1");
      draw("prismTank",186,140,94,"#d3e9f7");
    }
  }

  cards.forEach((card,i)=>{
    const game=games[i];
    card.querySelector(".level").textContent=(meta.difficulties[game.difficulty]?.name||"联机")+" · "+clock(game.duration);
    const result=card.querySelector(".outcome");
    const won=game.outcome===game.side;
    result.textContent=game.outcome===2?"战平":won?"胜利":"战败";
    result.classList.toggle("won",won);
    card.querySelector(".peak").textContent="收入峰值　"+game.teams[game.side].peakIncome+" 金/秒";
    paint(i);
  });

  function render(id,title,body) {
    cards.forEach((card,i)=>card.setAttribute("aria-pressed",String(i===selected)));
    const container=q("#dialog");
    container.innerHTML=body;
    // Both simulation buttons include the current outcome, difficulty and
    // duration. The game's date picker is for a personal match history only.
    container.querySelector(".reportPicker")?.remove();
    const game=games[selected];
    const jumps=q("#milestones");
    jumps.replaceChildren();
    const graph=container.querySelector("#trendGraph");
    if(graph) {
      const breaches=game.events.filter(e=>/攻破第\s*\d+\s*道防线/.test(e.text));
      if(breaches.length) {
        const tag=document.createElement("span");
        tag.textContent="破线时刻";
        jumps.append(tag);
        for(const e of breaches) {
          const jump=document.createElement("button");
          jump.dataset.moment=String(e.time);
          jump.className=e.side===game.side?"own":"opponent";
          jump.textContent=clock(e.time)+"　"+sideName(game,e.side)+e.text.replaceAll(" ","");
          jumps.append(jump);
        }
      }
    }
    q("#footnote").textContent=graph?"旗标代表破线与决战。双指或 ± 缩放，放大后横滑平移。底部总览可拖动，方向键逐点查看。":
      q(".eventReport")?"点击任一战况，跳转至曲线的最近采样点。":q(".unitReport")?"点击列名可按双方不同指标排序。":"在面板内上下滚动，查看完整数据。";
  }
  document.addEventListener("click",e=>{
    const el=e.target.closest("button");
    if(!el)return;
    const {simulation}=el.dataset;
    if(simulation!==undefined) {
      const offset=Number(simulation)-selected;
      if(!offset)return;
      selected=Number(simulation);
      BattleReview.select({offset});
      return;
    }
    BattleReview.select(el.dataset);
  });
  BattleReview.open(render);
  BattleReview.select({analysis:"trends"});
}

const extras=`
*{touch-action:manipulation}
body{min-height:100vh;overflow:auto;background:radial-gradient(ellipse 80% 75% at 65% 0,#13365990,transparent),linear-gradient(150deg,#071123,#040915);font:500 16px/1.45 system-ui,"Microsoft YaHei",sans-serif;letter-spacing:.015em}
body:before{content:"";pointer-events:none;position:fixed;inset:0;background:linear-gradient(90deg,#658bc608 1px,transparent 1px),linear-gradient(#658bc608 1px,transparent 1px);background-size:44px 44px}
#stage{position:relative;margin:0 auto;width:min(1160px,94vw);padding:clamp(18px,3.3vh,40px) 0 24px}
.heading,.simRow,.capsule,.slot,.details,.masthead,#milestones{display:flex;align-items:center}
.heading{justify-content:space-between;gap:20px;margin-bottom:clamp(12px,2.3vh,22px)}
.heading h1{margin:0;width:auto;font-size:clamp(20px,2vw,29px);font-weight:760;letter-spacing:.065em;filter:none}
.masthead{font:italic 800 11px/1.4 Arial,sans-serif;color:var(--gold);letter-spacing:.26em;margin-bottom:4px}
.masthead i{width:5px;height:12px;background:var(--gold);transform:skew(-19deg);margin-right:2px}
.masthead i:last-child{margin-right:10px}
.capsule{color:#b4cde4;font-size:13px;gap:10px;font-weight:570}
.capsule span{padding:4px 10px;border-radius:5px;border:1px solid #c9a85188;color:var(--gold);background:#7045113d}
.simRow{gap:14px}
.slot{flex:1 1 0;justify-content:flex-start;gap:16px;padding:14px 18px;border-radius:12px;border:1px solid #33516d9e;background:linear-gradient(120deg,#132d45,#0c1e34);text-align:left;overflow:hidden;font-size:16px}
.slot:hover{border-color:#81b7dc}
.slot[aria-pressed=true]{background:linear-gradient(120deg,#15434f,#122c43);border-color:var(--cyan);box-shadow:inset 0 0 0 1px #57ffdc42}
.slot[aria-pressed=true]:after{content:"";position:absolute;left:0;top:22%;height:56%;width:3px;border-radius:0 3px 3px 0;background:var(--cyan)}
.slot .choice{color:#8eaec9;font:italic 780 25px Arial}
.slot[aria-pressed=true] .choice{color:var(--cyan)}
.slot strong{font-weight:750;display:block;font-size:clamp(16px,1.6vw,21px);letter-spacing:.035em}
.details{font-size:13px;color:#d4e6f5;gap:8px;font-weight:540;margin-top:4px;line-height:1.3;flex-wrap:wrap;font-variant-numeric:tabular-nums}
.outcome{color:#ff8c7d}
.outcome.won{color:var(--cyan)}
.peak{color:#a8c0d4;font-weight:450;border-left:1px solid #45718d;padding-left:9px}
.slot canvas{width:clamp(78px,9vw,130px);height:auto;position:absolute;right:3%;opacity:.92}
#dialog:has(#review),#dialog{width:100%;padding:0 clamp(12px,2.2vw,32px) 18px;border-radius:14px;border-color:#2a4965;background:linear-gradient(145deg,#112640,#0a1628 68%);margin:16px auto 0;box-shadow:0 15px 40px #0003}
#review{--small:14px;--tap:43px;--pad:8px;--bar:40px;font-size:16px}
#review nav{height:clamp(48px,6vh,66px);margin:0 0 16px;gap:0}
#review nav button{font-size:16px;border-bottom-color:#35506b88;font-weight:620;letter-spacing:.04em}
#review nav button.active{border-color:var(--cyan);background:linear-gradient(#36e6cb04,#36e6cb14)}
#review nav button:hover,.axes button:hover,.reportTools button:hover,.rosterHead button:hover,.reportEvent:hover{color:white;background:#306c816e}
.reportPanel{height:clamp(410px,54vh,590px)}
.reviewTimeline{grid-template-rows:var(--bar) var(--tap) minmax(170px,1fr) 41px 24px;gap:12px}
.axes{gap:5px}
.axes button{font-size:14px}
#reading{gap:8px;font-size:17px}
#readTime{min-width:162px}
#reading b{padding:0}
.timeStep button,.plotTools button{font-size:21px;min-width:43px}
.plotTools #scaleReset{min-width:60px}
.plotTools span{min-width:44px}
.plot{font-size:13px;padding-right:10px}
.ticks{width:79px;padding-right:12px}
#ownDot,#foeDot{width:11px;height:11px}
#milestones{font-size:13px;display:flex;gap:10px;flex-wrap:wrap;padding-top:10px;margin-top:4px;color:#b0c8df}
#milestones:empty{display:none}
#milestones button{font-weight:500;padding:6px 10px;border-radius:5px;background:#23364a;border:1px solid #80a2bb4b;height:34px}
#milestones button:hover{border-color:currentColor}
#milestones .own{color:var(--cyan)}
#milestones .opponent{color:#ffa193}
#footnote{font-size:13px;color:#91acc7;margin:11px 0 0;text-align:center}
.compareKey{line-height:1.5;padding:8px 18px;font-size:14px}
.duo,.rosterRow{min-height:45px;font-size:15px}
.duo b,.rosterRow b{font-size:16px}
.duo i{height:7px}
.rosterHead,.rosterHead button{font-size:14px}
.reportEvent{min-height:44px;font-size:15px;padding:8px 15px}
.period{font-size:14px;padding:7px 16px}
.reportTools button{padding-inline:16px}
@media(max-width:980px){
#review{--small:13px;font-size:15px}
.slot{gap:10px;padding:14px}
.slot canvas{width:75px;right:8px}
.slot .choice{font-size:19px}
.details{font-size:12px}
.axes button{font-size:12px}
.axes{gap:3px}
#reading,#readTime{font-size:14px}
#readTime{min-width:130px}
.timeStep button,.plotTools button{min-width:36px}
.plotTools #scaleReset{min-width:48px}
.plotTools span{min-width:36px}
.rosterRow b,.rosterHead button,.rosterRow{font-size:13px}
}
@media(max-width:840px){
.slot canvas{display:none}
.reportTools button{padding-inline:9px}
#milestones{gap:6px}
#milestones button{padding:5px 7px;font-size:12px}
}
@media(max-width:760px){
#stage{width:95vw;padding-top:16px}
#review{--small:12px;--bar:35px;font-size:13px}
.heading{margin-inline:4px;gap:4px}
.heading h1{font-size:19px}
.capsule{font-size:11px}
.capsule span{padding:4px 6px}
.capsule b,.slot .choice,.peak{display:none}
.simRow{gap:7px}
.slot{padding:10px;flex:1 1 50%;border-radius:9px}
.slot strong{font-size:15px}
.details{font-size:12px;gap:5px}
#dialog:has(#review){margin-top:10px;padding:0 10px 12px}
#review nav{height:48px;margin-bottom:12px}
#review nav button{font-size:13px;letter-spacing:0}
.reportPanel{height:clamp(410px,61vh,580px)}
.reportPanel:has(.plot){height:clamp(500px,65vh,570px)}
.reviewTimeline{grid-template-rows:auto auto minmax(170px,1fr) 37px auto;gap:9px}
.axes{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#reading{display:grid;grid-template-columns:1fr auto 1fr}
#reading b,#readTime{font-size:13px;min-width:0}
.timeStep{gap:4px}
.plotTools{grid-column:1/-1;justify-content:center;gap:8px}
.plotTools button{min-width:55px}
.plotTools #scaleReset{min-width:70px}
.plot{font-size:11px;padding:0 7px 1.6em 0}
.ticks{width:51px;padding-right:7px}
.reportMemo{grid-template-columns:1fr 1fr}
#plotHint{grid-row:2;grid-column:1/-1}
#milestones span{width:100%;text-align:left}
.reportEvent{padding:8px 5px;font-size:13px}
.duo,.compareKey,.duo b{font-size:12px;letter-spacing:0}
.duo{grid-template-columns:16% 1fr 25% 1fr 16%}
.reportTools{flex-wrap:wrap;gap:5px}
.reportTools button{flex:auto;padding-inline:4px}
.reportTools small{text-align:left;flex:1 1 100%}
.rosterRow b,.rosterHead button,.rosterRow{font-size:12px}
}
@media(max-width:550px){
.rosterRow{grid-template-columns:22% 24% 31% 23%;grid-template-rows:1fr 1fr;min-height:60px;border-bottom:1px solid #3e5a782e}
.rosterRow>:nth-child(4){grid-column:1;grid-row:1/3}
.rosterRow>:nth-child(1),.rosterRow>:nth-child(7){grid-column:2}
.rosterRow>:nth-child(2),.rosterRow>:nth-child(6){grid-column:3}
.rosterRow>:nth-child(3),.rosterRow>:nth-child(5){grid-column:4}
.rosterRow>:nth-child(n+5){grid-row:2}
.rosterHead{min-height:68px}
.rosterHead button:nth-child(-n+3){color:var(--cyan)}
.rosterHead button:nth-child(n+5){color:var(--red)}
.rosterHead button.sorted{color:var(--gold)}
.reportEvent{grid-template-columns:minmax(0,1fr) 15% minmax(0,1fr);font-size:12px}
}
`;
const cards=["装甲空军推进","高产反攻"].map((title,index)=>
  `<button data-simulation="${index}" class="slot" aria-pressed="${index===0}"><span class="choice">0${index+1}</span>
  <span><strong>${title}</strong><span class="details"><span class="level"></span><b class="outcome"></b><span class="peak"></span></span></span>
  <canvas width="246" height="152" aria-hidden="true"></canvas></button>`).join("\n");
const html=`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>夜幕战线 · 模拟对局复盘</title>
<style>
${styles}
${extras}
</style>
</head>
<body>
<div id="stage">
  <div class="heading">
    <div><div class="masthead"><i></i><i></i><i></i>NIGHTFRONT　/　1.3.3</div><h1>夜幕战线 · 战后复盘</h1></div>
    <div class="capsule"><b>离线示例</b><span>两局均为模拟</span></div>
  </div>
  <div class="simRow" role="group" aria-label="切换模拟对局">${cards}</div>
  <section id="dialog" aria-label="复盘数据"></section>
  <div id="milestones"></div><p id="footnote"></p>
  <noscript>请使用支持 JavaScript 的浏览器查看这份离线复盘。</noscript>
</div>
<script type="application/json" id="demo">${embedded(reports)}</script>
<script>
${art}
(() => {
  "use strict";
  const data=document.querySelector("#demo").textContent;
  const demoStorage=Object.freeze({getItem:()=>data,setItem(){}});
  const Sim=${embedded(meta)};
  const Tactics={skills:Sim.skills};
  ${review}
  (${mount.toString()})(JSON.parse(data),Sim);
})();
</script>
</body></html>
`;
assert.doesNotMatch(html,/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/);
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html,"utf8");
console.log("Exported",output,"("+Buffer.byteLength(html)+" bytes)");
