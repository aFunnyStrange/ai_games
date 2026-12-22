"use strict";

// node tests/export-roster.cjs [--preview] [build/release132/duels.json build/release132/defense.json]
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {parseArgs}=require("node:util");
const root=path.resolve(__dirname,".."), assets=path.join(root,"app/src/main/assets");
const {values:{preview},positionals:files}=parseArgs({allowPositionals:true,options:{preview:{type:"boolean"}}});
assert([0,2].includes(files.length),"请按顺序提供移动交战、固定防御的 JSON，省略时读取 build/release132");
function read(file){
  const data=fs.readFileSync(path.resolve(root,file));
  return JSON.parse(data.toString(data.readUInt16LE(0)===0xfeff?"utf16le":"utf8").replace(/^\uFEFF/,""));
}
const mobile=read(files[0]||"build/release132/duels.json"), fixed=read(files[1]||"build/release132/defense.json");
require(path.join(assets,"tactics.js"));
require(path.join(assets,"sim.js"));
const cards=globalThis.Sim.catalog;
const art=fs.readFileSync(path.join(assets,"art.js"),"utf8");
const output=path.join(root,preview?"build":"dist","Nightfront-1.3.2-Roster.html");
const makeKey=(a,b)=>a+"|"+b;
const data={cards,mobile:mobile.settings,fixed:fixed.settings,duel:{},defense:{},units:mobile.units};
assert(mobile.pairs.length&&fixed.rows.length,"没有交战样本");
for (const [kind,list] of [["duel",mobile.pairs],["defense",fixed.rows]]){
  const isTower=kind==="defense";
  for(const raw of list){
    const a=isTower?raw.tower:raw.a,b=isTower?raw.enemy:raw.b;
    assert(cards[a]&&cards[b],"未知兵种 "+a+" / "+b);
    function result(r){
      const row=isTower?
        [r.wins,r.losses,r.draws,r.unresolved,r.damage,r.received,r.remaining,r.enemyRemaining]:
        [r.winsA,r.winsB,r.draws,r.unresolved,r.damageA,r.damageB,r.remainingA,r.remainingB];
      const inactive=r.incompatible||0;
      assert(row.every(Number.isFinite)&&row.slice(0,4).reduce((total,x)=>total+x,0)+inactive===r.runs,kind+" "+a+" / "+b+" 数据不完整");
      return {w:row[0],l:row[1],d:row[2],u:row[3],x:inactive,repair:r.repairA,healing:r.repairB,hit:row[4],loss:row[5],hp:row[6],other:row[7]};
    }
    const distances={};
    for(const [k,v] of Object.entries(raw.byDistance||{}))distances[v.distance??k]=result(v);
    const p={a,b,prices:isTower?[raw.price,raw.enemyPrice]:[raw.priceA,raw.priceB],
      targets:isTower?[raw.canHit,true]:[raw.canA,raw.canB],total:result(raw),distances};
    p.groups=isTower?[raw.count,raw.groups]:[raw.batchesA,raw.batchesB];
    if(isTower&&raw.spread)p.spread=result(raw.spread);
    data[kind][makeKey(a,b)]=p;
  }
}

