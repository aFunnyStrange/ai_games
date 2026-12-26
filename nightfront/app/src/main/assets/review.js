(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const storageKey = "nightfront.reports.v1";
  const keep = 5;
  const num = value => Number.isFinite(value) ? value : 0;
  const fmt = n => Math.round(num(n)).toLocaleString("en-US");
  const two = value => String(value).padStart(2,"0");
  const clock = t => two(Math.floor(t/60))+":"+two(Math.floor(t%60));
  const text = value => String(value).slice(0,70).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const tabs = { totals:"双方对比", trends:"全程曲线", roster:"兵种表现", events:"战况记录" };
  const axes = { income:"每秒收入", earned:"累计收入", spent:"生产开支", gold:"库存", rate:"产速", army:"兵力",
    damage:"伤害", kills:"击毁", losses:"损失", edge:"占地", hp:"基地" };
  const fields = [...Object.keys(axes),"line","trained","built","repairs","absorbed","supplies","peakArmy","peakIncome","merged","dealtEnergy","hurtEnergy"];
  const roster = { ...Sim.catalog, base:{name:"主基地"}, strike:{name:"空袭"}, cruise:{name:"巡航导弹"}, repair:{name:"抢修"}, supply:{name:"维修补给"} };
  const unitFields = ["orders","byUnit","skills","killsByUnit","lossesByUnit","dealtValueByUnit","lostValueByUnit","repairsByUnit"];
  const cap=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  const pair = (record,rows) => [rows[record.side],rows[1-record.side]];
  const amount = (key,n) => key==="rate" ? "×"+num(n).toFixed(2) : fmt(n);
  const empty = label => '<div class="emptyReport">'+label+'</div>';

  // Both LAN reports and local records are untrusted. Retain only numeric
  // metrics, known card / skill ids and a bounded, text-only event stream.
  function normalize(raw) {
    function twoSides(rows,summary=false) {
      return [0,1].map(i=>{
        const source=rows[i];
        const out={};
        for(const key of fields)if(Object.hasOwn(source,key))out[key]=num(source[key]);
        if(summary)for(const key of unitFields) {
          // A legacy report cannot distinguish zero losses from no tracking.
          if(!["orders","byUnit","skills"].includes(key) && !source[key])continue;
          out[key]={};
          for(const id of Object.keys(key==="skills"?Tactics.skills:roster)) {
            const count=num(source[key]?.[id]);
            if(count>0)out[key][id]=count;
          }
        }
        return out;
      });
    }
    const record={
      side:raw.side===1?1:0, outcome:[0,1].includes(raw.outcome)?raw.outcome:2, date:num(raw.date),
      ...(typeof raw.customAI==="string" && /^(?:AI · |LAN · |LAN → )[\w.-]{1,32}$/.test(raw.customAI)?{customAI:raw.customAI}:{}),
      duration:Math.max(0,num(raw.duration)), difficulty:Number.isInteger(raw.difficulty)?raw.difficulty:-1,
      trialVersion:raw.trialVersion===111?111:undefined,
      shortMap:raw.shortMap===true,
      variant:["swap","trial","escort","pursuit"].includes(raw.variant)?raw.variant:undefined,
      rescued:num(raw.rescued),lost:num(raw.lost),wave:num(raw.wave),
      legs:(Array.isArray(raw.legs)?raw.legs.slice(0,2):[raw.first,raw.second]).filter(Boolean).map(a=>({seconds:num(a.seconds),lines:num(a.lines),damage:num(a.damage),base:num(a.base),breach:!!a.breach})),
      relay:Array.isArray(raw.relay)&&raw.relay.length===2?raw.relay.map(num):undefined, attacker:[0,1].includes(raw.attacker)?raw.attacker:undefined, mcp:raw.mcp===true, teams:twoSides(raw.teams,true),
      events:(raw.events||[]).slice(-600).map(e=>({side:e.side===0?0:e.side===1?1:2,time:Math.max(0,num(e.time)),text:String(e.text).slice(0,70)})).sort((a,b)=>a.time-b.time),
      history:(raw.history||[]).slice(-481).map(h=>({time:Math.max(0,num(h.time)),teams:twoSides(h.teams)})).sort((a,b)=>a.time-b.time)
    };
    if(record.difficulty>=0 && (raw.modifiers?.gold===true || raw.modifiers?.cooldown===true)) {
      record.modifiers={gold:raw.modifiers.gold===true,cooldown:raw.modifiers.cooldown===true};
    }
    return record;
  }

  // The standalone Node guest has no WebView storage. Share the same
  // filtering and size limits when it saves its final report.
  if(typeof module!=="undefined" && module.exports){
    module.exports={normalize};
    return;
  }

  function load() {
    try {
      return JSON.parse(localStorage.getItem(storageKey)||"[]").slice(0,keep).flatMap(raw=>{
        try{return [normalize(raw)];}catch{return [];}
      });
    } catch {return [];}
  }
  let games=load(), index=0, tab="totals", axis="income", cursor=0, renderDialog;
  let graph, windowStart=0, zoom=1, eventTime=null, category="all", detail="battle", sort="all";
  function resetView() {
    cursor=games[index]?.duration||0;
    zoom=1;
    windowStart=0;
    eventTime=null;
    category="all";
    sort="all";
  }
  function save(s,side,solo,mcp=false) {
    if(solo && s.usedModifiers)return false;
    try {
      const log=normalize({ ...Sim.report(s), side, outcome:s.winner, duration:Sim.elapsed(s),
        date:Date.now(), mcp, customAI:s.customAI, difficulty:solo?s.difficulty:-1 });
      games=[log,...games].slice(0,keep);
    } catch { return false; }
    try {
      localStorage.setItem(storageKey,JSON.stringify(games));
    } catch {
      // Still allow viewing the current battle if the WebView quota is full.
      return false;
    }
    return true;
  }
  function summary(record) {
    const teams=pair(record,record.teams);
    function compare(label,values) {
      const [a,b]=values;
      const high=Math.max(a,b,1);
      return '<div class="duo"><b>'+fmt(a)+'</b><i><em style="width:'+100*a/high+'%"></em></i>'+
        '<span>'+label+'</span><i><em style="width:'+100*b/high+'%"></em></i><b>'+fmt(b)+'</b></div>';
    }
    const stats=[
      ["earned","累计收入"],["spent","生产开支"],["peakIncome","收入峰值 / 秒"],["gold","结余"],
      ["damage","累计伤害"],["kills","击毁"],["losses","损失"],["peakArmy","兵力峰值"],
      ["trained","出兵数"],["built","建筑数"],["merged","合并次数"],["supplies","取得补给"],
      ["repairs","恢复耐久"],["absorbed","护盾吸收"],["hp","基地耐久"],["edge","占地距离"],
      ["dealtEnergy","命中回能"],["hurtEnergy","受击回能"],
    ];
    const key=label=>'<div class="compareKey"><b>我方</b>'+label+'<b>敌方</b></div>';
    const used=[record.modifiers?.gold && "无限金币",record.modifiers?.cooldown && "无冷却"].filter(Boolean);
    return key(used.length?used.join(" / "):"战局统计")+stats.map(([id,label])=>compare(label,teams.map(t=>num(t[id])))).join("")+
      key("技能使用次数")+Object.entries(Tactics.skills).map(([id,d])=>compare(d.name,teams.map(t=>num(t.skills[id])))).join("");
  }

  function choices(attr,values,active) {
    return Object.entries(values).map(([key,label])=>'<button data-'+attr+'="'+key+'" class="'+
      (key===active?"active":"")+'" aria-pressed="'+(key===active)+'">'+label+'</button>').join("");
  }

  const groups={battle:"战损与输出",value:"战损价值",output:"生产与支援"};
  const columns={battle:["伤害","击毁 / 损失","战损比"],value:["击毁金额","损失金额","交换比"],output:["下单","伤害占比","恢复耐久"],legacy:["下单","伤害","伤害占比"]};
  const ratio=(a,b)=>b?a/b:a?Infinity:null;
  function units(record) {
    const teams=pair(record,record.teams);
    const options={};
    if(teams.every(t=>t.killsByUnit && t.lossesByUnit))options.battle=groups.battle;
    if(teams.every(t=>t.dealtValueByUnit && t.lostValueByUnit))options.value=groups.value;
    if(options.battle||teams.some(t=>t.repairsByUnit))options.output=groups.output;
    else options.legacy="生产与输出";
    const view=Object.hasOwn(options,detail)?detail:options.legacy?"legacy":"output";
    const ranks=[];
    for(const [id,{name}] of Object.entries(roster)){
      const sides=teams.map(t=>{
        const field=k=>num(t[k]?.[id]);
        const [orders,harm,kills,losses,dealt,lost,healed]=["orders","byUnit","killsByUnit","lossesByUnit",
          "dealtValueByUnit","lostValueByUnit","repairsByUnit"].map(field);
        const share=t.damage?harm/t.damage:0;
        const cells={
          battle:[harm,kills,ratio(kills,losses)],
          value:[dealt,lost,ratio(dealt,lost)],
          output:[orders,share,t.repairsByUnit?healed:null],
          legacy:[orders,harm,share],
        }[view];
        const label=cells.map((value,c)=>{
          if(value===null)return "—";
          if(view==="battle"&&c===1)return fmt(kills)+" / "+fmt(losses);
          if((view==="battle"||view==="value")&&c===2)return value===Infinity?"无损":value.toFixed(2);
          if(view==="output"&&c===1||view==="legacy"&&c===2)return (share*100).toFixed(1)+"%";
          return fmt(value);
        });
        return {cells,label,harm,active:orders||harm||kills||losses||dealt||lost||healed};
      });
      if(sides.some(v=>v.active))ranks.push({name,sides,total:sides[0].harm+sides[1].harm});
    }
    if(!ranks.length)return empty("本局没有生产或战斗记录");
    const active=sort==="all"?null:sort.split("-").map(Number);
    const score=r=>active?r.sides[active[0]].cells[active[1]]??-1:r.total;
    ranks.sort((a,b)=>score(b)-score(a)||b.total-a.total);
    const note=!options.battle?"旧战报保留订单和输出，未记录分兵种战损。":
      view==="battle"?"战损比 = 击毁 ÷ 损失 · 步兵按人，自爆计入损失。":
      view==="value"?"交换比 = 击毁金额 ÷ 损失金额 · 按单位造价折算，步兵按人分摊。":
        "步兵按班下单 · 恢复量包含支援、技能与返航补修。";
    const high=Math.max(1,...ranks.flatMap(r=>r.sides.map(s=>s.harm)));
    const order=[[0,0],[0,1],[0,2],null,[1,2],[1,1],[1,0]];
    const heads=order.map(pos=>{
      if(!pos)return '<button data-rank="all" class="'+(active?"":"sorted")+'">单位'+(active?"":" ↓")+'</button>';
      const [s,c]=pos,key=s+"-"+c;
      const header=columns[view][c];
      return '<button data-rank="'+key+'" class="'+(key===sort?"sorted":"")+'">'+(s?"敌":"我")+header+(key===sort?" ↓":"")+'</button>';
    });
    return '<div class="unitReport"><div class="reportTools">'+choices("detail",options,view)+
      '<small>'+note+'</small></div><div class="rosterRow rosterHead">'+heads.join("")+'</div><div class="reportList">'+
      ranks.map(r=>'<div class="rosterRow">'+order.map(pos=>{
        if(!pos)return "<span>"+r.name+"</span>";
        const [s,c]=pos,m=r.sides[s];
        const width=view==="battle"&&c===0||(view==="output"||view==="legacy")&&c===1?100*m.harm/high:0;
        return '<b style="--share:'+width+'%">'+m.label[c]+'</b>';
      }).join("")+"</div>").join("")+
      '<div class="reportTip">点列名按该项降序，点「单位」按双方总伤害排序。无损表示有击毁且没有损失，横线表示无记录或双方均为零。金额按原价累计后取整。</div></div></div>';
  }

  const filters={all:"全部",combat:"攻防",economy:"生产",skills:"技能",supply:"补给"};
  const eventGroup=e=>/^发动/.test(e.text)?"skills":/^夺取/.test(e.text)?"supply":
    /首次生产|合并至/.test(e.text)?"economy":"combat";
  function timeline(record) {
    if(!record.events.length)return empty("没有事件记录");
    const buckets=new Map();
    for(const e of record.events) {
      if(category!=="all"&&eventGroup(e)!==category)continue;
      if(!buckets.has(e.time))buckets.set(e.time,[[],[],[]]);
      buckets.get(e.time)[e.side===2?2:e.side===record.side?0:1].push(text(e.text));
    }
    let section=-1,list="";
    for(const [time,[own,foe,world]] of buckets){
      const period=Math.floor(time/120);
      if(period!==section) {
        section=period;
        const end=Math.max(time,Math.min((period+1)*120,Math.ceil(record.duration)));
        list+='<div class="period"><b>我方</b>'+clock(period*120)+" — "+clock(end)+'<b>敌方</b></div>';
      }
      const start='<button data-moment="'+time+'" class="reportEvent';
      if(own.length||foe.length)list+=start+'"><b>'+own.join("<br>")+'</b><span>'+clock(time)+'</span><b>'+foe.join("<br>")+'</b></button>';
      if(world.length)list+=start+' world"><span>'+clock(time)+'</span><strong>战场　'+world.join(" · ")+'</strong></button>';
    }
    return '<div class="eventReport"><div class="reportTools">'+choices("category",filters,category)+
      '<small>点记录看曲线 · 同一时刻并排显示</small></div><div class="reportList">'+(list||empty("暂无此类战况"))+'</div></div>';
  }

  // Coordinates stay in game seconds. Changing a metric preserves the visible
  // time range, even after several rounds of sampling in a long match.
  function trends(record) {
    const {history}=record;
    if(!history.length)return empty("没有曲线记录");
    const rows=history.map(h=>({time:h.time,values:pair(record,h.teams).map(t=>num(t[axis]))}));
    const duration=Math.max(1,record.duration,rows.at(-1).time);
    graph={rows,duration,record,maxZoom:cap((rows.length-1)/6,1,64)};
    return '<div class="reviewTimeline"><div class="axes">'+choices("axis",axes,axis)+'</div>'+
      '<div id="reading"><b id="readOwn"></b><div class="timeStep">'+
        '<button id="pointPrev" data-step="-1" aria-label="上一个采样点">‹</button><span id="readTime"></span>'+
        '<button id="pointNext" data-step="1" aria-label="下一个采样点">›</button></div><b id="readFoe"></b>'+
        '<div class="plotTools"><button data-scale="out" id="scaleOut" aria-label="缩小时间轴">−</button>'+
        '<span id="zoomValue"></span><button data-scale="in" id="scaleIn" aria-label="放大时间轴">＋</button>'+
        '<button data-scale="all" id="scaleReset">全程</button></div></div>'+
      '<div class="plot"><div class="ticks" id="ticks"></div><div id="trendGraph" tabindex="0" aria-label="点选时间，双指缩放，放大后横滑平移">'+
      '<div id="trace"></div><i id="needle"></i><i id="ownDot"></i><i id="foeDot"></i><div class="scale" id="scale"></div></div></div>'+
      '<div id="trackRow"><span>00:00</span><div id="timeTrack" aria-label="滑动浏览整局"><div id="miniPlot"></div><i id="timeWindow"></i><i id="trackNeedle"></i></div><span>'+clock(duration)+'</span></div>'+
      '<div class="reportMemo"><b id="lastOwn"></b><span id="plotHint"></span><b id="lastFoe"></b></div></div>';
  }

  function plotLines(rows,range,high) {
    const x=t=>(t-range.left)/(range.right-range.left);
    const line=(side,ink)=>'<polyline points="'+rows.map(({time,values})=>
      (1000*x(time)).toFixed(2)+","+(240-230*values[side]/high).toFixed(2)).join(" ")+
      '" fill="none" stroke="'+ink+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    return '<svg viewBox="0 0 1000 250" preserveAspectRatio="none" aria-hidden="true">'+line(1,"#ff7867")+line(0,"#52f5d0")+'</svg>';
  }

  function nearest(t,visible=false) {
    const {rows}=graph;
    let pick=null;
    for(const row of rows){
      if(visible&&(row.time<windowStart-1e-6||row.time>graph.end+1e-6))continue;
      if(!pick||Math.abs(row.time-t)<=Math.abs(pick.time-t))pick=row;
    }
    return pick||nearest(t);
  }
  function setCursor(t) {
    const {span,high,record}=graph;
    const point=nearest(t,true);
    cursor=point.time;
    const x=cap((cursor-windowStart)/span,0,1)*100+"%";
    $("#readOwn").textContent="我方　"+amount(axis,point.values[0]);
    $("#readFoe").textContent="敌方　"+amount(axis,point.values[1]);
    $("#readTime").textContent=clock(cursor)+"　"+axes[axis];
    $("#pointPrev").disabled=point===graph.rows[0];
    $("#pointNext").disabled=point===graph.rows.at(-1);
    $("#needle").style.left=x;
    $("#trackNeedle").style.left=100*cursor/graph.duration+"%";
    point.values.forEach((value,i)=>{
      const dot=$(i?"#foeDot":"#ownDot");
      dot.style.left=x;
      dot.style.top=(96-92*value/high)+"%";
      const at=eventTime??cursor;
      const e=record.events.findLast(e=>e.side===(i?1-record.side:record.side)&&e.time<=at+.001);
      $(i?"#lastFoe":"#lastOwn").textContent=e?clock(e.time)+" · "+e.text:"";
    });
    const focused=eventTime!==null&&record.events.find(e=>e.time===eventTime&&e.side===2);
    $("#plotHint").textContent=focused?clock(eventTime)+" · "+focused.text:eventTime!==null?
      "事件 "+clock(eventTime)+" · 最近采样":zoom===1?"拖动读数 · 双指缩放":"横滑平移 · 点图读数";
  }
  function draw(start,level,t){
    const {rows,duration,maxZoom,record}=graph;
    zoom=cap(level,1,maxZoom);
    const span=duration/zoom;
    windowStart=cap(start,0,duration-span);
    const end=windowStart+span;
    let first=rows.findIndex(r=>r.time>=windowStart),last=rows.findLastIndex(r=>r.time<=end);
    if(first<0)first=rows.length-1;
    if(last<0)last=0;
    const visible=rows.slice(Math.max(0,first-1),last+2);
    const high=Math.max(1,...visible.flatMap(r=>r.values));
    Object.assign(graph,{span,end,high});
    // Only major events receive full-height markers. Bundle coincident
    // markers so that closely spaced breaches never cover the traces.
    let previous=-1,marks="";
    for(const e of record.events)if(e.time>=windowStart&&e.time<=end&&/^(攻破|决战)/.test(e.text)){
      const x=(e.time-windowStart)/span;
      if(x-previous<.012)continue;
      previous=x;
      marks+='<i class="plotFlag '+(e.side===2?"neutral":e.side===record.side?"own":"foe")+'" style="left:'+100*x+'%"></i>';
    }
    $("#trace").innerHTML=marks+plotLines(visible,{left:windowStart,right:end},high);
    $("#ticks").innerHTML=[high,high/2,0].map(n=>"<b>"+amount(axis,n)+"</b>").join("");
    $("#scale").innerHTML=(span<4?[0,1]:[0,.25,.5,.75,1]).map(f=>"<b>"+clock(windowStart+span*f)+"</b>").join("");
    $("#timeWindow").style.left=100*windowStart/duration+"%";
    $("#timeWindow").style.width=100/zoom+"%";
    $("#zoomValue").textContent=Number(zoom.toFixed(1))+"×";
    $("#scaleIn").disabled=zoom>=maxZoom;
    $("#scaleReset").disabled=$("#scaleOut").disabled=zoom<=1;
    setCursor(t);
  }
  function focus(t){
    const point=nearest(t);
    const start=point.time<windowStart||point.time>graph.end?point.time-graph.span/2:windowStart;
    draw(start,zoom,point.time);
  }
  function navigate(scale,step){
    if(!graph)return;
    const {duration,rows,maxZoom}=graph;
    if(step){
      eventTime=null;
      const at=rows.indexOf(nearest(cursor));
      const i=step==="first"?0:step==="last"?rows.length-1:cap(at+Number(step),0,rows.length-1);
      if(rows[i])focus(rows[i].time);
    }else if(scale){
      const level=cap(scale==="all"?1:scale==="in"?zoom*2:zoom/2,1,maxZoom);
      draw(cursor-duration/level/2,level,cursor);
    }
  }
  function bindChart() {
    const chart=$("#trendGraph"),track=$("#timeTrack");
    const {duration,rows,maxZoom}=graph;
    $("#miniPlot").innerHTML=plotLines(rows,{left:0,right:duration},Math.max(1,...rows.flatMap(r=>r.values)));
    draw(windowStart,zoom,cursor);
    const fraction=(el,x)=>{
      const rect=el.getBoundingClientRect();
      return cap((x-rect.left)/Math.max(rect.width,1),0,1);
    };
    let gesture;
    const pointers=new Map();
    function begin() {
      const [a,b]=pointers.values();
      if(!a)return;
      const center=b?(a.x+b.x)/2:a.x;
      const pos=fraction(chart,center);
      gesture={center,pos,level:zoom,span:graph.span,start:windowStart,distance:b?Math.max(1,Math.abs(a.x-b.x)):0,
        time:windowStart+pos*graph.span,drag:!!b};
    }
    chart.onpointerdown=e=>{
      if(pointers.size>=2)return;
      eventTime=null;
      pointers.set(e.pointerId,{x:e.clientX});
      if(e.isTrusted!==false)chart.setPointerCapture(e.pointerId);
      begin();
      if(pointers.size===1&&zoom===1)setCursor(gesture.time);
    };
    chart.onpointermove=e=>{
      if(!pointers.has(e.pointerId))return;
      pointers.get(e.pointerId).x=e.clientX;
      const [a,b]=pointers.values();
      const g=gesture;
      if(b){
        const level=cap(g.level*Math.abs(a.x-b.x)/g.distance,1,maxZoom);
        const pos=fraction(chart,(a.x+b.x)/2);
        draw(g.time-duration/level*pos,level,g.time);
      }else if(g.level===1){
        setCursor(duration*fraction(chart,a.x));
      }else if(g.drag||Math.abs(a.x-g.center)>3){
        g.drag=true;
        const start=cap(g.start+(g.pos-fraction(chart,a.x))*g.span,0,duration-g.span);
        draw(start,g.level,start+g.span/2);
      }
    };
    chart.onpointerup=chart.onpointercancel=chart.onlostpointercapture=e=>{
      if(!pointers.delete(e.pointerId))return;
      if(pointers.size){begin();gesture.drag=true;}
      else if(e.type==="pointerup"&&!gesture.drag)setCursor(windowStart+graph.span*fraction(chart,e.clientX));
    };
    let finger=null,offset=0;
    function slide(e) {
      const t=fraction(track,e.clientX)*duration;
      if(zoom===1)return setCursor(t);
      const start=cap(t-offset,0,duration-graph.span);
      draw(start,zoom,start+graph.span/2);
    }
    track.onpointerdown=e=>{
      if(e.isPrimary===false)return;
      eventTime=null;
      if(e.isTrusted!==false)track.setPointerCapture(e.pointerId);
      finger=e.pointerId;
      const t=fraction(track,e.clientX)*duration;
      offset=t>=windowStart&&t<=graph.end?t-windowStart:graph.span/2;
      slide(e);
    };
    track.onpointermove=e=>{if(finger===e.pointerId)slide(e);};
    track.onpointerup=track.onpointercancel=track.onlostpointercapture=()=>{finger=null;};
    chart.onkeydown=e=>{
      const step={ArrowLeft:"-1",ArrowRight:"1",Home:"first",End:"last"}[e.key];
      const scale={"+":"in","=":"in","-":"out","0":"all"}[e.key];
      if(step||scale){e.preventDefault();navigate(scale,step);}
    };
  }

  function headline(record) {
    const date=new Date(record.date);
    const label=record.outcome===record.side?"胜利":record.outcome===2?"战平":"战败";
    const mode=(record.variant==="swap"?"攻守换边赛 "+record.legs.map(a=>a.breach?Math.ceil(a.seconds)+"s":record.shortMap?(a.lines?'基地':'炮塔')+' '+Math.floor(100*(a.lines?a.base:a.damage))+'%':a.lines+"+"+Math.floor((a.lines===3?a.base:a.damage)*100)+"%").join(" / ")+" · ":
      record.variant==="trial"?"同题挑战 01 · "+record.wave+"/5 · ":record.variant?(record.attacker===record.side?"断后追击":"断后护送")+" "+record.rescued+" / "+record.lost+" · ":record.relay?"中继站争夺 "+record.relay[record.side]+" : "+record.relay[1-record.side]+" · ":record.attacker===undefined?"":record.attacker===record.side?"限时进攻 · ":"限时防守 · ")+(record.trialVersion===111?"v1.11.0":record.customAI || Sim.difficulties[record.difficulty]?.name || "联机")+(record.mcp?" · MCP":record.modifiers?" · 畅玩":"");
    const stamp=two(date.getMonth()+1)+"/"+two(date.getDate())+" "+two(date.getHours())+":"+two(date.getMinutes());
    const choose=(offset,label)=>'<button data-offset="'+offset+'" '+(games[index+offset]?"":"disabled")+'>'+label+'</button>';
    return '<div class="reportPicker">'+choose(1,"‹ 上一局")+'<span><b>'+mode+" · "+label+'</b>　'+clock(record.duration)+
      '　'+stamp+'　'+(index+1)+' / '+games.length+'</span>'+choose(-1,"下一局 ›")+'</div>';
  }

  function render() {
    graph=null;
    const record=games[index];
    if(!record)return renderDialog("review","战后复盘","<p>还没有战报。完成对局后，这里会保留本机最近五局的记录。</p>");
    const nav='<nav>'+Object.entries(tabs).map(([id,name])=>'<button data-analysis="'+id+'" class="'+
      (id===tab?"active":"")+'">'+name+'</button>').join("")+'</nav>';
    const panel={totals:summary,trends,roster:units,events:timeline}[tab](record);
    renderDialog("review","战后复盘",'<div id="review">'+headline(record)+nav+'<div class="reportPanel">'+panel+'</div></div>');
    if(graph)bindChart();
  }
  function open(modal) {
    index=0;
    tab="totals";
    axis="income";
    detail="battle";
    resetView();
    renderDialog=modal;
    render();
  }
  function select({offset,analysis,moment,axis:key,scale,step,detail:mode,rank,category:group}) {
    if(scale||step)return navigate(scale,step);
    if(offset && games[index+Number(offset)]) {
      index+=Number(offset);
      resetView();
    } else if(analysis && Object.hasOwn(tabs,analysis))tab=analysis;
    else if(key && Object.hasOwn(axes,key))axis=key;
    else if(mode && Object.hasOwn(groups,mode)){detail=mode;sort="all";}
    else if(rank==="all"||/^[01]-[012]$/.test(rank))sort=rank;
    else if(group && Object.hasOwn(filters,group))category=group;
    else if(moment!==undefined&&Number.isFinite(Number(moment))) {
      tab="trends";
      cursor=eventTime=Number(moment);
      windowStart=cursor-games[index].duration/zoom/2;
    } else return;
    render();
  }
  globalThis.BattleReview={save,open,select};
})();
