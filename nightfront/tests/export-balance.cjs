"use strict";

// node tests/export-balance.cjs build/first.json [build/second.json ...]
// --preview writes only to build/ and defaults to the 1.3.2 baseline.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {parseArgs} = require("node:util");
const root = path.resolve(__dirname,"..");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {values:{preview=false,baseline,single,help,openings},positionals:files}=parseArgs({
  options:{preview:{type:"boolean"},baseline:{type:"string",multiple:true},
    single:{type:"boolean"},openings:{type:"string"},help:{type:"boolean",short:"h"}},allowPositionals:true
});
if(help){
  console.log(`node tests/export-balance.cjs [选项] 本版.json [本版补充.json ...]
输入为 ai-ladder.cjs --output 写出的对局数组。相对路径从 nightfront 目录解析。
默认读取 build/release132/complete.json 中已有的基线文件，缺失时仅显示本版。
  --single           忽略基线，只显示本版
  --baseline 文件    自定义 1.3.2 基线，可多次指定，替换默认基线
  --openings 文件    附上 early-orders.cjs --json 生成的开局对照
  --preview          输出到 build，省略本版数据时仅预览基线
正式文件写入 dist/Nightfront-1.3.3-Balance.html。同一难度、脚本和种子采用最后一份。`);
  process.exit(0);
}
assert.ok(!(single&&baseline),"--single 与 --baseline 不能同时使用");
const baseFiles = single?[]:baseline??["build/release132/complete.json"]
    .filter(file=>fs.existsSync(path.join(root,file)));
const previewBaseline=preview&&!files.length;
if(previewBaseline) files.push(...baseFiles);
assert.ok(files.length, "请提供至少一份本版的模拟 JSON 数组，或运行 --help 查看导出方法");
const version=previewBaseline?"1.3.2":"1.3.3";
const output = path.join(root,preview?"build":"dist","Nightfront-1.3.3-Balance.html");
const plans = {
  casual:["常规操作","开局建 4～6 座矿场、2～3 座工厂和 2～3 座工事。每隔 1～3 秒尝试一次操作，受压时补兵。"],
  assault:["步坦突击","步兵班配合坦克、战斗机和轰炸机，分批推进。防线受压时留兵防守。"],
  airarmor:["装甲空军","攒 2～3 辆坦克和 2～3 架飞机出击，占地后扩建矿场和工厂。"],
  combined:["混编攻城","持续扩产，派兵抢补给。用坦克掩护炮兵攻城，根据敌情补充防空火力并施放技能。"],
  expansion:["高产反攻","先出装甲和空军，再交替扩建与补兵。即使被迫后撤，也尝试扩建到 32 座矿场、20 座工厂。"],
  random:["随机生产","每隔一至三秒尝试一次操作。扩产之余，从买得起、已冷却的部队卡中随机挑选，偏好随开局改变。"],
  fallback:["廉价补位","优先购买三种主力。主力仍在冷却或钱不够时，用不超过 175 金的战斗部队顶线。单独命令自爆编队。"]
};
const levels = ["简单","中等","困难","精英","噩梦"];
const results = {win:"胜",loss:"负",draw:"平",timeout:"未决"};
const key = r=>[r.level,r.plan,r.seed].join("-");
function load(paths) {
  const map = new Map();
  for(const file of paths) {
    const buf=fs.readFileSync(path.resolve(root,file));
    const rows=JSON.parse(buf.toString(buf.readUInt16LE(0)===0xfeff?"utf16le":"utf8").replace(/^\uFEFF/,""));
    assert.ok(Array.isArray(rows),file+" 应为对局数组");
    for(const row of rows) {
      const {plan,level,seed,result,duration,hp,contact,breakthroughs,telemetry}=row;
      assert.ok(Object.hasOwn(plans,plan) && Number.isInteger(level) && levels[level] &&
        Number.isInteger(seed) && Object.hasOwn(results,result),file+" 对局信息有误 "+key(row));
      const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
      assert.ok(Number.isFinite(duration) && duration>0 && pair(hp));
      assert.ok(contact==null || Number.isFinite(contact)&&contact>=0&&contact<=duration);
      assert.ok(breakthroughs.every(b=>Number.isFinite(b[0])&&[0,1].includes(b[1])&&[1,2,3].includes(b[2])));
      assert.ok(telemetry.every(t=>Number.isFinite(t.time)&&["income","rate","army","edge"].every(k=>pair(t[k]))));
      const id=key(row);
      if(map.has(id))console.warn("重复对局，采用最后一份",id);
      let orders;
      if ((plan==="random" || plan==="fallback") && row.purchases) {
        const choices=Object.entries(row.purchases).filter(([unit])=>Sim.catalog[unit]?.speed)
          .sort((a,b)=>b[1]-a[1]);
        assert.equal(choices.reduce((n,[,count])=>n+count,0),row.orders);
        orders={total:row.orders,types:choices.length,common:choices.slice(0,3).map(([unit,n])=>Sim.catalog[unit].name+" ×"+n),
          main:row.mainOrders,cooldown:row.filling.cooldown,short:row.filling.gold};
        if(plan==="fallback")assert.equal(orders.main+orders.cooldown+orders.short,orders.total);
      }
      map.set(id,{plan,level,seed,result,duration,hp,contact,breakthroughs,telemetry,orders});
    }
  }
  return map;
}
const old = load(previewBaseline?[]:baseFiles), fresh = load(files);
assert.ok(fresh.size, "未找到对局");
const rows = [...fresh.values()].sort((a,b)=>a.level-b.level || a.seed-b.seed);
const matches = rows.map(current=>({current,previous:old.get(key(current))}));
const matched = matches.filter(m=>m.previous).length;