function display({cards,mobile,fixed,duel,defense,units}){
  const $=id=>document.getElementById(id), names={inf:"步兵",armor:"装甲",vehicle:"战车",elite:"精锐",air:"空军",fleet:"空舰",build:"建筑",turret:"炮塔",special:"特防",frontier:"要塞"};
  const classes={inf:"步兵",armor:"装甲",air:"空军",build:"建筑"};
  const ids=Object.keys(cards);
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const fmt=n=>Number.isFinite(n)?Number(n.toFixed(1)).toLocaleString("zh-CN"):"—";
  const pct=n=>Number.isFinite(n)?fmt(n*100)+"%":"—";
  const budget=n=>Number.isFinite(n)?fmt(n)+" 金":"—";
  const unitById=new Map(units.map(u=>[u.id,u]));
  const modeData={duel,defense};
  const menu={duel:"移动交战",defense:"防御塔拦截",catalog:"兵种图鉴"};
  const tabs=(id,items,value)=>$(id).innerHTML=Object.entries(items).sort(([a,b])=>a==="all"?-1:b==="all"?1:0).map(([k,v])=>'<button data-'+id+'="'+k+'" aria-pressed="'+(k===value)+'">'+esc(v)+'</button>').join("");
  const pairKey=(a,b)=>a+"|"+b;
  function find(mode,a,b){
    if(mode==="catalog")return null;
    const pool=modeData[mode];
    const direct=pool[pairKey(a,b)];
    if(direct||mode==="defense")return direct;
    const p=pool[pairKey(b,a)];
    if(!p)return null;
    const flip=r=>({...r,w:r.l,l:r.w,repair:r.healing,healing:r.repair,hit:r.loss,loss:r.hit,hp:r.other,other:r.hp});
    return {a,b,groups:[...p.groups].reverse(),prices:[...p.prices].reverse(),targets:[...p.targets].reverse(),total:flip(p.total),
      distances:Object.fromEntries(Object.entries(p.distances).map(([k,r])=>[k,flip(r)]))};
  }
  function initial(mode,a,b){
    const p=find(mode,a,b)||Object.values(modeData[mode]||{})[0]||{a,b};
    return {a:p.a,b:p.b,distance:"all",filter:"all"};
  }
  const byMode={duel:initial("duel","fortress","fighter"),defense:initial("defense","sam","bomber"),catalog:initial("catalog","apocalypse","fortress")};
  let mode="duel",state=byMode.duel;
  function icon(canvas,card,side,color){
    if(!Art.ratios[card.id])return;
    const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    ctx.clearRect(0,0,w,h);
    const ratio=Art.ratios[card.id],width=Math.min(w*.93,h*.88/ratio);
    ctx.save();
    ctx.translate(w/2,(h+width*ratio)/2);
    Art.draw(ctx,card.id,side,width,0,false,0,true,color);
    ctx.restore();
  }
  function options(allowed,current){
    return Object.entries(names).map(([group,name])=>{
      const list=allowed.filter(id=>cards[id].group===group);
      return list.length?'<optgroup label="'+name+'">'+list.map(id=>'<option value="'+id+'" '+(current===id?"selected":"")+'>'+cards[id].name+'</option>').join("")+'</optgroup>':"";
    }).join("");
  }
  function sides(){
    const left=mode==="catalog"?ids:ids.filter(id=>Object.values(modeData[mode]).some(p=>p.a===id||mode!=="defense"&&p.b===id));
    const right=mode==="catalog"?ids:ids.filter(id=>find(mode,state.a,id));
    if(!right.includes(state.b))state.b=right[0];
    const pair=find(mode,state.a,state.b);
    for(const [side,key,allowed] of [[0,"a",left],[1,"b",right]]){
      const d=cards[state[key]];
      $(key).innerHTML=options(allowed,d.id);
      icon($(key+"Icon"),d,side,side?"#ff9788":"#6aedd3");
      const roles=mode==="defense"?["防守方","来袭方"]:["左方","右方"];
      $(key+"Tag").textContent=roles[side]+" · "+names[d.group];
      $(key+"Price").textContent=pair?teamLabel(d,pair,side):budget(d.cost)+" · "+quantity(d);
    }
    $("swap").disabled=mode==="defense";
    $("swap").textContent=mode==="defense"?"对阵":"⇄";
    return {right,pair};
  }
  const quantity=d=>d.squad?d.squad+" 人班":!d.speed?"一座":d.kind==="air"?"一架":"一辆";
  function teamLabel(d,p,side){
    const cost=p.prices[side];
    if(mode==="duel"&&unitById.get(d.id)?.escort)return p.groups[side]+" 组混编 · "+budget(cost);
    const qty=p.groups?.[side]??Math.round(cost/d.cost);
    if(!qty||qty*d.cost!==cost)return budget(cost);
    return qty+(d.squad?" 班":d.speed?d.altitude?" 架":" 辆":" 座")+" · "+budget(cost);
  }
  const outcome=r=>r.x?"互不可攻":[r.w,r.l,r.d,r.u].join(" / ");
  const line=(title,a,b)=>"<tr><td>"+esc(a)+"</td><th>"+esc(title)+"</th><td>"+esc(b)+"</td></tr>";
  const compare=(a,b,metrics)=>metrics.map(([k,fn])=>line(k,fn(a),fn(b))).join("");
  function score(pair){
    $("trial").hidden=!pair;
    if(!pair)return;
    const distances={all:"全部阵距"};
    for(const d of Object.keys(pair.distances))distances[d]="距离 "+d;
    if(!Object.hasOwn(distances,state.distance))state.distance="all";
    tabs("distance",distances,state.distance);
    const r=pair.distances[state.distance]||pair.total;
    const count=r.w+r.l+r.d+r.u;
    const left=cards[pair.a].name,right=cards[pair.b].name;
    const parts=[["a",left+" 胜",r.w],["b",right+" 胜",r.l],["draw","互毁",r.d],["timeout","未决",r.u]];
    $("results").innerHTML=r.x?"":parts.map(([c,desc,n])=>'<div class="'+c+'"><small>'+desc+'</small><b>'+n+'</b></div>').join("");
    $("bar").innerHTML=r.x?"":[0,2,3,1].map(i=>'<i class="'+parts[i][0]+'" style="width:'+100*parts[i][2]/Math.max(1,count)+'%"></i>').join("");
    $("bar").hidden=!!r.x;
    const [canA,canB]=pair.targets;
    const note=r.x?"双方都无法命中对方，单独统计为互不可攻。":!canA||!canB?
      (canA?right:left)+"无法攻击对方所在高度。":mode==="defense"?"战绩以防守方为准。":"双方均有可命中的目标。";
    $("explain").textContent=note+(r.u?" 达到时限仍未分胜负的交战计入未决。":"");
    $("matchStats").innerHTML=r.x?"":line("平均造成伤害",fmt(r.hit),fmt(r.loss))+(mode==="defense"?
      line("平均剩余耐久",pct(r.hp),pct(r.other)):
      line("平均剩余价值",budget(r.hp),budget(r.other))+(r.repair||r.healing?line("平均恢复耐久",fmt(r.repair),fmt(r.healing)):""));
    $("contest").textContent=r.x?"无法交战":count+" 场实测";
    const help=mode==="duel"?[pair.a,pair.b].filter(id=>unitById.get(id)?.escort).map(id=>
      cards[id].name+"每组搭配"+(cards[id].squad?"一班":"一架")+cards[unitById.get(id).escort].name+"，已计入总价和战绩。").join(""):"";
    $("escorts").textContent=help;
    $("escorts").hidden=!help;
  }
  // The spacing retest pools both approach distances. Keep it separate
  // from the selected distance and out of the regular opponent totals.
  function spacing(){
    const tests=Object.values(defense).filter(p=>p.spread);
    $("spacing").hidden=mode!=="defense"||!tests.length;
    if($("spacing").hidden)return;
    const active=tests.find(p=>p.a===state.a)||tests.find(p=>p.a==="sam")||tests[0];
    const total=layout=>["w","l","d","u"].map(k=>tests.reduce((n,p)=>n+p[layout][k],0)).join(" / ");
    $("spreadTower").innerHTML=options(tests.map(p=>p.a),active.a);
    $("placement").innerHTML=line("塔间距","最小合法间距",fixed.spread)+
      line(tests.length+" 种合计",total("total"),total("spread"))+
      line(cards[active.a].name+" × "+active.groups[0],outcome(active.total),outcome(active.spread))+
      line("该塔群平均伤害",fmt(active.total.hit),fmt(active.spread.hit))+
      line("塔群剩余耐久",pct(active.total.hp),pct(active.spread.hp));
    $("layoutNote").textContent="同一枚航弹可能炸伤多座塔。仅改变塔间距，合并全部来袭距离，按防守方胜 / 负 / 互毁 / 未决排列。未决表示双方均未被全歼。";
  }
  function weapon(w) {
    if(!w?.damage)return "—";
    const domain=w.airOnly?"对空":w.air?"空地":"对地";
    const shots=w.id==="bomber"?6:w.effect==="volley"?5:w.burst||1;
    return domain+" · "+w.damage+(shots>1?" × "+shots:"");
  }
  const reach=d=>d.groundRange?d.groundRange+" 地 / "+d.range+" 空":d.range||"—";
  const cadence=d=>d.suicide?"仅一次":d.id==="bomber"?"每轮 6 枚":d.damage?d.reload+" 秒":"—";
  const splash=d=>d.airSplash?d.airSplash+" 对空":d.splash||"—";
  const multiplier=(d,key)=>{
    const w=key==="air"?(d.air?d:d.secondary):d;
    return !w?.damage||(key==="air"?!w.air:w.airOnly)?"—":"×"+(w[key]??1);
  };
  function profile(){
    const a=cards[state.a],b=cards[state.b];
    $("traits").innerHTML=[a,b].map(d=>'<div><b>'+d.name+'</b><p>'+esc(d.desc)+'</p><small>提防 '+esc(d.counter||"—")+'</small></div>').join("");
    const stats=[["造价",d=>budget(d.cost)],["每次生产",quantity],
      ["生产 / 冷却",d=>d.time+" / "+d.cooldown+" 秒"],["个体耐久",d=>d.hp],["移动速度",d=>d.speed||"固定"],
      ["侦察距离",d=>d.sight],["主武器威力",weapon],["射程 / 作用距离",reach],["开火间隔",cadence],["溅射半径",splash]];
    if(a.secondary||b.secondary)stats.push(["副炮威力",d=>weapon(d.secondary)],["副炮射程",d=>d.secondary?.range||"—"],["副炮间隔",d=>d.secondary?cadence(d.secondary):"—"]);
    if(a.heal||b.heal)stats.push(["每秒恢复",d=>d.heal||"—"]);
    for(const [key,desc] of Object.entries(classes))stats.push(["对"+desc,d=>multiplier(d,key)]);
    $("stats").innerHTML=compare(a,b,stats);
  }
  function rivals(right,keepScroll){
    const scroll=keepScroll?$("list").scrollTop:0;
    const mixed=right.map(id=>find(mode,state.a,id)).filter(p=>p?.targets.every(Boolean));
    $("rollup").hidden=mode==="catalog";
    if(mode!=="catalog"){
      const samples=mixed.map(p=>p.distances[state.distance]||p.total);
      const sum=k=>samples.reduce((n,r)=>n+r[k],0);
      const result=mixed.length?[sum("w"),sum("l"),sum("d"),sum("u")].join(" / "):"—";
      $("rollup").innerHTML="<span>"+(mode==="duel"?"可互攻":"塔可命中")+" "+mixed.length+" 种合计</span><b>"+result+"</b>";
    }
    $("rivalHeading").textContent=mode==="catalog"?"图鉴目录":cards[state.a].name+" · 对阵记录";
    const types={all:"全部",inf:"步兵",armor:"装甲",air:"空军"};
    if(mode==="catalog")types.build="建筑";
    if(mode==="duel")types.reciprocal="双方可攻";
    if(mode==="defense")types.reciprocal="塔可命中";
    tabs("filter",types,state.filter);
    const buttons=[];
    for(const id of right){
      const d=cards[id], p=find(mode,state.a,id),r=p&&(p.distances[state.distance]||p.total);
      if(state.filter==="reciprocal"?!p.targets.every(Boolean):state.filter!=="all"&&d.kind!==state.filter)continue;
      const theme=!r||r.x?"muted":r.w>r.l?"a":r.w<r.l?"b":"timeout";
      buttons.push('<button data-rival="'+id+'" aria-pressed="'+(id===state.b)+'"><canvas width="96" height="58"></canvas><span>'+d.name+
        '<small>'+names[d.group]+" · "+budget(d.cost)+'</small></span><b class="'+theme+'">'+(r?outcome(r):weapon(d))+'</b></button>');
    }
    $("list").innerHTML=buttons.join("")||"<p>当前分类没有可选对手。</p>";
    for(const row of $("list").querySelectorAll("button"))icon(row.firstChild,cards[row.dataset.rival],1,"#adcae5");
    $("list").scrollTop=scroll;
    $("legend").textContent=mode==="catalog"?"点选替换右方。无武器建筑可在图鉴中对比。":"从左方看，按胜 / 负 / 互毁 / 未决排列。点击切换对手。";
  }
  function render(keepScroll=false){
    tabs("modes",menu,mode);
    const {right,pair}=sides();
    score(pair);
    spacing();
    profile();
    rivals(right,keepScroll);
    $("rules").textContent=mode==="duel"?duelRules:mode==="defense"?towerRules:"图鉴列出本版所有可生产单位与建筑。无独立攻击能力的单位请结合支援效果评价。";
  }
  $("a").onchange=e=>{state.a=e.target.value;state.filter="all";render();};
  $("b").onchange=e=>{state.b=e.target.value;state.filter="all";render();};
  $("spreadTower").onchange=e=>{state.a=e.target.value;state.b="bomber";state.distance="all";state.filter="all";render();};
  $("swap").onclick=()=>{[state.a,state.b]=[state.b,state.a];state.filter="all";render();};
  document.addEventListener("click",e=>{
    const btn=e.target.closest("button");
    if(!btn)return;
    const {modes,distance,rival,filter}=btn.dataset;
    if(modes){mode=modes;state=byMode[mode];render();}
    if(distance){state.distance=distance;render(true);}
    if(filter){state.filter=filter;render();}
    if(rival){
      state.b=rival;render(true);
      if(matchMedia("(max-width:760px)").matches)$("stage").scrollIntoView({block:"start",behavior:"smooth"});
    }
  });
  const duelRules="每组单独定预算，取双方整批采购都能用掉至少 "+mobile.minimumSpend+"% 的最低金额。每个距离换边打两场，限时 "+mobile.seconds+" 秒。先消灭对方全部作战单位即胜，双方同时失去火力计互毁。剩余价值按造价与剩余耐久比例折算。";
  const towerRules="双方按最接近 "+fixed.budget+" 金的整班或整座数量出战。相邻防御塔按最小间距排列，不用增援或雷达。每个距离换边打两场，"+fixed.seconds+" 秒内全歼对方即胜。";
  $("meta").textContent=Object.keys(duel).length+" 组移动对战　/　"+Object.keys(defense).length+" 组塔防　/　"+ids.length+" 张卡片";
  render();
}

