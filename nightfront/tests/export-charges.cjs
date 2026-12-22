"use strict";
// node tests/export-charges.cjs [--preview] [--ai games.json] [benchmark.json field.json]
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const {parseArgs}=require("node:util");
const root=path.resolve(__dirname,"..");
const {values:{preview,ai},positionals:files}=parseArgs({allowPositionals:true,options:{preview:{type:"boolean"},ai:{type:"string"}}});
assert([0,2].includes(files.length),"请同时提供固定塔和移动编队两份 JSON，或不传路径以重新模拟");
function read(name,index){
  const txt=files.length?fs.readFileSync(path.resolve(root,files[index]),"utf8"):
    execFileSync(process.execPath,[path.join(__dirname,name),"--json",...(index?["--samples","96"]:[])],{encoding:"utf8",maxBuffer:32*1024*1024});
  return JSON.parse(txt.replace(/^\uFEFF/,""));
}
const fixed=read("charge-benchmark.cjs",0), field=read("charge-field.cjs",1);
const catalog=require("./charge-benchmark.cjs").load().catalog;
const names=Object.fromEntries(Object.values(catalog).map(d=>[d.id,d.name]));
const cards=Object.fromEntries(fixed.settings.charges.map(k=>{
  const d=catalog[k];
  return [k,{price:d.cost,size:d.squad||1,hp:d.hp,speed:d.speed,range:d.range,radius:d.splash}];
}));
const {thresholds,settings}=fixed;
function commander(file) {
  if(!file)return "";
  const games=JSON.parse(fs.readFileSync(path.resolve(root,file),"utf8").replace(/^\uFEFF/,""));
  const overview=["简单","中等","困难","精英","噩梦"].map((level,i)=>{
    const set=games.filter(g=>g.level===i);
    if(!set.length)return "";
    const defense=set.filter(g=>["sapper","ram","escort"].includes(g.plan));
    const waves=set.filter(g=>["rifle","mixed"].includes(g.plan)).flatMap(g=>g.launches);
    const seen=waves.filter(w=>w.coveredAtSight!==null);
    const rate=(group,match)=>group.length?group.filter(match).length+" / "+group.length:"—";
    return '<tr><th>'+level+'</th><td>'+rate(defense,g=>g.reaction!=null)+'</td><td>'+
      rate(waves,w=>w.tank)+'</td><td>'+rate(seen,w=>w.coveredAtSight)+'</td><td>'+
      rate(waves,w=>w.damage>0)+'</td></tr>';
  }).join("");
  const seconds=Math.max(...games.map(g=>g.seconds));
  return '<article><h2>人机协同 · '+games.length+' 局开局实测</h2>'+
    '<p>每局观察至多 '+seconds+' 秒。玩家先造四矿两厂，再连续派自爆兵、战车或步坦混合冲锋，检查电脑在发现威胁后 90 秒内是否买入克制单位。统计包含常规采购。</p>'+
    '<table><thead><tr><th>难度</th><td>反制局数</td><td>出击有坦克</td><td>暴露有坦克</td><td>炸出实伤</td></tr></thead><tbody>'+overview+'</tbody></table>'+
    '<p>后三列用步枪班或步坦部队进攻，观察电脑派出的自爆编队。掩护要求前方一屏内有已出击的主战、重型或天启坦克。暴露时只统计已进入玩家视野的编队。实伤按观察时限内至少造成一次扣血计。</p></article>';
}
const rows=fixed.rows.map(r=>{
  const {charge,defense,distance,count,groups,towers,damage,contact,shot,outside,shotHits,shotDamage,safe,duration}=r;
  assert.equal(count,contact+shot);
  const hits=r.deaths.filter(d=>d.actualDamage>0).length;
  const armorDamage=r.armorDamage??r.affected.filter(u=>u.id==="apocalypse").reduce((n,u)=>n+u.damage,0);
  const gunDamage=r.gunDamage??damage-armorDamage;
  return {charge,defense,distance,count,groups,towers,damage,contact,shot,outside,shotHits,shotDamage,safe,duration,hits,gunDamage,armorDamage};
});
for(const r of field){
  assert.equal(r.deployed,r.contact+r.shot+r.unused);
  assert.equal(field.filter(x=>x.id===r.id&&x.defense===r.defense).length,2);
  assert(r.hit<=r.samples&&r.stopped<=r.samples&&r.touched<=r.samples);
}
function show({rows,thresholds,settings,field,cards,names}){
  const $=id=>document.getElementById(id);
  const list=(a,fn)=>a.map(fn).join("");
  const unique=a=>Array.from(new Set(a));
  const btn=(key,v,text,on,cls="")=>'<button class="'+cls+'" data-key="'+key+'" data-value="'+v+'" aria-pressed="'+on+'">'+text+'</button>';
  const select=(key,options,describe)=>list(options,v=>btn(key,v,describe(v),state[key]===String(v)));
  const state={unit:settings.charges[0],page:"fixed",groups:String(settings.groups[0]),distance:String(settings.distances[0]),
    defense:thresholds[0].defense,count:"1",enemy:field[0].defense,sort:"hit"};
  const badge=r=>r.safe?'<b class="safe">安全全拦</b>':r.contact?'<b class="danger">接触引爆</b>':'<b class="gold">提前引爆</b>';
  const metric=(k,v)=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>';
  const label=k=>names[k]||({unarmed:"分散靶车",cluster:"密集靶车",line1:"前线 · 第一线",line2:"中段 · 第二线",line3:"基地 · 第三线"})[k]||"预设防线";
  const cap=n=>n==null?"未达成":n+" 座";
  function render(){
    const d=cards[state.unit];
    $("tabs").innerHTML=select("page",["fixed","field"],p=>p==="field"?"移动遭遇":"固定防御");
    $("units").innerHTML=select("unit",settings.charges,k=>names[k]);
    $("profile").innerHTML=[["单次花费",d.price+" 金"],["每次生产",d.size+(d.size>1?" 人":" 辆")],["个体耐久",d.hp],
      ["移动速度",d.speed],["接触距离",d.range],["爆炸半径",d.radius]].map(([k,v])=>metric(k,v)).join("");
    $("fixed").hidden=state.page!=="fixed";
    $("field").hidden=state.page!=="field";
    if(state.page==="fixed")range();else encounters();
  }
  function range(){
    const filter=r=>r.charge===state.unit&&r.groups===+state.groups&&r.distance===+state.distance;
    const tests=rows.filter(filter),table=thresholds.filter(filter);
    const d=cards[state.unit];
    $("groups").innerHTML=select("groups",settings.groups,n=>n+(d.size>1?" 班 · "+n*d.size+" 人":" 辆"));
    $("distance").innerHTML=select("distance",settings.distances,n=>n);
    $("grid").innerHTML=list(table,t=>{
      const cases=tests.filter(r=>r.defense===t.defense);
      const cells=list(cases,r=>btn("tower",t.defense+"-"+r.towers,r.towers,
        state.defense===t.defense&&+state.count===r.towers,r.safe?"safe":r.contact?"danger":"gold"));
      return '<div class="gun"><h3>'+label(t.defense)+'</h3><div class="cells">'+cells+
        '</div><span>首次零接触 <b>'+cap(t.firstStopped)+'</b></span><span>首次安全全拦 <b>'+cap(t.firstSafe)+'</b></span></div>';
    });
    const r=tests.find(t=>t.defense===state.defense&&t.towers===+state.count);
    $("rangeTitle").innerHTML=label(r.defense)+" × "+r.towers+"　"+badge(r);
    $("facts").innerHTML=[["接触 / 出击",r.contact+" / "+r.count],["击毁 / 出击",r.shot+" / "+r.count],["半径外击毁",r.outside],
      ["有效爆炸",r.hits],["击毁后命中",r.shotHits],["持续时间",r.duration+" 秒"],
      ["总伤害",r.damage],["接触伤害",r.damage-r.shotDamage],["击毁后伤害",r.shotDamage],
      ["防御塔受损",r.gunDamage],["后方靶车受损",r.armorDamage],["基地受损",r.damage-r.gunDamage-r.armorDamage]].map(([k,v])=>metric(k,v)).join("");
    const preset=tests.filter(t=>!table.some(x=>x.defense===t.defense));
    $("lines").innerHTML=list(preset,t=>'<tr><th>'+label(t.defense)+(t.towers?"<small>"+t.towers+" 座塔</small>":"")+
      '</th><td>'+t.contact+"/"+t.count+'</td><td>'+t.hits+'</td><td>'+t.damage+'</td><td>'+badge(t)+'</td></tr>');
    $("max").textContent=settings.maxTowers;
  }
  function encounters(){
    const pool=field.filter(r=>r.id===state.unit);
    const describe=r=>{
      const groups=[];
      for(const k of r.roster){
        if(groups.at(-1)?.k===k)groups.at(-1).n++;
        else groups.push({k,n:1});
      }
      return groups.map(({k,n})=>names[k]+(n>1?" × "+n:"")).join(" + ");
    };
    const avg=(r,k)=>+(r[k]/r.samples).toFixed(1);
    const pct=(r,k)=>+(r[k]*100/r.samples).toFixed(1)+"%";
    const defs=unique(pool.map(r=>r.defense));
    const pair=k=>pool.filter(r=>r.defense===k).sort((a,b)=>Number(a.escort)-Number(b.escort));
    const metrics={touched:"接触率",hit:"命中率",damage:"平均伤害",stopped:"安全全拦率"};
    $("sort").innerHTML=select("sort",Object.keys(metrics),k=>metrics[k]);
    const key=state.sort;
    const val=r=>key==="damage"?avg(r,key):pct(r,key);
    const max=key==="damage"?Math.max(1,...pool.map(r=>avg(r,key))):1;
    const bar=(r,color)=>'<span class="bar '+color+'"><i style="width:'+Math.min(100,r[key]*100/r.samples/max)+'%"></i><b>'+val(r)+'</b></span>';
    defs.sort((a,b)=>pair(b)[1][key]/pair(b)[1].samples-pair(a)[1][key]/pair(a)[1].samples);
    if(!defs.includes(state.enemy))state.enemy=defs[0];
    $("formations").innerHTML=list(defs,k=>{
      const [a,b]=pair(k);
      return btn("enemy",k,'<div>'+describe(a)+'<small>'+a.cost+' 金</small></div><div>'+bar(a,"safe")+bar(b,"gold")+'</div>',k===state.enemy,"formation");
    });
    const [a,b]=pair(state.enemy);
    $("enemy").textContent=describe(a);
    $("sample").textContent="防守方 "+a.cost+" 金 · 两种配置各 "+a.samples+" 波";
    const groups=[
      ["按波判定",null],...Object.keys(metrics).filter(k=>k!=="damage").map(k=>[metrics[k],r=>pct(r,k)+"<small>"+r[k]+" / "+r.samples+" 波</small>"]),
      ["每波平均",null],["自爆伤害",r=>avg(r,"damage")],["其中击毁后伤害",r=>avg(r,"shotDamage")],
      ["坦克另计伤害",r=>avg(r,"tankDamage")],["炸伤人次",r=>avg(r,"hits")],
      ["全部个体合计",null],["自爆单位出击",r=>r.deployed],["接触引爆",r=>r.contact],["遭击毁",r=>r.shot],
      ["其中击毁后命中",r=>r.shotHits],["未引爆",r=>r.unused]
    ];
    $("comparison").innerHTML=list(groups,([k,get])=>get?'<tr><th>'+k+'</th><td>'+get(a)+'</td><td>'+get(b)+'</td></tr>':
      '<tr class="group"><th>'+k+'</th><td class="safe">无掩护</td><td class="gold">坦克掩护</td></tr>');
  }
  document.addEventListener("click",e=>{
    const b=e.target.closest("[data-key]");
    if(!b)return;
    const {key,value}=b.dataset;
    if(key==="tower")[state.defense,state.count]=value.split("-");
    else state[key]=value;
    render();
    if(matchMedia("(max-width:800px)").matches&&["tower","enemy"].includes(key))
      $(key==="tower"?"result":"pair").scrollIntoView({block:"nearest",behavior:"smooth"});
  });
  render();
}
const json=JSON.stringify({rows,thresholds,settings,field,cards,names}).replaceAll("<","\\u003c");
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'">
<title>夜幕战线 · 自爆拦截试验</title>
<style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 23% 0,#163250,transparent 46%),#071120;color:#e8f3ff;font:500 14px/1.55 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;min-height:100vh}
main{width:min(1140px,95%);margin:auto;padding:28px 0}
.safe{color:#54e1bf}.danger{color:#ff907c}.gold{color:#ffd078}
h1,h2,h3,p{margin:0}h1{font-size:clamp(23px,3vw,31px);letter-spacing:.04em}h2{font-size:18px;margin-bottom:9px}h3{font-size:15px}
p,small,footer{color:#acc1d7;font-size:13px}small{display:block;font-size:12px}
header,.row,.tabs,.cells,.gun{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header,.row,.gun{justify-content:space-between}
header{margin-bottom:12px}
em{letter-spacing:.16em;font:italic 800 12px Arial;color:#ffcd79}
article,.metrics{background:linear-gradient(110deg,#112943,#0e2036);border:1px solid #2a4764;border-radius:13px;padding:17px 20px;margin:14px 0}
.metrics{display:grid;grid-template-columns:repeat(6,1fr);gap:15px 5px}
.metrics div{padding-left:12px;border-left:2px solid #37526f}
strong{display:block;font-size:18px}
.cols{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;align-items:start}
.cols article{margin:0 0 14px}.tabs{background:#08172a;border-radius:9px;padding:4px;gap:4px}
button{font:inherit;background:#0b1c31;border:none;color:#cde2f8;padding:8px 13px;border-radius:6px;cursor:pointer}
button:hover{box-shadow:inset 0 0 0 1px #5889a5}
button[aria-pressed=true]{background:#17405a;color:#72edcf;box-shadow:inset 0 0 0 1px #56bfae}
button:focus-visible{outline:2px solid #ffce71}
.gun{border-top:1px solid #2b435d;padding:14px 0;gap:8px;display:grid;grid-template-columns:1fr 1fr}
.gun .cells{grid-column:1/-1}.gun span:last-child{text-align:right}
.gun span{color:#a4bdd5;font-size:12px}.gun span b{color:#ecf6ff;margin-left:5px}
.cells{gap:5px;flex:1;justify-content:flex-end}.gun h3{min-width:64px}
.cells button{padding:7px 0;flex:1;min-width:28px;font-weight:700;border:1px solid currentColor}
.cells button[aria-pressed=true]{color:#04121f;background:#fff;box-shadow:0 0 0 2px #fff4}
.gun span:first-of-type{flex-basis:46%}
#facts{grid-template-columns:repeat(3,1fr);padding:12px 0;background:none;border:none;margin:4px 0}
#facts strong{font-size:16px}
.note{margin:11px 0}
table{width:100%;border-collapse:collapse;text-align:center;font-size:13px}
th{text-align:left;font-weight:550}
th,td{padding:8px 4px;border-bottom:1px solid #243d55}
thead,.group{background:#081a30;color:#a8c0d7;font-size:12px}
#sort button{flex:1;padding:8px 2px}
.formation{display:grid;width:100%;grid-template-columns:43% auto;gap:7px;align-items:center;margin-top:6px;text-align:left;font-size:13px}
.bar{display:flex;align-items:center;justify-content:space-between;font-size:12px;position:relative;padding-right:61px;height:20px}
.bar b{position:absolute;right:0}.bar i{height:5px;border-radius:2px;background:currentColor}
#pair{position:sticky;top:12px}
#comparison th{width:41%}#comparison td{width:29.5%}
#comparison tr>*{padding:6px}
footer{font-size:12px;margin-top:4px}
@media(max-width:1000px){.gun h3{width:100%}.cells{flex-basis:100%}}
@media(max-width:800px){.cols{grid-template-columns:1fr;gap:0}.metrics{grid-template-columns:repeat(3,1fr)}#pair{position:static}
article,.metrics{padding:13px;margin:11px 0}main{padding-top:16px}.tabs{flex:1}.tabs button{flex:1;padding:7px 4px}
.row .tabs{flex:0 1 auto}.gun h3{width:auto}.cells{flex-basis:auto}.gun{gap:7px}
h2{font-size:16px}button{font-size:13px}}
@media(max-width:540px){.gun h3{width:100%}.cells{flex-basis:100%}
header #tabs{flex-basis:100%}
article.row{display:grid;grid-template-columns:70px 1fr}
.row{gap:5px}.row .tabs{flex:1 1 44%}.tabs button{font-size:12px;white-space:nowrap}
.metrics div{padding-left:7px}.metrics strong{font-size:16px}
.gun span,.gun span b,table,thead{font-size:11px}.gun span b{margin-left:1px}
.formation{font-size:12px;padding:8px}.bar{padding-right:48px}small,p{font-size:12px}th,td{padding:8px 2px}}
</style></head>
<body><main>
<header><div><em>NIGHTFRONT　/　1.3.2</em><h1>夜幕战线 · 自爆拦截试验</h1></div><div class="tabs" id="tabs"></div></header>
<div class="row"><p>自爆单位接触目标或被击毁时都会原地爆炸。<b class="gold">零接触也可能造成伤害。</b></p><div class="tabs" id="units"></div></div>
<div class="metrics" id="profile"></div>
<div id="fixed">
<article class="row"><h3>冲锋规模</h3><div class="tabs" id="groups"></div><h3>起始距离</h3><div class="tabs" id="distance"></div></article>
<div class="cols">
<article><h2>同型塔拦截阈值</h2>
<p>数字为塔数，点击查看该波战果。每种配置各测一波。</p>
<p class="note"><b class="danger">■ 有接触</b>　<b class="gold">■ 零接触，仍有风险</b>　<b class="safe">■ 安全全拦</b></p>
<div id="grid"></div>
<p>首次达成只代表最少塔数。增加塔数可能改变命中时机，请逐格查看。未达成表示测到 <span id="max"></span> 座仍未出现该结果。</p></article>
<div>
<article id="result"><h2 id="rangeTitle"></h2><div class="metrics" id="facts"></div>
<p>有效爆炸按造成实际伤害的个体计。零接触要求全部提前被击毁，安全全拦还要求每次击毁均在爆炸半径外，自爆总伤害为零。</p></article>
<article><h2>预设防线与无火力对照</h2>
<table><thead><tr><th>阵地</th><td>接触/出击</td><td>有效爆炸</td><td>伤害</td><td>结果</td></tr></thead><tbody id="lines"></tbody></table>
<p class="note">预设防线保留各线原有塔位与火力，撤去驻军。静止的天启坦克不还击，分散、密集两组的靶车间距分别为 100 和 36。</p>
</article></div></div>
<footer>起始距离从队首中心量至前方目标或防线锚点。同型塔按最小合法间距向后排列。伤害为防守方实际扣除的总耐久，含突破塔群后对后方靶车的伤害。</footer>
</div>
<div id="field" hidden>
<article><h2>移动编队 · 坦克掩护前后</h2><p>每波出击一班自爆兵或一辆自爆战车。两军相向出击，掩护组另有一辆主战坦克在前方开路。两组使用相同的起始阵距和阵型样本。</p></article>
<div class="cols">
<article><div class="tabs" id="sort"></div>
<p class="note"><b class="safe">━ 无掩护</b>　<b class="gold">━ 坦克掩护</b>　按掩护组从高到低排列，点击编队查看详情。</p>
<div id="formations"></div></article>
<article id="pair"><h2 id="enemy"></h2><p id="sample" class="note"></p><table><tbody id="comparison"></tbody></table>
<p class="note">一波内至少一个自爆单位接触即计接触，至少一次爆炸造成实伤即计命中。安全全拦要求全部在半径外被击毁。以上均只统计自爆单位，不含掩护坦克的炮击。</p>
<p>一人或一车各算一个个体。守军先被消灭时，仍存活的自爆单位记为未引爆。炸伤人次可重复，平均值按全部波次计算。</p></article>
</div></div>
${commander(ai)}
<footer>试验只反映这些距离、编队和火力条件。实战中的增援、技能与阵型变化都会影响结果。</footer>
</main><script>(${show.toString()})(${json});</script></body></html>`;
const output=path.join(root,preview?"build":"dist","Nightfront-1.3.2-Charges.html");
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html,"utf8");
console.log(output+" · 固定 "+rows.length+" 波，移动 "+field.reduce((n,r)=>n+r.samples,0)+" 波");