function openingStudy(file) {
  if(!file)return "";
  const data=JSON.parse(fs.readFileSync(path.resolve(root,file),"utf8").replace(/^\uFEFF/,""));
  assert(data.length && data.every(r=>r.wait && r.fill && levels[r.level]));
  const keys=["live","main","damage","cooldown","gold","income","balance"];
  const table=[-1,0,1,2,3,4].map(i=>{
    const pair=data.filter(r=>i===-1||r.level===i);
    if(!pair.length)return "";
    const value=(key,variant)=>(pair.reduce((sum,r)=>sum+r[variant][key],0)/pair.length).toFixed(1);
    const cells=keys.map(key=>'<td>'+value(key,"wait")+' <span class="win">→ '+value(key,"fill")+'</span></td>').join("");
    return '<tr><th>'+(levels[i]||"全部")+'</th>'+cells+'</tr>';
  }).join("");
  return '<section id="opening"><div class="head"><h2>前三分钟 · 等待主力还是先补兵</h2><span class="sub">'+data.length+' 组对照，单独统计</span></div>'+
    '<p>每格为等待主力 <b class="win">→ 先补廉价兵</b> 的场均数据。相同开局、难度、种子和主力次序，后续操作随战局变化。</p>'+
    '<div class="scroll"><table><thead><tr><th>难度</th><th>在场编队</th><th>主力订单</th><th>总实伤</th><th>冷却补位</th><th>缺金补位</th><th>每秒收入</th><th>金币余额</th></tr></thead><tbody>'+table+'</tbody></table></div>'+
    '<p>按班或车、机计数，每秒记录仍存活的编队并取均值。总实伤含初始驻军、工事和技能。收入、余额取第 180 秒。此处只比较开局，未计入上方胜负统计。</p></section>';
}