const json=JSON.stringify(data).replaceAll("<","\\u003c");
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>夜幕战线 · 兵种试验场</title>
<style>
:root{color-scheme:dark;--panel:#0f2034;--line:#29425b;--dim:#a5bed8;--a:#6aedd3;--b:#ff9788;--gold:#ffce78;--g:16px;--p:20px}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 20% 0,#122d48,transparent 52%),#060f1e;color:#eaf3ff;font:500 14px/1.55 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1220px,95vw);margin:auto;padding:26px 0}
h1,h2,p{margin:0}h1{font-size:clamp(21px,2.4vw,30px);letter-spacing:.055em}
h2{font-size:17px}
p,small,footer,.muted{font-size:13px;color:var(--dim)}
small{font-size:12px;display:block}
button,select{border:none;background:#0a192d;color:#cbe0fa;font:inherit;font-weight:650;border-radius:7px;cursor:pointer;min-height:35px}
button:hover:not(:disabled),select:hover{background:#1e3b54}
button:focus-visible,select:focus-visible{outline:2px solid var(--gold)}
button[aria-pressed=true],button[aria-pressed=true]:hover{color:var(--a);background:#173e50;box-shadow:inset 0 0 0 1px #4ba9a7}
button:disabled{cursor:default}
.a{color:var(--a)}.b{color:var(--b)}.draw{color:#bacfff}.timeout{color:var(--gold)}
header,.row,.tabs,.caption{display:flex;align-items:center;justify-content:space-between;gap:8px}
header{margin-bottom:var(--g)}
header>div:first-child small{font:italic 800 12px/1.5 Arial;color:var(--gold);letter-spacing:.22em}
header>div:first-child small:before{content:"";display:inline-block;transform:skew(-20deg);width:23px;height:10px;background:repeating-linear-gradient(to right,var(--gold) 0 5px,transparent 5px 8px);margin-right:9px}
.tabs{border-radius:10px;padding:4px;gap:4px;background:#071627}
.tabs button{padding:5px 13px;flex:1;white-space:nowrap}
#meta{text-align:right;margin-top:5px}
.cols{display:grid;grid-template-columns:minmax(0,1.63fr) minmax(0,1fr);gap:var(--g);align-items:start}
article,aside{border-radius:13px;border:1px solid var(--line);background:linear-gradient(135deg,#142b44,#0e1f34);overflow:hidden}
article+article{margin-top:var(--g)}
#stage{scroll-margin:12px}
#duo{background:linear-gradient(110deg,#12696d55,transparent 43%,transparent 57%,#9142444f),repeating-linear-gradient(90deg,#7accfa09 0 1px,transparent 1px 29px),repeating-linear-gradient(#7accfa08 0 1px,transparent 1px 29px),#0a1c31;display:grid;grid-template-columns:minmax(0,1fr) 48px minmax(0,1fr);align-items:center;padding:22px var(--p);gap:8px}
.fighter{display:flex;align-items:center;justify-content:space-between;gap:6px}
.fighter.b{flex-direction:row-reverse;text-align:right}
.fighter canvas{width:41%;height:auto;filter:drop-shadow(0 6px 9px #030a1d85)}
.fighter label{flex:1;min-width:0}
.fighter select{padding:7px 4px;color:inherit;font-size:clamp(15px,1.56vw,20px);width:100%;background:#0a1627bf;border-bottom:1px solid currentColor;border-radius:4px}
.fighter label span{display:block;color:#e5effe;font-size:13px;margin-top:4px}
#swap{border:1px solid #6785a2;font-size:23px;border-radius:50%;width:43px;height:43px;justify-self:center;white-space:nowrap;padding:0}
#swap:disabled{font-size:13px;color:var(--gold);border:0;background:#192639}
#trial,#card,#spacing,aside{padding:var(--p)}
#spacing .row{flex-wrap:wrap}
#spreadTower{padding:4px 10px;color:var(--gold);border:1px solid #7087a0}
#spacing table{margin-block:10px}
#spacing td:first-child{color:var(--gold)}
#spacing td:last-child{color:var(--a)}
#placement tr:nth-child(2){background:#152f48}
#trial{border-top:1px solid var(--line)}
#results{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px;align-items:center}
#results div{display:flex;align-items:center;justify-content:center;gap:8px}
#results small{color:inherit;font-size:14px}
#results b{font:700 25px Arial}
#bar{height:9px;background:#07182c;border-radius:3px;overflow:hidden;display:flex;margin:8px 0 13px}
#bar i{background:currentColor}
#explain{margin-top:8px;color:var(--gold)}
#rules{padding:0 var(--p) var(--p);margin-top:5px}
#trial[hidden]+#rules{margin-top:var(--p)}
table{width:100%;border-collapse:collapse;text-align:center;table-layout:fixed}
td,th{padding:7px 3px;color:#c3d4e6;border-bottom:1px solid #29415a}
th{font-weight:550;font-size:13px;background:#081b2f78}
td{font-weight:650}td:first-child{color:var(--a)}td:last-child{color:var(--b)}
#traits{display:grid;grid-template-columns:1fr 1fr;margin:10px 0;gap:15px}
#traits>div{padding:10px 12px;background:#0a192d94;border-radius:7px}
#traits>div:first-child{color:var(--a)}#traits>div+div{color:var(--b)}
#traits p{color:#d4e2f1;margin:4px 0}
#card>p{margin-top:12px}
aside{position:sticky;top:12px;display:flex;flex-direction:column;max-height:calc(100dvh - 22px)}
#filter{margin-top:11px}#filter button{font-size:13px;padding:4px 8px}
#legend{margin:10px 0}
#rollup{display:flex;justify-content:space-between;padding:7px 10px;margin:4px 0 9px;background:#173550;border-radius:6px;color:#dceafb;font-size:13px}
[hidden]{display:none!important}
#list{overflow:auto;scrollbar-color:#3c6386 #0a1a31;scrollbar-width:thin;max-height:1070px;overscroll-behavior:contain}
#list button{display:grid;grid-template-columns:51px 1fr auto;align-items:center;gap:11px;background:#0a192ca1;width:100%;padding:8px 11px;margin-bottom:4px;text-align:left}
#list button[aria-pressed=true]{background:#123d4a}
#list button:hover{background:#1e3952}
#list canvas{width:47px}
#list small{font-size:12px;font-weight:450}
#list b{font-size:14px;font-variant-numeric:tabular-nums}
footer{margin-top:var(--g)}
@media(max-width:1060px){
  :root{--g:11px;--p:13px}
  .cols{grid-template-columns:minmax(0,1.52fr) minmax(0,1fr)}
  main{width:97vw;padding-top:15px}
  #duo{grid-template-columns:minmax(0,1fr) 34px minmax(0,1fr);gap:4px;padding:13px var(--p)}
  .fighter canvas{width:35%}
  #swap{width:32px;height:32px;min-height:32px;font-size:18px}
  #swap:disabled{font-size:12px}
  #filter{gap:2px}#filter button{font-size:12px;padding:4px}
  #list button{grid-template-columns:39px 1fr auto;gap:5px;padding:6px}
  #list canvas{width:36px}#list b{font-size:13px}
  #results div{display:block;text-align:center}
  #results small{font-size:13px}
  h2{font-size:16px}
}
@media(max-height:550px) and (orientation:landscape){
  :root{--p:10px;--g:9px}
  main{padding-top:10px}
  header small,#meta{display:none}
  #duo{padding-block:8px}
  #duo small{display:none}
  #results{margin-top:8px}#results div{display:flex;gap:5px}
  #results b{font-size:19px}#results small{font-size:12px}
  #bar{height:7px;margin:5px 0 6px}
  #distance button,#filter button{min-height:29px}
  #trial td,#trial th{padding:4px 0}
  #legend,#filter{margin-top:5px}
  #rollup{margin-top:0;padding:4px 8px;font-size:12px}
  #legend,#rules,#explain{font-size:12px}
}
@media(max-width:760px){
  main{width:95vw}.cols{display:block}
  header{display:block}header>div+div{margin-top:9px}
  #meta{text-align:left}
  aside{position:static;margin-top:var(--g);max-height:none}
  #list{max-height:440px;overscroll-behavior:auto}
  #list b{font-size:14px}
  #filter button{font-size:13px}
  #distance button{font-size:12px;padding:4px 6px}
  #modes button{font-size:13px;padding:6px}
}
@media(max-width:510px){
  :root{--p:11px}
  body{font-size:13px}
  .fighter canvas{width:100px}
  .fighter,.fighter.b{flex-direction:column-reverse;text-align:center;gap:3px}
  .fighter label{width:100%}
  .fighter small{display:none}.fighter label span{font-size:12px}
  #results small,#filter button,th{font-size:12px}
  #results b{font-size:20px}
  #traits{gap:7px}#traits>div{padding:7px}
  #stats td{font-size:12px}
  #trial .row{flex-wrap:wrap}
  #distance{flex:1}
}
@media(max-width:760px) and (orientation:landscape){
  header{display:flex}header>div+div{margin-top:0}
  main{padding-top:6px}
  #duo{padding-block:6px}
  .fighter canvas{width:30%}
  #trial .row{flex-wrap:wrap}
}
</style></head>
<body><main>
<header><div><small>NIGHTFRONT　/　1.3.2</small><h1>夜幕战线 · 兵种试验场</h1></div>
<div><nav class="tabs" id="modes" aria-label="试验项目"></nav><small id="meta"></small></div></header>
<div class="cols">
<div>
<article id="stage">
<div id="duo">
  <div class="fighter a"><label><small id="aTag"></small><select id="a" aria-label="选择左方"></select><span id="aPrice"></span></label><canvas id="aIcon" width="310" height="180"></canvas></div>
  <button id="swap" aria-label="交换左右兵种"></button>
  <div class="fighter b"><label><small id="bTag"></small><select id="b" aria-label="选择右方"></select><span id="bPrice"></span></label><canvas id="bIcon" width="310" height="180"></canvas></div>
</div>
<div id="trial">
  <div class="row"><h2 id="contest"></h2><div id="distance" class="tabs"></div></div>
  <div id="results"></div><div id="bar"></div>
  <table><tbody id="matchStats"></tbody></table>
  <p id="explain"></p><p id="escorts"></p>
</div>
<p id="rules"></p>
</article>
<article id="spacing" hidden>
  <div class="row"><h2>轰炸机来袭 · 塔间距对比</h2><select id="spreadTower" aria-label="选择防空火力"></select></div>
  <table><tbody id="placement"></tbody></table>
  <p id="layoutNote"></p>
</article>
<article id="card"><div class="row"><h2>兵种参数</h2><small>整班计价 · 单兵耐久与火力</small></div>
<div id="traits"></div><table><tbody id="stats"></tbody></table>
<p>武器威力按单发面板值显示，连发武器另列弹数。命中范围、存活人数、视野与特殊效果都会影响实战伤害。伤害倍率按对应武器的攻击目标类型列出。</p>
</article>
</div>
<aside><h2 id="rivalHeading"></h2><div class="tabs" id="filter"></div><small id="legend"></small><div id="rollup"></div><div id="list"></div></aside>
</div>
<footer>本报告为固定条件下的自动模拟，不代表玩家胜率。单项克制不能说明综合强弱。图鉴覆盖所有可购买单位，未参试的建筑只展示参数。</footer>
</main>
<script>${art}</script>
<script>(${display.toString()})(${json});</script>
</body></html>`;
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html,"utf8");
console.log(output+" · 移动 "+mobile.pairs.length+" 组，塔防 "+fixed.rows.length+" 组，图鉴 "+Object.keys(cards).length+" 张");
