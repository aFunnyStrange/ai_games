// The editable deployment is independent of the simulation. Every start
// builds a fresh match from the same orders and seed, including after losses.
globalThis.RangeLab=(()=>{
  "use strict";
  const key="nightfront.range.v1";
  const tr=(cn,en)=>Locale.english?en:cn;
  const $=q=>document.querySelector(q);
  const btn=(id,label,css="")=>'<button type="button" data-lab="'+id+'" class="'+css+'">'+label+'</button>';
  const sides=[0,1], names=()=>[tr("青方","Jade"),tr("红方","Red")];
  const presets=[
    [[["tank",3,300]],[["behemoth",1,300],["hunter",2,405]]],
    [[["tank",2,290],["ram",3,570]],[["hunter",2,290],["tank",1,335]]],
    [[["fighter",2,600],["bomber",2,770]],[["sam",2,195],["flak",1,400]]]
  ];
  let rosterUI,press,ignoreClick=false;
  function endPress(){
    if(!press)return;
    clearTimeout(press.timer);
    press=null;
    $("#labInfo").hidden=true;
  }
  let root,armies,side=0,tab="armor",seconds=90,run,rate,paused,seq,lastTick,prior,selected,drag;
  const roster=i=>$("#rangeList"+i);
  function remember(){
    try{localStorage.setItem(key,JSON.stringify({armies,seconds}));}catch{}
  }
  function preset(n){
    armies=presets[n].map(a=>a.map(([id,count,x])=>({id,count,x})));
    side=0;selected=0;
  }
  function open(ui){
    if(root)return;
    rosterUI=ui;
    drag=null;
    if(!armies){
      preset(0);
      try{
        const data=JSON.parse(localStorage.getItem(key));
        if(data?.armies?.length===2 && data.armies.every(a=>Array.isArray(a)&&Sim.rangeCost(a).slots<=Sim.MAX_ARMY)){
          armies=data.armies;
          if([30,60,90,180].includes(data.seconds))seconds=data.seconds;
        }
      }catch{}
    }
    $("#home").hidden=true;
    root=document.createElement("section");
    root.id="rangeLab";
    document.body.append(root);
    root.addEventListener("click",click);
    root.addEventListener("pointerdown",e=>{
      e.stopPropagation();Sfx.unlock();
      if(!e.isPrimary || e.button!==0)return;
      endPress();
      ignoreClick=false;
      const card=e.target.closest('[data-lab^="add-"],.labName');
      if(card){
        const [,arg,j]=card.dataset.lab.split("-");
        const id=card.classList.contains("labName")?armies[arg][j].id:arg;
        card.setPointerCapture(e.pointerId);
        press={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
          ignoreClick=true;
          const panel=$("#labInfo");
          panel.innerHTML=rosterUI.unitInfo(Sim.catalog[id]);
          panel.hidden=false;
        },360)};
      }
      if(e.target.id==="labField")drag={id:e.pointerId,x:e.clientX};
      else if(e.target.closest(".labShelf") && e.pointerType==="mouse")
        drag={id:e.pointerId,x:e.clientX,shelf:e.target.closest(".labShelf"),start:e.target.closest(".labShelf").scrollLeft};
      if(drag && !drag.shelf)e.target.setPointerCapture(e.pointerId);
    });
    root.addEventListener("pointermove",e=>{
      if(press?.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>7){
        ignoreClick=true;
        endPress();
      }
      if(!drag || drag.id!==e.pointerId)return;
      if(drag.shelf){
        const dx=e.clientX-drag.x;
        if(Math.abs(dx)>7){ignoreClick=true;drag.shelf.scrollLeft=drag.start-dx;}
      }else{Renderer.drag(e.clientX-drag.x);drag.x=e.clientX;}
    });
    function release(e){
      if(press?.id===e.pointerId)endPress();
      if(drag?.id===e.pointerId)drag=null;
    }
    root.addEventListener("pointerup",e=>{e.stopPropagation();release(e);});
    root.addEventListener("pointercancel",release);
    root.addEventListener("lostpointercapture",release);
    root.addEventListener("contextmenu",e=>e.preventDefault());
    root.addEventListener("wheel",e=>{
      const shelf=e.target.closest(".labShelf");
      if(shelf){shelf.scrollLeft+=e.deltaY || e.deltaX;e.preventDefault();}
    },{passive:false});
    root.addEventListener("input",e=>{
      const el=e.target;
      if(el.dataset.at===undefined)return;
      const i=Number(el.dataset.team),j=Number(el.dataset.at);
      armies[i][j].x=Number(el.value);
      el.nextElementSibling.textContent=el.value;
      focus(i,j);remember();
    });
    edit();
  }
  function back(){
    endPress();
    if(run)return edit();
    root.remove();root=null;drag=null;$("#home").hidden=false;
  }
  function edit(){
    run=null;drag=null;
    root.className="editing";
    root.innerHTML='<div class="labBar">'+btn("exit","‹ "+tr("主界面","Home"))+'<strong>'+tr("战术靶场","Training range")+'</strong>'+
      btn("presets",tr("预设","Presets"))+btn("swap",tr("交换双方","Swap"))+btn("limit",seconds+" s")+
      btn("preview",tr("预览站位","Preview"))+btn("play",tr("开始战斗","Fight"),"gold")+'</div><div class="labSides">'+sides.map(i=>
      '<div class="labTeam" data-army="'+i+'"><div class="labHead">'+btn("team"+i,names()[i])+
      '<span id="labTotal'+i+'"></span>'+btn("copy"+i,tr("镜像","Mirror"))+btn("clear"+i,tr("清空","Clear"))+
      '</div><div class="labRows" id="rangeList'+i+'"></div></div>').join("")+'</div>'+
      '<div id="labHint"></div><div class="labTabs">'+rosterUI.tabs.map(({id,label})=>btn("tab-"+id,label)).join("")+
      '</div><div class="labShelf"></div><div id="labInfo" hidden></div>';
    sides.forEach(refresh);
    catalog();
  }
  function focus(i,j){
    side=i;selected=j;
    for(const el of root.querySelectorAll("[data-army]"))el.classList.toggle("current",Number(el.dataset.army)===i);
    for(const el of root.querySelectorAll(".labRow"))el.classList.toggle("chosen",el.dataset.row===i+"-"+j);
    $("#labHint").textContent=names()[i]+tr(" · 点左右阵容切换，点卡添加，长按查看详情。滑杆调距，镜像复制对方阵容。"," · Tap a side, then a card to add. Hold for details. Slide to set distance. Mirror copies the other side.");
  }
  function refresh(i){
    const el=roster(i),scroll=el.scrollTop;
    const {cost,slots}=Sim.rangeCost(armies[i]);
    $("#labTotal"+i).textContent=cost+" "+tr("金","G")+"  ·  "+slots+"/"+Sim.MAX_ARMY;
    el.innerHTML=armies[i].map(({id,count,x},j)=>{
      const d=Sim.catalog[id],k=i+"-"+j;
      return '<div class="labRow" data-row="'+k+'">'+btn("pick-"+k,Locale.text(d.name)+(d.squad?" ×"+d.squad:""),"labName")+
        btn("minus-"+k,"−")+'<b>'+count+'</b>'+btn("plus-"+k,"+")+
        '<input type="range" aria-label="'+tr("距中线","Distance")+'" min="0" max="1200" step="5" dir="'+(i?"ltr":"rtl")+'" data-team="'+i+'" data-at="'+j+'" value="'+x+'"><output>'+x+'</output>'+btn("del-"+k,"×")+'</div>';
    }).join("") || btn("team"+i,tr("＋ 选择此方，再点下方兵种","＋ Select side and add units"),"labEmpty");
    el.scrollTop=scroll;
    focus(side,selected);
    $("#rangeLab [data-lab=preview]").disabled=$("#rangeLab [data-lab=play]").disabled=armies.some(a=>!a.length);
    remember();
  }
  function catalog(){
    for(const el of root.querySelectorAll(".labTabs button"))el.classList.toggle("on",el.dataset.lab==="tab-"+tab);
    const shelf=$("#rangeLab .labShelf");
    shelf.innerHTML=rosterUI.unitsInTab(tab).filter(d=>!d.income).map(d=>
      btn("add-"+d.id,'<span>'+Locale.text(d.name)+(d.squad?" ×"+d.squad:"")+'</span><canvas width="160" height="68"></canvas><small>＋ '+d.cost+' '+tr("金","G")+'</small>')).join("");
    for(const b of shelf.children)Renderer.icon(b.querySelector("canvas"),b.dataset.lab.slice(4),"#b6d4ed");
    shelf.scrollLeft=0;
  }
  function click(e){
    e.stopPropagation();
    if(ignoreClick){ignoreClick=false;return;}
    const b=e.target.closest("[data-lab]");
    if(!b){
      const panel=e.target.closest("[data-army]");
      if(!panel)return;
      const i=Number(panel.dataset.army),row=e.target.closest("[data-row]");
      return focus(i,row?Number(row.dataset.row.split("-")[1]):i===side?selected:0);
    }
    if(b.disabled)return;
    const id=b.dataset.lab,[op,arg,j]=id.split("-");
    if(id==="exit")return back();
    if(id==="play" || id==="preview")return start(id==="preview");
    if(id==="edit")return edit();
    if(id==="pause"){paused=!paused;lastTick=-1;b.textContent=paused?"▶":"Ⅱ";return;}
    if(id==="speed"){rate=rate===4?1:rate*2;b.textContent=rate+"×";return;}
    if(id==="center")return Renderer.center(Sim.WIDTH/2);
    if(id==="look0" || id==="look1"){
      const troops=run.units.filter(u=>u.side===Number(id.at(-1)) && !u.returning);
      if(troops.length)Renderer.center(troops.reduce((n,u)=>n+u.x,0)/troops.length);
      return;
    }
    if(id==="limit"){seconds=({30:60,60:90,90:180,180:30})[seconds];b.textContent=seconds+" s";remember();return;}
    if(id==="presets"){
      root.insertAdjacentHTML("beforeend",'<div class="labModal"><div><h3>'+tr("替换双方阵容","Replace both armies")+'</h3>'+
        btn("preset-0",tr("三车遇袭","Armor duel"))+btn("preset-1",tr("掩护冲锋","Charge"))+
        btn("preset-2",tr("防空缺口","Air raid"))+btn("cancel",tr("取消","Cancel"))+'</div></div>');return;
    }
    if(id==="cancel")return b.closest(".labModal").remove();
    if(op==="preset"){preset(+arg);return edit();}
    if(id==="swap"){armies.reverse();side=1-side;return edit();}
    if(op==="tab"){tab=arg;return catalog();}
    if(op==="add"){
      const a=armies[side],last=a.at(-1);
      a.push({id:arg,count:1,x:Math.min(1200,last?last.x+100:250)});
      if(Sim.rangeCost(a).slots>Sim.MAX_ARMY){a.pop();return full();}
      selected=a.length-1;refresh(side);roster(side).scrollTop=roster(side).scrollHeight;return;
    }
    if(/^(copy|clear|team)/.test(id)){
      side=Number(id.slice(-1));selected=0;
      if(id.startsWith("copy"))armies[side]=armies[1-side].map(r=>({...r}));
      if(id.startsWith("clear"))armies[side]=[];
      return refresh(side);
    }
    const i=Number(arg),row=armies[i][j];
    focus(i,+j);
    if(op==="pick")return;
    if(op==="del")armies[i].splice(+j,1);
    if(op==="plus"){
      row.count++;
      if(Sim.rangeCost(armies[i]).slots>Sim.MAX_ARMY){row.count--;return full();}
    }
    if(op==="minus" && --row.count===0)armies[i].splice(+j,1);
    selected=Math.max(0,Math.min(selected,armies[i].length-1));
    refresh(i);
  }
  function full(){$("#labHint").textContent=tr("该方已达兵力上限","Army limit reached");}
  function start(preview=false){
    run=Sim.training(armies,seconds);seq=0;lastTick=-1;rate=1;paused=preview;
    Renderer.magnify(null);Renderer.center(Sim.WIDTH/2);
    root.className="watch";
    root.innerHTML='<div id="labField"></div><div class="labBar">'+btn("edit",tr("调整阵容","Edit"))+
      '<strong id="labTime"></strong>'+btn("look0",names()[0])+btn("center",tr("中线","Center"))+btn("look1",names()[1])+btn("pause",preview?"▶":"Ⅱ")+btn("speed","1×")+
      btn("play",tr("重新开始","Restart"))+'</div><div id="labStats"></div>';
  }
  function frame(dt,t){
    if(!run){Renderer.frame(null,0,t/1000);return;}
    if(!paused && run.winner===null)Sim.step(run,dt*rate);
    Renderer.frame({...run,spectator:true},0,run.time);
    if(lastTick===run.tick)return;
    lastTick=run.tick;
    for(const e of run.events)if(e.seq>seq){
      seq=e.seq;
      if(["hit","death","shot"].includes(e.type))Sfx.combat(e,Sim.catalog[e.id]);
    }
    $("#labTime").textContent=(paused?tr("已暂停","Paused"):tr("自动交战","Auto"))+"  "+Math.ceil(seconds-run.time)+" s";
    const totals=sides.map(i=>({alive:run.units.filter(u=>u.side===i && !u.motherUid).length,
      ...run.range.bursts[i],damageBlast:run.range.bursts[i].damage,damage:run.teams[i].stats.damage}));
    $("#labStats").innerHTML=totals.map((v,i)=>'<strong>'+names()[i]+'　'+v.alive+tr(" 存活"," alive")+'　'+v.damage+tr(" 伤害"," dmg")+'</strong>').join("");
    if(run.winner===null)return;
    const result=run.range.timeout?tr("到时未决","Time limit"):run.winner===2?tr("同时阵亡","Mutual loss"):names()[run.winner]+tr("获胜"," wins");
    const rows=[[tr("投入金币","Gold"),i=>Sim.rangeCost(armies[i]).cost],[tr("存活个体","Survivors"),i=>totals[i].alive],
      [tr("实际伤害","Damage"),i=>totals[i].damage],[tr("接触 / 被击爆","Contact / shot"),i=>totals[i].contact+" / "+totals[i].shot],
      [tr("自爆伤害 / 命中","Blast / Hits"),i=>totals[i].damageBlast+" / "+totals[i].targets]];
    if(prior)rows.push([tr("较上局伤害","Damage change"),i=>{const d=totals[i].damage-prior[i];return (d>0?"+":"")+d;}]);
    root.insertAdjacentHTML("beforeend",'<div class="labModal"><div><h3>'+result+' · '+run.time.toFixed(1)+'s</h3><div class="labSummary">'+
      [[tr("阵营","Side"),i=>names()[i]],...rows].map(([label,get])=>'<b>'+get(0)+'</b><span>'+label+'</span><b>'+get(1)+'</b>').join("")+
      '</div>'+btn("edit",tr("调整阵容","Edit armies"))+btn("play",tr("原阵再战","Rematch"),"gold")+'</div></div>');
    prior=totals.map(v=>v.damage);
  }
  return {open,back,frame,get active(){return !!root;}};
})();