function presentation({matches,plans,levels,results,version}) {
  const $=s=>document.querySelector(s);
  const words=Object.keys(results);
  const scripts=Object.keys(plans).filter(p=>matches.some(m=>m.current.plan===p));
  const time=n=>Number.isFinite(n)?[Math.floor(Math.round(n)/60),Math.round(n)%60].map(v=>String(v).padStart(2,"0")).join(":"):"—";
  const mean=xs=>xs.length?time(xs.reduce((a,b)=>a+b,0)/xs.length):"—";
  const first=r=>r.breakthroughs[0]?.[0];
  const delay=r=>Number.isFinite(first(r))&&Number.isFinite(r.contact)&&first(r)>=r.contact?first(r)-r.contact:null;
  const count=(group,outcome)=>group.filter(r=>r.result===outcome).length;
  const dist=group=>words.map(k=>count(group,k));
  const label=group=>dist(group).map((n,i)=>n+" "+results[words[i]]).join("　");
  const values=group=>dist(group).join(" / ");
  const finished=rows=>rows.filter(r=>r.result!=="timeout");
  const totalTime=rows=>mean(finished(rows).map(r=>r.duration));
  const contest=rows=>mean(rows.map(delay).filter(Number.isFinite));
  const firstTime=rows=>mean(rows.map(first).filter(Number.isFinite));
  const after=rows=>mean(finished(rows).filter(r=>Number.isFinite(first(r))).map(r=>r.duration-first(r)));
  const both=rows=>rows.filter(r=>new Set(r.breakthroughs.map(b=>b[1])).size===2).length;
  const keys={income:"每秒收入",army:"兵力",rate:"生产倍率",edge:"可建造纵深"};
  const rows=matches.map(m=>m.current);
  const paired=matches.filter(m=>m.previous);
  const defaultMatch=matches.findIndex(m=>m.current.level===4&&m.current.plan==="airarmor");
  let index=Math.max(0,defaultMatch), axis="income", prior=false;
  const game=()=>matches[index].current;
  const active=()=>prior?matches[index].previous:game();

  function overview(){
    const cards=[
      ["模拟场次",rows.length,new Set(rows.map(r=>r.seed)).size+" 个种子 · "+scripts.filter(p=>rows.some(r=>r.plan===p)).length+" 种脚本"],
      ["胜 / 负 / 平 / 未决",values(rows),"均从玩家脚本一侧统计"],
      ["平均对局时长",totalTime(rows),"计入 "+finished(rows).length+" 局已结束对战"],
      ["平均拉锯时长",contest(rows),"首次交火至首次破线"],
    ];
    $("#top").innerHTML=cards.map(([title,value,sub])=>'<div><small>'+title+'</small><strong>'+value+'</strong><span>'+sub+'</span></div>').join("");
    $("#legend").innerHTML=words.map(k=>'<span class="'+k+'">'+results[k]+'</span>').join("");
    $("#ladder").innerHTML=levels.map((name,i)=>{
      const g=rows.filter(r=>r.level===i);
      const bar=dist(g).map((n,j)=>'<i class="'+words[j]+'" style="width:'+100*n/(g.length||1)+'%"></i>').join("");
      const stats=g.length?values(g):"—";
      return '<button data-level="'+i+'" '+(g.length?"":"disabled")+'><b>'+name+'</b><span class="bar">'+bar+'</span><span>'+stats+'</span><span>'+totalTime(g)+'</span></button>';
    }).join("");
    $("#matrix").innerHTML='<thead><tr><th>玩家脚本</th>'+levels.map(l=>'<th>'+l+'</th>').join("")+'<th>合计</th></tr></thead><tbody>'+
      scripts.map(plan=>{
        const set=rows.filter(r=>r.plan===plan);
        return '<tr><th>'+plans[plan][0]+'</th>'+levels.map((name,level)=>{
          const g=set.filter(r=>r.level===level);
          if(!g.length)return "<td>—</td>";
          const bits=words.filter(k=>count(g,k)).map(k=>{
            const n=count(g,k);
            return '<b class="'+k+'">'+n+results[k]+'</b>';
          }).join("");
          return '<td><button data-plan="'+plan+'" data-level="'+level+'" title="'+name+' · '+label(g)+'">'+bits+'</button></td>';
        }).join("")+'<td>'+(set.length?values(set):"—")+'</td></tr>';
      }).join("")+"</tbody>";
    $("#scope").innerHTML='<option value="-1">全部难度</option>'+levels.map((name,i)=>
      rows.some(r=>r.level===i)?'<option value="'+i+'">'+name+'</option>':"").join("");
    $("#scope").onchange=()=>comparison(Number($("#scope").value));
    comparison(-1);
  }
  function comparison(level) {
    const subset=matches.filter(m=>level===-1||m.current.level===level);
    const pairs=subset.filter(m=>m.previous);
    const current=(pairs.length?pairs:subset).map(m=>m.current),base=pairs.map(m=>m.previous);
    $("#pairTitle").textContent=base.length?"同场景对照":"防线与时长";
    $("#matchNotice").textContent=base.length?"相同难度、脚本和种子共 "+base.length+" 对。"+
      (base.length<subset.length?"另 "+(subset.length-base.length)+" 局未配对，不参与版本对照。":""):
      "本版共 "+current.length+" 局。"+(paired.length?"此难度无匹配基线。":"");
    const metrics=[["玩家战绩",values],["首次破线",firstTime],["拉锯时长",contest],["破线至终局",after],
      ["完局时长",totalTime],["互破防线",r=>both(r)+" 局"],["未破线",r=>r.filter(g=>first(g)==null).length+" 局"]];
    const compared=(name,group)=>'<tr><th>'+name+'</th>'+metrics.map(([,fn])=>'<td>'+(group.length?fn(group):"—")+'</td>').join("")+'</tr>';
    $("#paired").innerHTML='<thead><tr><th>版本</th>'+metrics.map(([name])=>'<th>'+name+'</th>').join("")+'</tr></thead><tbody>'+
      compared(version,current)+(base.length?compared("1.3.2",base):"")+"</tbody>";
  }

  function selectMatch(level,plan) {
    const options=rows.map((r,i)=>({r,i})).filter(o=>o.r.level===level);
    if(!options.length)return;
    const same=options.filter(o=>o.r.plan===plan);
    index=(same.find(o=>o.r.seed===game().seed)||same[0]||options[0]).i;
    prior=false;
    detail();
  }
  function detail(){
    const r=game(), viewed=active();
    const cohort=rows.filter(row=>row.level===r.level);
    const completed=finished(cohort), wins=count(completed,"win");
    const rate=completed.length?(100*wins/completed.length).toFixed(1)+"%":"—";
    const controls=paired.filter(m=>m.current.level===r.level&&
      m.previous.result!=="timeout"&&m.current.result!=="timeout");
    $("#levelRate").textContent=levels[r.level]+" · 玩家完局胜率 "+rate+"　"+wins+" 胜 / "+completed.length+" 局";
    $("#levelNote").textContent=(completed.length===cohort.length?"":(cohort.length-completed.length)+" 局未决，单独统计。")+
      (controls.length?"同条件的 "+controls.length+" 对完局中，玩家从 1.3.2 的 "+controls.filter(m=>m.previous.result==="win").length+
        " 胜变为本版 "+controls.filter(m=>m.current.result==="win").length+" 胜。":"点击打法战绩查看单局。");
    document.querySelectorAll("[data-level]").forEach(b=>{
      b.setAttribute("aria-pressed",String(Number(b.dataset.level)===r.level&&(!b.dataset.plan||b.dataset.plan===r.plan)));
    });
    const filtered=matches.map(({current:g},i)=>({g,i})).filter(o=>o.g.level===r.level && o.g.plan===r.plan);
    $("#seed").innerHTML=filtered.map(({i,g})=>'<option value="'+i+'" '+(i===index?"selected":"")+'>种子 '+g.seed+"</option>").join("");
    $("#old").disabled=!matches[index].previous;
    $("#old").setAttribute("aria-pressed",String(prior));
    $("#new").setAttribute("aria-pressed",String(!prior));
    $("#matchTitle").textContent=levels[r.level]+" · "+plans[r.plan][0];
    const orders=viewed.orders;
    $("#matchCopy").textContent=plans[r.plan][1]+(orders?
      " 本局下单 "+orders.total+" 次，共 "+orders.types+" 种部队。"+
      (r.plan==="fallback"?"主力 "+orders.main+" 次，冷却补位 "+orders.cooldown+" 次，缺金补位 "+orders.short+" 次。":"")+
      " 高频订单为 "+orders.common.join("、")+"。":"");
    $("#facts").innerHTML=[
      ["结果",results[viewed.result]],["对局用时",time(viewed.duration)],["首次交火",time(viewed.contact)],
      ["首次破线",time(first(viewed))],["拉锯用时",time(delay(viewed))],["基地耐久",viewed.hp.join(" / ")]
    ].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join("");
    const events=viewed.breakthroughs;
    $("#breaches").innerHTML=events.length?events.map(([t,side,line])=>'<button data-time="'+t+'" class="'+(side?"win":"loss")+'">'+
      time(t)+" "+(side?"玩家":"电脑")+"破第"+line+"线</button>").join(""):"<span>尚无防线失守</span>";
    $("#axes").innerHTML=Object.entries(keys).map(([k,v])=>'<button data-axis="'+k+'" aria-pressed="'+(axis===k)+'">'+v+"</button>").join("");
    drawPlot();
  }
  function drawPlot(){
    const data=active().telemetry;
    const graph=$("#graph");
    if(!data.length){
      graph.innerHTML="暂无采样";
      $("#cursor").textContent="";
      graph.onpointerdown=graph.onpointermove=graph.onkeydown=null;
      return;
    }
    const start=data[0].time,end=data.at(-1).time;
    const span=Math.max(1,end-start), height=Math.max(1,...data.flatMap(t=>t[axis]));
    const x=t=>(t.time-start)/span;
    const y=(t,side)=>.96-.92*t[axis][side]/height;
    const format=v=>axis==="rate"?"×"+v.toFixed(2):Math.round(v).toLocaleString("en-US");
    const line=(i,c)=>'<polyline fill="none" stroke="'+c+'" stroke-linejoin="round" stroke-width="2.3" vector-effect="non-scaling-stroke" points="'+
      data.map(t=>1000*x(t)+","+250*y(t,i)).join(" ")+'"/>';
    graph.innerHTML='<svg viewBox="0 0 1000 250" preserveAspectRatio="none">'+line(1,"#ff8b79")+line(0,"#55e7c4")+
      '</svg><i id="rule"></i><i id="player"></i><i id="bot"></i><div class="ticks"><span>'+format(height)+'</span><span>0</span></div>'+
      '<div class="times"><span>'+time(start)+'</span><span>拖动曲线查看采样</span><span>'+time(end)+'</span></div>';
    let pos=0;
    const move=t=>{
      const at=data.reduce((a,b)=>Math.abs(a.time-t)<=Math.abs(b.time-t)?a:b);
      pos=data.indexOf(at);
      $("#rule").style.left=$("#player").style.left=$("#bot").style.left=x(at)*100+"%";
      $("#player").style.top=100*y(at,0)+"%";
      $("#bot").style.top=100*y(at,1)+"%";
      $("#cursor").innerHTML='<b class="win">玩家 '+format(at[axis][0])+'</b><b>'+time(at.time)+'</b><b class="loss">电脑 '+format(at[axis][1])+"</b>";
    };
    move(end);
    const scrub=e=>{
      const rect=graph.getBoundingClientRect();
      move(start+span*(e.clientX-rect.left)/rect.width);
    };
    graph.onpointerdown=e=>{if(e.isPrimary){graph.setPointerCapture(e.pointerId);scrub(e);}};
    graph.onpointermove=e=>{if(e.isPrimary && (e.buttons||e.pointerType==="mouse"))scrub(e);};
    graph.onkeydown=e=>{
      if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
      e.preventDefault();
      move(data[Math.max(0,Math.min(data.length-1,pos+(e.key==="ArrowLeft"?-1:1)))].time);
    };
    document.querySelectorAll("[data-time]").forEach(b=>b.onclick=()=>move(Number(b.dataset.time)));
  }
  $("#seed").onchange=e=>{index=Number(e.target.value);prior=false;detail();};
  document.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if(!b || b.disabled)return;
    if(b.dataset.level!==undefined){
      selectMatch(Number(b.dataset.level),b.dataset.plan||game().plan);
      $("#detail").scrollIntoView({block:"nearest",behavior:"smooth"});
    } else if(b.dataset.axis) {
      axis=b.dataset.axis;detail();
    } else if(["new","old"].includes(b.id)){
      prior=b.id==="old";detail();
    }
  });
  overview();
  detail();
}
const styles=`
:root{color-scheme:dark;--ink:#e6f2ff;--muted:#9cb6ce;--mint:#55e7c4;--red:#ff8b79;--gold:#ffcb70;--edge:#27435f;--well:#08182b}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(ellipse 78% 500px at 68% 0,#1236539c,transparent),linear-gradient(#071525,#050c18);color:var(--ink);font:500 14px/1.45 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1240px,94vw);margin:auto;padding:32px 0 40px}
header,.head,.row,.legend,#cursor,.facts,.tools,.key,.switch,.chartRows,#ladder button,#breaches,#axes{display:flex;align-items:center;gap:12px}
header,.head,#cursor{justify-content:space-between}
header{margin-bottom:20px}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(22px,2.6vw,32px);font-weight:750;letter-spacing:.045em}
h2{font-size:18px}h3{font-size:16px}
small,.sub,p{color:var(--muted);font-size:13px}
header p{max-width:38ch;text-align:right}
.mark{color:var(--gold);font:italic 800 12px Arial;letter-spacing:.27em;margin-bottom:6px}
.mark i{display:inline-block;width:5px;height:11px;margin-right:3px;transform:skew(-20deg);background:var(--gold)}
.mark i:last-child{margin-right:10px}
section,#top{min-width:0;border:1px solid var(--edge);border-radius:13px;padding:19px 22px;background:linear-gradient(130deg,#11273ede,#0b1b30);box-shadow:0 8px 18px #0002}
#top{display:grid;grid-template-columns:1fr 1.3fr 1fr 1fr;gap:12px;background:linear-gradient(110deg,#103443,#112844 60%,#122238);margin-bottom:16px}
#top>div+div{border-left:1px solid #30506a;padding-left:2.8vw}
#top strong{display:block;font:700 clamp(22px,2.25vw,30px)/1.35 Arial;letter-spacing:.02em;margin:4px 0;color:#edf8ff}
#top div:first-child strong{color:var(--mint)}
#top span{font-size:12px;color:var(--muted)}
.grid,.details{display:grid;gap:16px;grid-template-columns:minmax(0,.9fr) minmax(0,1.23fr)}
.head{margin-bottom:15px}
button,select{font:inherit;color:inherit;border:0;background:transparent;cursor:pointer;border-radius:6px}
button:focus-visible,select:focus-visible,#graph:focus-visible{outline:2px solid var(--gold)}
button[disabled]{cursor:default;opacity:.38}
button:hover:not([disabled]){background:#204158}
button[aria-pressed=true],button[aria-pressed=true]:hover{background:#194058;box-shadow:inset 0 0 0 1px #5edac9a6;color:var(--mint)}
.win{color:var(--mint)}.loss{color:var(--red)}.draw{color:#acc7ff}.timeout{color:var(--gold)}
.legend{font-size:12px;gap:10px}
.legend span:before{content:"";display:inline-block;border-radius:2px;background:currentColor;width:8px;height:8px;margin-right:5px}
#ladder button,.key{width:100%;height:43px;padding:0 9px;gap:10px;text-align:right;font-size:14px}
#ladder button span:nth-child(3),.key span:nth-child(3){width:116px;text-align:center}
#ladder button span:last-child,.key span:last-child{width:60px;text-align:center}
.key{color:var(--muted);font-size:12px;height:31px;background:var(--well);border-radius:5px}
.key span:nth-child(2){flex:1;text-align:left}
#ladder button b,.key span:first-child{width:32px;text-align:left}
#levelRate{display:block;margin:18px 0 4px;color:var(--mint)}
#levelNote{font-size:12px}
.bar{height:10px;display:flex;flex:1;background:#082138;overflow:hidden;border-radius:2px}
.bar i{background:currentColor}
.scroll{overflow:auto;scrollbar-color:#344d65 transparent}
table{border-collapse:collapse;white-space:nowrap;width:100%;font-size:13px;text-align:center}
th{font-weight:550}
tr>th:first-child{text-align:left;padding-left:8px}
tr>*{height:43px;padding:1px 3px}
thead th{font-size:12px;color:var(--muted);height:31px;background:var(--well)}
tbody tr:nth-child(even){background:#102138}
#matrix button{min-width:53px;padding:7px 4px;display:inline-flex;gap:4px;justify-content:center}
#matrix b{font-weight:620}
#matrix td:last-child{color:#d0e0f0;font-size:12px}
#pair,#detail,#opening{margin-top:16px}
#opening table{min-width:900px;margin:10px 0}
#opening td{font-variant-numeric:tabular-nums}
#paired{min-width:680px;font-size:14px}
#paired tbody tr:first-child{color:var(--mint)}
#paired tbody tr:first-child th{border-left:3px solid var(--mint)}
#pair p{font-size:12px;margin-top:10px}
#detail .head{margin-bottom:18px}
.tools,.row,#axes,#breaches{flex-wrap:wrap}
select,.switch,#axes{background:var(--well);border:1px solid #304a67;padding:3px;gap:4px;border-radius:8px;font-size:13px}
select{height:38px;padding:5px 12px}
#scope{height:32px;padding:4px 8px}
.switch button,#axes button{padding:6px 11px;min-height:31px}
.details{grid-template-columns:minmax(0,.8fr) minmax(0,1.36fr);gap:25px}
#matchTitle{font-size:18px;color:var(--gold);margin-bottom:6px}
#matchCopy{min-height:48px}
#facts{display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:16px 6px;border-block:1px solid var(--edge);padding:16px 0}
#facts strong{display:block;font-size:16px;margin-top:4px}
#breaches{gap:5px;margin-top:15px;color:var(--muted);font-size:12px}
#breaches button{padding:6px;background:#152c44}
#breaches button:hover{box-shadow:inset 0 0 0 1px currentColor}
#axes button{flex:1}
#cursor{font-size:14px;color:var(--muted);margin:10px 0}
#graph{position:relative;height:195px;margin:0 9px 31px 50px;touch-action:none;cursor:crosshair;background:repeating-linear-gradient(90deg,#55799c24 0,#55799c24 1px,transparent 1px,transparent 10%),repeating-linear-gradient(#55799c58 0,#55799c58 1px,transparent 1px,transparent 25%),#081629;border-bottom:1px solid #54728a}
#graph svg{display:block;width:100%;height:100%}
#graph i{position:absolute;top:0;pointer-events:none}
#rule{height:100%;border-left:1px dashed #acbfd4}
#player,#bot{width:11px;height:11px;border-radius:50%;background:var(--mint);border:1px solid #0e2839;transform:translate(-50%,-50%)}
#bot{background:var(--red)}
.ticks,.times{position:absolute;display:flex;justify-content:space-between;font-size:11px;color:var(--muted)}
.ticks{inset:0 calc(100% + 8px) 0 auto;flex-direction:column;text-align:right}
.times{top:calc(100% + 7px);width:100%}
footer{font-size:12px;line-height:1.8;color:var(--muted);margin:18px 2px 0}
@media(max-width:1150px){
  section,#top{padding:15px}
  .grid{grid-template-columns:minmax(0,.75fr) minmax(0,1.2fr)}
  #ladder button,.key{padding:0 5px;gap:5px}
  .key span:nth-child(2){font-size:0}
}
@media(max-width:970px){
  .grid{grid-template-columns:minmax(0,1fr)}
  #top{grid-template-columns:1fr 1fr;gap:16px 0}
  #top>div:nth-child(3){border:0;padding-left:0}
  .details{grid-template-columns:minmax(0,1fr)}
  #facts{grid-template-columns:repeat(6,minmax(0,1fr))}
  #matchCopy{min-height:0;margin-bottom:10px}
  .tools{gap:6px}
  .head{flex-wrap:wrap;gap:6px}
}
@media(max-width:600px){
  main{padding-top:18px;width:95vw}
  header{display:block;margin-bottom:14px}
  header p{max-width:none;text-align:left;margin-top:8px;font-size:12px}
  section,#top{padding:12px}
  h2{font-size:16px}
  #top strong{font-size:19px}
  #top span,.sub{font-size:11px}
  #matrix{min-width:400px;font-size:12px}
  #matrix button{min-width:37px;flex-direction:column;gap:0;align-items:center;padding:4px}
  tr>th:first-child{position:sticky;left:0;z-index:1;padding-left:5px}
  tbody tr>th:first-child{background:#10253c}
  #paired{font-size:13px}
  #pair .head{gap:10px}
  .scroll{scrollbar-width:thin}
  #facts{grid-template-columns:1fr 1fr 1.15fr}
  #facts strong{font-size:14px}
  #ladder button span:nth-child(3),.key span:nth-child(3){width:98px}
  #ladder button span:last-child,.key span:last-child{width:48px}
  #ladder button,.key{font-size:12px}
  .key{font-size:11px}
  .switch button,#axes button{font-size:12px;padding:5px 3px}
  #seed{font-size:12px;padding:5px}
  #graph{height:164px;margin-left:41px}
  .times,.ticks{font-size:10px}
  .legend{gap:5px}
}
@media(max-width:355px){
  #top strong{font-size:16px}
  .legend span:before{margin-right:2px}
  #axes button{padding:5px 1px;font-size:11px}
  #ladder button,.key{gap:2px}
}
`;
const json=JSON.stringify({matches,plans,levels,results,version}).replaceAll("<","\\u003c");
const html=`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>夜幕战线 · 人机对战测试</title>
<style>${styles}</style>
</head>
<body>
<main>
<header><div><div class="mark"><i></i><i></i><i></i>NIGHTFRONT　/　${version}${preview?" 预览":""}</div><h1>夜幕战线 · 人机对战测试</h1></div>
<p>自动模拟 · 玩家脚本视角<br>结果仅反映这些打法和种子，无法推算真人胜率。</p></header>
<div id="top"></div>
<div class="grid">
<section>
  <div class="head"><h2>难度分布</h2><div class="legend" id="legend"></div></div>
  <div class="key"><span>难度</span><span>胜负分布</span><span>胜 / 负 / 平 / 未决</span><span>均时</span></div>
  <div id="ladder"></div>
  <strong id="levelRate"></strong><p id="levelNote"></p>
</section>
<section>
  <div class="head"><h2>打法对比</h2><span class="sub">点击战绩查看对局 · 合计按胜 / 负 / 平 / 未决</span></div>
  <div class="scroll"><table id="matrix"></table></div>
</section>
</div>
<section id="pair">
  <div class="head"><div class="row"><h2 id="pairTitle"></h2><select id="scope" aria-label="按难度查看破线和时长"></select></div><span id="matchNotice" class="sub"></span></div>
  <div class="scroll"><table id="paired"></table></div>
  <p>战绩按胜 / 负 / 平 / 未决排列。时长为平均值。首次破线从开局算起，拉锯从首次交火算起，两项均统计到任一方首次破线。互破指双方各攻破至少一道防线。</p>
</section>
${openingStudy(openings)}
<section id="detail">
  <div class="head"><h2>单局观察</h2>
    <div class="tools"><select id="seed" aria-label="切换种子"></select>
    <div class="switch"${matched?"":' style="display:none"'}><button id="new">${version}</button><button id="old">1.3.2</button></div></div>
  </div>
  <div class="details">
    <div><h3 id="matchTitle"></h3><p id="matchCopy"></p><div id="facts"></div><div id="breaches"></div></div>
    <div><div id="axes"></div><div id="cursor"></div><div id="graph" tabindex="0" aria-label="对局曲线，按左右键逐点查看"></div></div>
  </div>
  <p>点击破线记录查看最近采样点。基地耐久依次为玩家、电脑。曲线每分钟采样一次，完局时补记一次。</p>
</section>
<footer>
  <b>统计说明</b>　时间按游戏内分秒显示，四舍五入到秒。平均局长、破线至终局仅计已结束对局。未决表示模拟达到时限且胜负未分。未破线对局不计入破线和拉锯均时。
  同一脚本在相同种子下采用相同的开局计划，后续操作会随战况改变。
</footer>
<noscript>请使用支持 JavaScript 的浏览器查看本离线报告。</noscript>
</main>
<script type="application/json" id="data">${json}</script>
<script>(${presentation.toString()})(JSON.parse(document.querySelector("#data").textContent));</script>
</body></html>`;
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html,"utf8");
console.log(output+" · "+rows.length+" 局，"+matched+" 对基线样本");
for(const i of levels.keys()){
  const group=rows.filter(r=>r.level===i);
  console.log(levels[i],Object.keys(results).map(k=>group.filter(r=>r.result===k).length).join("/"));
}
