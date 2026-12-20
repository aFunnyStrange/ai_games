(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const icons = {
    select:'<path d="M2 2h7v2H4v5H2zm20 0v7h-2V4h-5V2zM2 22v-7h2v5h5v2zm8-12 12 5-5 2-2 5z"/><circle cx="8" cy="8" r="2"/>',
    bolt:'<path d="M13 1 3 14h8l-1 9 11-14h-8l2-8Z"/>',
    crate:'<path d="M2 8 12 2l10 6v11l-10 4-10-4zm2 2v8l7 2v-8zm16 0-7 2v8l7-2zM6 8l6 2 6-2-6-3z" fill-rule="evenodd"/>',
    strike:'<path d="M12 2 24 16 15 12 13 20H11L9 12 0 16Z M1 18H8L9 21H1ZM15 21 16 18H23V21Z"/>',
    drop:'<path d="M1 11a11 10 0 0 1 22 0l-5-1-6 2-6-2zm2 1 3 1 4 4h1v-4h2v4h1l4-4 3-1-5 6v5H8v-5z"/>',
    repair:'<path d="M8 2h8v6h6v8h-6v6H8v-6H2V8h6z"/>',
    haste:'<path d="M1 4h5l6 8-6 8H1l6-8zm10 0h5l6 8-6 8h-5l6-8z"/>',
    battle: '<path d="M3 2l4 1 12 13-3 3L3 6zm18 0-4 1-5 5 3 3 6-5zM3 20l5-6 2 2-5 6zm11-1 5-5 1.8 1.8-5 5zm-11-4 1.8-1.8 5 5L8 20zM17 19l2-2 3 3-2 2z"/>',
    wifi: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.4" d="M2 8q10-9 20 0M5 12q7-6.5 14 0M8.5 16q3.5-3.3 7 0"/><circle cx="12" cy="19.5" r="1.7"/>',
    book: '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M2 4q5-1 10 2 5-3 10-2v15q-6-1-10 2-4-3-10-2zM12 6v15M5 8l4 1M5 12l4 1m6-4 4-1m-4 5 4-1"/>',
    sound: '<path d="M2 9h4l6-5v16l-6-5H2z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M15 8q4 4 0 8m3-11q7 7 0 14"/>',
    mute: '<path d="M2 9h4l6-5v16l-6-5H2z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M15 9l6 6m0-6-6 6"/>',
    charge:'<path d="M1 3h6l8 9-8 9H1l8-9zm9 0h6l8 9-8 9h-6l8-9z"/>',
    fort:'<path d="M3 3h4v4h3V3h4v4h3V3h4v8l-2 2v6h2v2h-7v-6h-4v6H3v-2h2v-6l-2-2z"/>',
    pause:'<path d="M5 4h5v16H5zm9 0h5v16h-5z"/>',
    close:'<path fill="none" stroke="currentColor" stroke-width="2" d="M5 5l14 14M5 19 19 5"/>',
    menu:'<path d="M3 5h18v2H3zm0 6h18v2H3zm0 6h18v2H3z"/>'
  };
  const icon = id => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+icons[id]+'</svg>';
  for(const e of all("[data-icon]")) e.innerHTML=icon(e.dataset.icon);
  const updateSound = () => all(".sound").forEach(n=>n.innerHTML=icon(Sfx.enabled()?"sound":"mute"));
  updateSound();

  let s=null, side=0, mode="home", page="", started=false, paused=false, finished=false;
  let speed=1, lastSeq=0, queueKey="", ip="", toastTimer, hideZoom, selected=null;
  let plan=null,tracking=null;
  let gesture=null, lastTap=null, inspectionIds=[];
  let squad=null, supplyStart=-1, preview=null;
  const raidSeen=[-1,-1], lastImpact=[-1,-1];
  const savedLevel=localStorage.getItem("difficulty");
  let difficulty=Sim.difficulties.findIndex((_,i)=>String(i)===savedLevel);
  if(difficulty<0)difficulty=1;
  const difficultyButtons=Sim.difficulties.map(({name},i)=>{
    const button=document.createElement("button");
    button.dataset.diff=String(i);
    button.textContent=name;
    $("#difficulties").append(button);
    return button;
  });
  function showDifficulty() {
    difficultyButtons.forEach((button,i)=>{
      button.classList.toggle("active",i===difficulty);
      button.setAttribute("aria-pressed",String(i===difficulty));
    });
    $("#difficultyHint").textContent=Sim.difficulties[difficulty].hint;
  }
  function matchDifficulty() {
    return '<div class="matchDifficulty">人机难度 · '+Sim.difficulties[s.difficulty].name+'</div>';
  }
  let now=performance.now(), animation=0, lastSend=0, lastFrame=0, lastReceive=0, suspended=false;
  const showing=()=>!$("#overlay").hidden;
  const solo=()=>mode==="solo";
  const live=()=>s && !finished && !paused;
  const time = sec => [Math.floor(sec/60),Math.floor(sec%60)].map(t=>String(t).padStart(2,"0")).join(":");
  const option=(action,label,gold=false)=>'<button class="option '+(gold?"gold":"")+'" data-action="'+action+'">'+label+'</button>';
  const row=(...opts)=>'<div class="options">'+opts.join("")+'</div>';
  function modal(id,heading,body,close=true) {
    gesture=lastTap=null;
    cancelBuild();
    cancelSelection();
    clearCard();
    page=id;
    $("#overlay").hidden=false;
    $("#dialog").innerHTML=(close?'<button class="close" data-action="back" aria-label="关闭">'+icon("close")+'</button>':"")+
      "<h2>"+heading+"</h2>"+body;
    $("#info").hidden=true;
    $("#toast").hidden=true;
  }
  function dismiss() {
    page="";
    $("#overlay").hidden=true;
    $("#dialog").replaceChildren();
  }
  function toast(text,ms=1500) {
    clearTimeout(toastTimer);
    $("#zoomHint").hidden=true;
    $("#toast").textContent=text;
    $("#toast").hidden=false;
    toastTimer=setTimeout(()=>$("#toast").hidden=true,ms);
  }
  function guide() {
    modal("guide","作战手册",`<div class="guide">
      <p><b>占地</b>地面部队推进可扩大绿色建造区。撤军后保留土地，直到敌军夺回。</p>
      <p><b>经济</b>双方开局 500 金，基础收入每秒 12 金。每座矿场每秒增加 10 金，工厂增加 4 金。各档人机遵循相同规则。</p>
      <p><b>建设</b>拖建筑卡到建造区松手，数量不限。相邻建筑可部分重叠，反复点重叠处切换查看。拆除返还一半造价。矿场和工厂的收入、产速加成均可叠加。</p>
      <p><b>训练</b>点卡片生产，长按看克制。每卡独立冷却。步兵一班 3 人，独立开火。</p>
      <p><b>守备</b>新兵自动前往前线。青盾表示驻防，橙色准星表示反击。消灭目标或失去视野后回防。战斗机和轰炸机需下令出击。</p>
      <p><b>指挥</b>点「选择」，从左上向右下拖框。横滑后点地面驻守、点敌军集火或点「进攻」推进。再点「取消选择」可退出。</p>
      <p><b>技能</b>空袭、空投、抢修和速射共享 100 点能量。空袭只覆盖前线一屏。</p>
      <p><b>抢修</b>拖到前线一屏内，松手锁定小框内的己方部队和建筑，主基地除外。每秒恢复 8% 耐久，持续 5 秒。离开仍有效，后来进入的单位不受益。</p>
      <p><b>补给</b>停火后地图中央随机空投。派地面部队争夺，同一方不能连续领取。</p>
      <p><b>迷雾</b>蓝色虚线标示侦察范围。敌军开火会暴露其前方阵地 4 秒。</p>
      <p><b>战场</b>横滑移动镜头，双击缩放。先摧毁敌方基地即胜。${Sim.OVERTIME} 秒后部队加速、火力增强，基地不会自动掉血。</p></div>`+
      row(option("codex","兵种与克制",true)));
  }

  function codex(group="turret") {
    const tabs=all("[data-tab]").map(t=>'<button data-group="'+t.dataset.tab+'" class="'+
      (group===t.dataset.tab?"active":"")+'">'+t.textContent.trim()+'</button>').join("");
    modal("codex","兵种与克制",'<nav>'+tabs+'</nav><div id="entries"></div>');
    for(const d of Object.values(Sim.catalog).filter(d=>d.group===group)) {
      const card=document.createElement("div");
      card.innerHTML='<span></span><div><b>'+d.name+(d.squad?" ×3":"")+'</b>　'+d.desc+'<br><small>侦察 '+d.sight+' · 冷却 '+d.cooldown+'s · 提防 '+d.counter+'</small></div>';
      $("#entries").append(card);
      sprite(card.firstChild,d.id);
    }
  }

  function sprite(node,id,ink="#dcefff") {
    const sprite=document.createElement("canvas");
    const bounds=node.getBoundingClientRect();
    sprite.width=Math.max(1,Math.round(bounds.width*2.8));
    sprite.height=Math.max(1,Math.round(bounds.height*2.8));
    node.append(sprite);
    Renderer.icon(sprite,id,ink);
  }
  function switchTab(tab) {
    cancelBuild();
    cancelSelection();
    clearCard();
    const ids={build:"factory",turret:"cannon",special:"tesla",frontier:"prism",inf:"rifle",armor:"tank",vehicle:"volley",elite:"apocalypse",air:"fighter",fleet:"fortress"};
    for (const b of all("[data-tab]")) {
      const on=b.dataset.tab===tab;
      b.classList.toggle("active",on);
      const slot=b.querySelector("span");
      slot.replaceChildren();
      sprite(slot,ids[b.dataset.tab],on?"#52f5d0":"#9bb4cc");
    }
    const box=$("#cards");
    box.replaceChildren();
    const cards=Object.values(Sim.catalog).filter(d=>d.group===tab);
    box.style.gridTemplateColumns="repeat("+cards.length+",minmax(0,1fr))";
    for(const unit of cards){
      const item=document.createElement("button");
      item.className="card";
      item.dataset.id=unit.id;
      item.innerHTML='<span>'+unit.name+'</span><canvas></canvas><span class="price"><i class="coin"></i>'+unit.cost+'</span><b class="timer" hidden></b>';
      if(unit.squad)item.insertAdjacentHTML("beforeend",'<small class="count">×'+unit.squad+'</small>');
      box.append(item);
    }
    for(const b of all(".card")){
      const img=b.querySelector("canvas");
      img.width=Math.round(b.offsetWidth*.9*3);img.height=Math.round(innerHeight*.085*3);
      Renderer.icon(img,b.dataset.id,"#daeeff");
    }
    hud();
  }

  const spellLabels={strike:"前线一屏 · 削弱",drop:"前线增援 3 人",repair:"拖选 · 每秒 8% × 5",haste:"攻速 +35% · 8 秒"};
  for (const [id,label] of Object.entries(spellLabels)) {
    const b=document.createElement("button");
    b.dataset.spell=id;
    b.innerHTML='<span>'+icon(id)+Tactics.skills[id].name+'</span><small>'+label+'</small><b></b>';
    $("#spells").append(b);
  }
  function showSkills(open) {
    clearPreview();
    $("#shop").hidden=open;
    $("#skills").hidden=!open;
    $("#strike").setAttribute("aria-expanded",String(open));
  }
  function skillHud(me) {
    let ready=false;
    for(const b of all("[data-spell]")) {
      const id=b.dataset.spell, skill=Tactics.skills[id];
      const remaining=Math.ceil(Tactics.cooldown(s,side,id));
      const available=!Tactics.reason(s,side,id);
      ready ||= available;
      if($("#skills").hidden)continue;
      b.classList.toggle("available",available);
      const status=remaining?"冷却 "+remaining+" 秒":icon("bolt")+skill.cost+"　"+skill.cooldown+"s";
      if(b.dataset.status!==status) {
        b.dataset.status=status;
        b.querySelector("b").innerHTML=status;
      }
    }
    $("#strike").classList.toggle("charged",ready);
    $("#strike b").textContent=me.energy+"/100";
    $("#strike i").style.transform="scaleX("+me.energy/100+")";
    const buffs=[];
    if(me.hasteUntil>s.time)buffs.push("攻速 ↑ "+Math.ceil(me.hasteUntil-s.time)+"s");
    if(me.serviceUntil>s.time)buffs.push("维修物资 "+Math.ceil(me.serviceUntil-s.time)+"s");
    if(me.repair?.end>s.time)buffs.push("抢修 "+Math.ceil(me.repair.end-s.time)+"s");
    $("#buffs").hidden=!buffs.length;
    $("#buffs").textContent=buffs.join("　");
    const box=s.supply;
    $("#supply").hidden=!box;
    if(box) {
      const state=box.blockedSide===side?"已领过":box.contested?"争夺中":box.side!==null?
        (box.side===side?"我方 ":"敌方 ")+Math.floor(box.progress*100)+"%":box.landAt>s.time?"空投中":Math.ceil(box.expiresAt-s.time)+" 秒";
      $("#supply b").textContent="中路 · "+Tactics.supplies[box.kind].name+"　"+state;
      if(supplyStart!==box.start) {
        supplyStart=box.start;
        Sfx.play("supply");
      }
    }
  }
  function airborne() {
    return s.units.filter(u=>u.side===side && Sim.catalog[u.id].flyby && !u.holding);
  }
  function hud() {
    const me=s.teams[side];
    skillHud(me);
    if(squad?.ids.length) {
      squad.ids=squad.ids.filter(id=>s.units.some(u=>u.uid===id && !u.returning));
      if(!squad.ids.length)clearSquad();
      else squadHud();
    }
    const jets=airborne();
    const cam=$("#tracking");
    cam.hidden=jets.length===0 || !!plan;
    cam.classList.toggle("active",tracking!==null);
    const first=jets.find(j=>!j.returning);
    if(!cam.hidden)cam.textContent=first?(tracking===null?"跟随空袭":"停止跟随"):
      "返航 "+Math.max(1,Math.ceil(Math.min(...jets.map(j=>j.returnAt))-s.time))+" 秒";
    if(selected!==null)inspectionHud();
    $(".base.us strong").textContent=me.hp;
    $(".base.them strong").textContent=s.teams[1-side].hp;
    $(".us i").style.transform="scaleX("+me.hp/me.maxHp+")";
    $(".them i").style.transform="scaleX("+s.teams[1-side].hp/s.teams[1-side].maxHp+")";
    $("#gold").textContent=me.gold;
    $("#wallet").classList.toggle("compact",me.gold>=10000 || me.income>=100);
    $("#income").textContent="+"+me.income+"/秒";
    const rate=Sim.productionRate(s,side);
    $("#productionRate").textContent=rate>1?"×"+rate.toFixed(2):"";
    if(plan && plan.position!==null){
      const next=Sim.reason(s,side,plan.id,plan.position);
      if(plan.error!==next){plan.error=next;placementHint();}
    }
    $("#clock").textContent=time(s.time);
    $("#clock").style.color=s.time>=Sim.OVERTIME?"#ff7867":"";
    const reserve=new Set(s.units.filter(u=>u.side===side && (u.holding || u.guard)).map(Sim.unitKey)).size;
    $("#reserve b").textContent=reserve;
    $("#attack").classList.toggle("idle",!reserve && !s.units.some(u=>u.side===side && (u.destination!==undefined || u.focusUid || u.counterUid)));
    for(const card of all(".card")) {
      const id=card.dataset.id, cd=Sim.buyCooldown(s,side,id);
      card.classList.toggle("dim",!!Sim.reason(s,side,id));
      card.classList.toggle("cooling",cd>0);
      const timer=card.querySelector(".timer");
      timer.hidden=!cd;
      if(cd) {
        timer.textContent=Math.ceil(cd)+"s";
        timer.style.setProperty("--remaining",cd/Sim.catalog[id].cooldown);
      }
    }
    const q=me.queue;
    const key=":"+q.map(p=>p.id).join();
    if(key!==queueKey) {
      $("#queue").replaceChildren();
      for(let i=0;i<Sim.MAX_QUEUE;i++){
        const cell=document.createElement("div");
        $("#queue").append(cell);
        if (q[i]) {
          sprite(cell,q[i].id);
          if(!i) cell.append(document.createElement("i"));
        }
      }
      queueKey=key;
    }
    if(q.length) $("#queue i").style.transform="scaleX("+(1-q[0].left/q[0].time)+")";
    $("#progress").textContent=q.length+"/"+Sim.MAX_QUEUE;
  }

  function start(which,state) {
    gesture=lastTap=null;
    cancelSelection();
    dismiss();
    mode=which;
    side=which==="guest"?1:0;
    s=state||Sim.create(solo()?{difficulty}:{ai:false});
    started=!solo();
    finished=false; paused=false; speed=1;
    lastSeq=0; lastSend=0; queueKey="";tracking=null;supplyStart=-1;
    raidSeen.fill(-1);lastImpact.fill(-1);
    $("#home").hidden=true;
    $("#match").hidden=false;
    $("#ready").hidden=started;
    $("#info").hidden=$("#toast").hidden=$("#zoomHint").hidden=true;
    $("#speed").innerHTML=solo()?"1×":icon(Sfx.enabled()?"sound":"mute");
    $("#pause").innerHTML=icon(solo()?"pause":"menu");
    $("#pause").ariaLabel=solo()?"暂停":"对局菜单";
    $("#speed").ariaLabel=solo()?"切换速度":"音效";
    if(solo())showDifficulty();
    switchTab("build");
    Renderer.magnify(null);
    Renderer.frame(s,side,animation);
    now=lastReceive=performance.now();
    Sfx.play("start");
    if(!solo())toast("联机成功 · 左侧为我方",2200);
  }

  function home() {
    gesture=lastTap=null;
    cancelBuild();
    clearCard();
    cancelSelection();
    window.Room?.close();
    s=null; mode="home"; paused=false; finished=false;
    $("#toast").hidden=true;
    $("#match").hidden=true;$("#home").hidden=false;
    dismiss();
  }
  function pause() {
    if(solo()) paused=true;
    modal("pause",solo()?"战斗暂停":"联机对战",
      (solo()?matchDifficulty():"<p>联机对战仍在进行，离开将断开连接。</p>")+
      row(option("home","主界面"),option("guide","手册"),option("sound",Sfx.enabled()?"音效开":"音效关"),option("back","继续战斗",true)));
  }
  function results() {
    finished=true;
    const win=s.winner===side, draw=s.winner===2;
    if(!draw)Sfx.play(win?"win":"loss");
    const title=draw?"双方基地同时被摧毁":win?"战斗胜利":"基地陷落";
    const health=(label,team)=>'<div>'+icon("fort")+label+'<strong>'+team.hp+'</strong></div>';
    const detail=(solo()?matchDifficulty():"")+
      '<div class="finalHealth">'+health("我方基地",s.teams[side])+health("敌方基地",s.teams[1-side])+'</div>'+
      "<p>作战时间　"+time(s.time)+"　　 击毁敌军　"+Number(s.teams[side].kills)+"</p>";
    modal("result",title,detail+row(option("home","返回主界面",!solo()),solo()?option("solo","再来一局",true):""),false);
    if(mode==="guest")Renderer.frame(s,side,animation);
  }
  function issue(action) {
    if(!live() || showing())return;
    if(action.ids) {
      const selected=new Set(action.ids);
      const leaders=new Map();
      for(const u of s.units)if(selected.has(u.uid))leaders.set(Sim.unitKey(u),u.uid);
      action.ids=[...leaders.values()];
    }
    let error;
    if(side) {
      if(action.type==="buy") error=Sim.reason(s,side,action.id,action.position);
      if(action.type==="skill") error=Tactics.reason(s,side,action.id,action.position);
      if(!error) Room.send(JSON.stringify(action));
    } else error=Sim.command(s,side,action);
    if(error) {cancelBuild();toast(error);Sfx.play("error");return;}
    cancelBuild();
    cancelSelection();
    started=true;
    $("#ready").hidden=true;
    if(action.type==="skill" && action.id!=="strike") {
      if(action.id==="drop")$("#toast").hidden=true;
      else toast(Tactics.skills[action.id].desc,1400);
      if(action.id==="drop") {
        tracking=null;
        const zone=Tactics.zone(s,side,action.id);
        const mid=(zone.left+zone.right)/2;
        Renderer.center(side?Sim.WIDTH-mid:mid);
      }
    }
    if(action.type!=="strike")Sfx.play(action.type);
    hud();
  }

  function lan() {
    window.Room?.close();
    mode="home";
    modal("lan","局域网对战","<p>两台手机连接同一 Wi-Fi，或一台开启热点让另一台连接。</p><p>一人创建房间，另一人输入房主显示的地址加入。</p>"+
      row(option("join","加入房间"),option("host","创建房间",true)));
  }
  function host() {
    if(!window.Room)return toast("请在安卓版中创建房间");
    mode="hosting";
    modal("hosting","等待对手","<p>请对方在「加入房间」中输入以下地址</p><div id='address'>正在创建房间…</div><p>两端保持前台，连接后自动开战</p>"+row(option("back","取消等待")));
    Room.host();
  }
  function join() {
    mode="home";
    const keys=["1","2","3","4","5","6","7","8","9",".","0","⌫"];
    const pad=keys.map(k=>'<button data-key="'+k+'">'+k+'</button>').join("");
    modal("join","加入房间",'<div id="dial"><div id="pad">'+pad+'</div><div><p>房主的局域网地址</p><div id="ip"></div>'+option("connect","连接",true)+"</div></div>");
    $("#ip").textContent=ip||"· · ·";
  }
  function connect() {
    if(!window.Room)return toast("请在安卓版中加入房间");
    if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.split(".").some(v=>Number(v)>255))return toast("请输入完整的 IPv4 地址");
    mode="joining";
    modal("joining","正在连接","<div id='address'></div>"+row(option("back","取消连接")));
    $("#address").textContent=ip;
    Room.join(ip);
    lastReceive=performance.now();
  }
  function disconnect(reason) {
    if(mode==="home" || solo() || finished)return;
    const retry=mode==="joining"?"join":"lan";
    home();
    modal("dropped","连接已中断","<p id='reason'></p>"+row(option("home","主界面"),option(retry,"重新连接",true)));
    $("#reason").textContent=reason;
  }
  function sendState() {
    Room.send(JSON.stringify({type:"state",s:Sim.playerView(s,1)}));
    lastSend=performance.now();
  }
  function validState(v) {
    const pos=u=>Number.isFinite(u.x)&&Number.isFinite(u.y)&&[0,1].includes(u.side);
    return Number.isFinite(v?.time) && Array.isArray(v.teams?.[1]?.sightBands) &&
      v.teams[1].sightBands.every(b=>Number.isFinite(b.left)&&Number.isFinite(b.right)&&b.left<=b.right&&b.left>=0&&b.right<=Sim.WIDTH) &&
      !!v.teams[1].buyReady && !!v.teams[1].skillReadyAt &&
      (!v.supply || Object.hasOwn(Tactics.supplies,v.supply.kind)) && Array.isArray(v.units) &&
      Number.isFinite(v.teams[1].buildEdge) && v.teams[1].buildEdge>=Sim.BUILD_MIN &&
      v.teams[1].buildEdge<=Sim.WIDTH-Sim.BUILD_MIN && v.units.length<=Sim.MAX_VIEW_UNITS &&
      v.units.every(u=>pos(u)&&typeof u.id==="string"&&Sim.catalog[u.id]) &&
      Array.isArray(v.teams) && v.teams.length===2 &&
      v.teams.every(b=>pos(b)&&b.id==="base"&&Number.isFinite(b.hp)&&Number.isFinite(b.gold)&&
        Array.isArray(b.queue)&&b.queue.length<=Sim.MAX_QUEUE&&b.queue.every(q=>typeof q.id==="string"&&Sim.catalog[q.id])) &&
      v.winner===Sim.baseOutcome(v.teams) &&
      Array.isArray(v.events) && v.events.length<1600 && v.events.every(pos);
  }
  window.lanEvent=(type,data)=>{
    if(mode==="home" || solo() || finished)return;
    if(type==="hosting" && page==="hosting") {
      $("#address").textContent=data?data.split(",").join("　"):"未检测到地址，请检查 Wi-Fi 或热点";
    }
    if(type==="error"||type==="closed")return disconnect(data);
    if(type==="connected" && mode==="hosting") {start("host");sendState();}
    if(type!=="message")return;
    try {
      const m=JSON.parse(data);
      if(mode==="host") {
        if(!["attack","buy","sell","strike","move","skill"].includes(m.type))return;
        const error=Sim.command(s,1,m);
        if(error)Room.send(JSON.stringify({type:"error",error}));
      } else if(mode==="guest" || mode==="joining") {
        if(m.type==="error")return toast(String(m.error).slice(0,38));
        if(m.type!=="state" || !validState(m.s))return disconnect("对方游戏版本不兼容");
        if(mode==="joining")start("guest",m.s);
        else s=m.s;
        lastReceive=performance.now();
        if(s.winner!==null){hud();results();}
      }
    }catch (err){console.error("Room data: "+err.message);disconnect("无法读取对战数据，请重新连接");}
  };
  window.goBack=()=>{
    if(plan)return cancelBuild();
    if(squad || !$("#skills").hidden)return cancelSelection();
    if(selected!==null)return cancelSelection();
    if(page==="codex")return guide();
    if(page==="guide" && s)return pause();
    if(page==="hosting" || page==="join")return lan();
    if(page==="joining"){Room.close();return join();}
    if(page==="result" || page==="dropped")return home();
    if(showing()){dismiss();paused=false;now=performance.now();return;}
    if(s)return pause();
    window.Room?.exitGame();
  };
  window.backgroundGame=()=>{
    suspended=true;
    Sfx.suspend();
    if(solo() && live())pause();
    else if(mode!=="home"&&!solo())disconnect("联机时需保持游戏在前台");
  };
  window.foregroundGame=()=>{
    suspended=false;
    now=performance.now();
  };
  const actions={
    back:goBack,solo:()=>start("solo"),guide,codex,lan,host,join,connect,pause,home,cancelBuild,
    locateSite(){
      if(!plan || plan.dragging)return;
      Renderer.center(plan.position);
      placementHint();
    },
    cycleBuilding:()=>inspectionHud(true),
    sell(){
      if(selected!==null && inspectionHud())issue({type:"sell",uid:selected});
    },
    cancel:cancelSelection,
    attack:()=>issue({type:"attack"}),
    skills(){
      const open=$("#skills").hidden;
      cancelBuild();
      cancelSelection();
      showSkills(open);
      hud();
    },
    supply(){
      if(!s.supply)return;
      tracking=null;
      Renderer.center(Sim.WIDTH/2);
      const box=s.supply;
      toast(box.blockedSide===side?"上次已领取，本箱留给对方":Tactics.supplies[box.kind].desc+" · 派地面部队争夺",2200);
    },
    select(){
      if(squad)return clearSquad();
      cancelBuild();
      cancelSelection();
      tracking=null;
      $("#toast").hidden=$("#zoomHint").hidden=true;
      squad={ids:[],box:null,move:false};
      squadHud();
    },
    go(){
      if(!squad)return;
      if(!s.units.some(u=>squad.ids.includes(u.uid) && !Sim.catalog[u.id].flyby))return toast("高速飞机只能出击");
      squad.move=!squad.move;
      squadHud();
    },
    advance(){
      if(squad?.ids.length)issue({type:"attack",ids:squad.ids});
    },
    track(){
      const jets=airborne().filter(u=>!u.returning);
      const jet=jets.find(u=>u.id==="bomber")||jets[0];
      tracking=tracking===null && jet?jet.uid:null;
      hud();
    },
    sound(){
      Sfx.toggle();
      updateSound();
      if(page==="pause")pause();
      if(s && !solo())$("#speed").innerHTML=icon(Sfx.enabled()?"sound":"mute");
    },
    speed(){
      if(!solo())return actions.sound();
      speed=speed===1?2:1;
      $("#speed").textContent=speed+"×";
    },
    zoom:()=>magnify(.5),
  };
  function magnify(fraction) {
    tracking=null;
    cancelBuild();
    cancelSelection();
    $("#toast").hidden=true;
    $("#zoomHint").hidden=!Renderer.magnify(fraction);
    clearTimeout(hideZoom);
    hideZoom=setTimeout(()=>$("#zoomHint").hidden=true,2200);
  }
  // Use pointer release for controls as well as cards. WebView can suppress the
  // synthetic click immediately after a building was dragged onto the field.
  let buttonPress;
  function clearPreview() {
    preview=null;
    $("#repairAim").hidden=true;
    $("#match").classList.remove("aiming");
  }
  function beginRepair() {
    if(!live() || showing() || $("#skills").hidden)return;
    const error=Tactics.reason(s,side,"repair");
    if(error){toast(error);Sfx.play("error");return;}
    tracking=null;
    $("#zoomHint").hidden=$("#toast").hidden=true;
    const band=Sim.strikeZone(s,side);
    const local=x=>side?Sim.WIDTH-x:x;
    const position=Tactics.repairPlan(s,side).position ?? local(Sim.front(s,side));
    // Bring the whole targeting band into view, even from a distant base.
    if(Renderer.worldAt(innerWidth)-Renderer.worldAt(0)<band.right-band.left)Renderer.magnify(null);
    Renderer.center(local((band.left+band.right)/2));
    preview={id:"repair",position};
    $("#match").classList.add("aiming");
    $("#repairAim").hidden=false;
    repairHint();
  }
  function repairHint() {
    const error=Tactics.reason(s,side,"repair",preview.position);
    preview.valid=!error;
    const area=Tactics.zone(s,side,"repair",preview.position);
    const count=s.units.filter(u=>u.side===side && Tactics.repairable(u) && u.x>=area.left && u.x<=area.right).length;
    const label=error || (preview.onField?"松手锁定 "+count+" 个目标":"拖动选区或点战场 · 锁定 "+count+" 个目标");
    const hint=$("#repairAim");
    hint.classList.toggle("blocked",!!error);
    if(hint.textContent!==label)hint.textContent=label;
  }
  function aimRepair(ev) {
    const inside=ev.clientX>=0 && ev.clientX<=innerWidth && ev.clientY>innerHeight*.11 && ev.clientY<innerHeight*.662;
    preview.inside=inside;
    if(inside) {
      preview.onField=true;
      preview.position=Renderer.worldAt(ev.clientX);
      repairHint();
    } else if(preview.onField) {
      preview.valid=false;
      $("#repairAim").textContent="松手取消";
    }
    return inside;
  }
  document.addEventListener("pointerdown",ev=>{
    Sfx.unlock();
    if(ev.isPrimary) {
      if(ev.target!==$("#field"))lastTap=null;
      buttonPress=ev.target.closest("button");
      if(buttonPress?.dataset.spell==="repair") {
        beginRepair();
        buttonPress.setPointerCapture(ev.pointerId);
      } else if(buttonPress?.dataset.spell) {
        clearPreview();
        preview=buttonPress.dataset.spell;
      }
      if(preview?.id==="repair" && (buttonPress?.dataset.spell==="repair" || ev.target===$("#field"))) {
        preview.pointer=ev.pointerId;
        if(ev.target===$("#field"))aimRepair(ev);
      }
    }
  });
  document.addEventListener("pointermove",ev=>{
    if(preview?.pointer===ev.pointerId && preview?.id==="repair")aimRepair(ev);
  });
  document.addEventListener("pointerup",ev=>{
    if(!ev.isPrimary)return;
    const b=buttonPress;
    buttonPress=null;
    if(preview?.id==="repair" && preview.pointer===ev.pointerId) {
      const placed=aimRepair(ev);
      if(!placed && !preview.onField && b?.contains(document.elementFromPoint(ev.clientX,ev.clientY))) {
        delete preview.pointer;
        delete preview.inside;
        return;
      }
      const position=preview.position;
      clearPreview();
      if(placed)issue({type:"skill",id:"repair",position});
      return;
    }
    clearPreview();
    if(b?.dataset.spell==="repair")return;
    if(b?.contains(document.elementFromPoint(ev.clientX,ev.clientY)))activate(b);
  });
  document.addEventListener("click",ev=>{
    if(!ev.detail)activate(ev.target.closest("button"));
  });
  function activate(b) {
    if(!b || b.dataset.id)return;
    const {action,tab,diff,key,group,spell}=b.dataset;
    if(action!=="attack") Sfx.play("tap");
    if(spell==="repair")return beginRepair();
    if(spell)return issue({type:"skill",id:spell});
    if(action)actions[action]();
    if(group)codex(group);
    if(tab)switchTab(tab);
    if(diff!==undefined && solo() && !started && live() && !showing()){
      if(difficultyButtons[diff]!==b || difficulty===Number(diff))return;
      difficulty=Number(diff);
      localStorage.setItem("difficulty",diff);
      s=Sim.create({difficulty});
      showDifficulty();
      hud();
    }
    if(key) {
      if(key==="⌫")ip=ip.slice(0,-1);
      else if(ip.length<15)ip+=key;
      $("#ip").textContent=ip||"· · ·";
    }
  }
  let hold=null;
  function cancelBuild() {
    plan=null;
    $("#placement").hidden=true;
    $("#match").classList.remove("building");
    $(".card.chosen")?.classList.remove("chosen");
  }
  function placementHint() {
    if(!plan)return;
    const {position,id,dragging,error}=plan;
    const offscreen=!dragging && (position<Renderer.worldAt(0) || position>Renderer.worldAt(innerWidth));
    $("#locateSite").hidden=!offscreen;
    $("#placement").classList.toggle("blocked",!!error);
    const label=offscreen?"预览在画面外":error || (dragging?
      (position===null?"拖到绿色区域":"松手建造"):"拖绿色预览或点地面建造");
    const hint=Sim.catalog[id].name+"　"+label;
    if($("#placement span").textContent!==hint)$("#placement span").textContent=hint;
  }
  function beginBuild(b,dragging) {
    const id=b.dataset.id;
    const error=Sim.reason(s,side,id);
    if(error){toast(error);Sfx.play("error");return;}
    $("#toast").hidden=true;
    tracking=null;
    $("#placement").hidden=false;
    $("#match").classList.add("building");
    b.classList.add("chosen");
    let site=dragging?null:Sim.previewSite(s,side,id);
    if(!dragging && (site<Renderer.worldAt(0) || site>Renderer.worldAt(innerWidth))){
      site=Sim.previewSite(s,side,id,Math.round(Renderer.worldAt(innerWidth/2)));
    }
    plan={id,dragging,position:site,site,error:"",offset:0,pointer:null};
    placementHint();
    Sfx.play("tap");
  }
  function aim(ev) {
    if(!plan)return;
    const validY=ev.clientY<innerHeight*.662 && ev.clientY>innerHeight*.11;
    plan.pointer=validY?{clientX:ev.clientX,clientY:ev.clientY}:null;
    const x=Math.round(Renderer.worldAt(ev.clientX)+plan.offset);
    // Snap onto a neighbour's footprint without moving a distant drop elsewhere.
    const closest=validY?Sim.previewSite(s,side,plan.id,x,true):null;
    const pos=!validY?null:closest!==null && Math.abs(x-closest)<=18?closest:x;
    if(pos===plan.position)return;
    plan.position=pos;
    plan.error=pos===null?"移入战场选址":Sim.reason(s,side,plan.id,pos);
    placementHint();
  }
  function scrollPlacement(dt) {
    // Work in real time, even before the first order or in a 2× match.
    // Only travel into a side that still has buildable ground off-screen.
    if(!plan?.dragging || !plan.pointer)return;
    const x=plan.pointer.clientX, edge=innerWidth*.095;
    const speed=Math.min(.04,dt)*innerWidth*1.48;
    let dx=0;
    if(x<edge && Renderer.worldAt(0)>0) dx=speed*(1-Math.max(0,x)/edge);
    if(x>innerWidth-edge && Renderer.worldAt(innerWidth)<s.teams[side].buildEdge+36)
      dx=-speed*(1-Math.max(0,innerWidth-x)/edge);
    if(!dx)return;
    Renderer.drag(dx);
    aim(plan.pointer);
  }
  function place(ev) {
    if(!plan)return;
    aim(ev);
    const {id,error,position}=plan;
    if(error || position===null) {
      if(error && position!==null)toast(error);
      if(plan.site===null)cancelBuild();
      else {
        Object.assign(plan,{dragging:false,position:plan.site,error:"",offset:0,pointer:null});
        placementHint();
      }
      return;
    }
    issue({type:"buy",id,position});
  }
  function clearCard() {
    if(!hold)return;
    clearTimeout(hold.timer);
    hold.b.classList.remove("pressed");
    hold=null;
    $("#info").hidden=true;
  }
  $("#cards").addEventListener("pointerdown",ev=>{
    const b=ev.target.closest("[data-id]");
    if(!b||hold||!ev.isPrimary)return;
    cancelBuild();
    cancelSelection();
    const unit=Sim.catalog[b.dataset.id];
    b.setPointerCapture(ev.pointerId);
    b.classList.add("pressed");
    hold={b,pointer:ev.pointerId,start:ev.clientY,long:false,dragging:false,timer:setTimeout(()=>{
      hold.long=true;
      const lines=[(unit.squad?"单兵耐久 ":"耐久 ")+unit.hp,"侦察 "+unit.sight,"生产 "+unit.time+"秒","冷却 "+unit.cooldown+"秒"];
      if(unit.damage)lines.push("<br>伤害 "+unit.damage,"射程 "+unit.range,"间隔 "+unit.reload+"秒");
      if(unit.blast)lines.push("爆炸半径 "+unit.splash);
      $("#info").innerHTML="<b>"+unit.name+(unit.squad?" · 三人班":"")+"</b>　"+unit.desc+"<small>"+lines.join("　")+"</small>"+
        '<div class="counter">提防　'+unit.counter+'</div>';
      $("#info").hidden=false;
    },360)};
  });
  $("#cards").addEventListener("pointermove",ev=>{
    if(hold?.pointer!==ev.pointerId || Sim.catalog[hold.b.dataset.id].speed)return;
    if(!hold.dragging && hold.start-ev.clientY>10){
      clearTimeout(hold.timer);
      $("#info").hidden=true;
      hold.dragging=true;
      beginBuild(hold.b,true);
    }
    if(hold.dragging)aim(ev);
  });
  document.addEventListener("pointerup",ev=>{
    if(hold?.pointer!==ev.pointerId)return;
    const {b,long,dragging}=hold;
    clearCard();
    if(dragging)return place(ev);
    if(!long && b.contains(document.elementFromPoint(ev.clientX,ev.clientY))){
      if(Sim.catalog[b.dataset.id].speed)issue({type:"buy",id:b.dataset.id});
      else beginBuild(b,false);
    }
  });
  document.addEventListener("pointercancel",ev=>{
    if(ev.isPrimary===false)return;
    gesture=lastTap=null;
    clearCard();cancelBuild();clearPreview();buttonPress=null;
    if(squad)squad.box=null;
  });
  function clearSquad() {
    squad=null;
    $("#squad").hidden=true;
    $("#match").classList.remove("selecting");
    $("#selectLabel").textContent="选择";
    $("#select").setAttribute("aria-pressed","false");
  }
  function squadHud() {
    $("#squad").hidden=false;
    $("#match").classList.add("selecting");
    $("#selectLabel").textContent="取消选择";
    $("#select").setAttribute("aria-pressed","true");
    const n=squad.ids.length;
    const group=s.units.filter(u=>squad.ids.includes(u.uid));
    const unit=n && group.every(u=>u.id===group[0].id) && Sim.catalog[group[0].id];
    const state=group.some(u=>u.counterUid)?"反击中":group.every(u=>u.post!==undefined)?
      (group.some(u=>u.moving)?"前往防线":"前线驻防"):"";
    const label=unit?unit.name+" ×"+n+" · "+(state?state+" · ":"")+"侦察 "+unit.sight:"已选 "+n+" · 点敌集火";
    $("#squad span").textContent=!n?"从左上向右下拖框选择部队":squad.move?"横滑看战场 · 点地面驻守":label;
    $("#go").hidden=$("#advance").hidden=!n;
    $("#go").classList.toggle("active",squad.move);
  }
  function cancelSelection() {
    clearSquad();
    showSkills(false);
    selected=null;
    inspectionIds=[];
    lastTap=null;
    $("#match").classList.remove("inspecting");
    $("#inspect").hidden=true;
  }
  // LAN snapshots replace objects. Recheck the exact UID before a sale and
  // never transfer a destroyed building's selection to its neighbour.
  function inspectionHud(cycle=false) {
    if(selected===null)return;
    const items=s.units.filter(u=>inspectionIds.includes(u.uid) && u.side===side && u.hp>0 && !Sim.catalog[u.id].speed)
      .sort((a,b)=>side?b.x-a.x:a.x-b.x);
    let index=items.findIndex(u=>u.uid===selected);
    if(index<0)return cancelSelection();
    const count=items.length;
    if(cycle)index=(index+1)%count;
    const u=items[index], d=Sim.catalog[u.id];
    selected=u.uid;
    const label=index===0?"左侧":index===count-1?"右侧":"中间";
    $("#inspect").classList.toggle("multiple",count>1);
    $("#cycleBuilding").hidden=count<2;
    $("#cycleBuilding").textContent="切换 "+(index+1)+"/"+count;
    $("#inspect strong").textContent=d.name+(count>1?" · "+label:"");
    $("#inspect small").textContent="耐久 "+Math.ceil(u.hp)+"/"+u.maxHp+"　侦察 "+d.sight+
      (d.income?"　+"+d.income+" 金/秒":d.range?"　射程 "+d.range:"");
    $("#inspect .gold").textContent="拆除 +"+Math.floor(d.cost/2);
    return true;
  }
  function inspect(x,y) {
    if(!s || showing())return;
    const hits=Renderer.pickBuildings(s,side,x,y);
    const at=performance.now();
    const delta=lastTap?Math.hypot(lastTap.x-x,lastTap.y-y):Infinity;
    // Repeated taps on a shared footprint cycle in screen order. A fresh
    // position always starts at its closest centre, even on the guest phone.
    if(delta<14 && hits.length>1 && hits.length===inspectionIds.length &&
        hits.every(u=>inspectionIds.includes(u.uid)))return inspectionHud(true);
    if(delta<28 && at-lastTap.at<320 && hits.length<2 && inspectionIds.length<2 &&
        (hits[0]?.uid??null)===selected)return magnify(x/innerWidth);
    cancelSelection();
    lastTap={at,x,y};
    if(!hits.length)return;
    selected=hits[0].uid;
    inspectionIds=hits.map(u=>u.uid);
    $("#match").classList.add("inspecting");
    $("#inspect").hidden=false;
    $("#zoomHint").hidden=$("#toast").hidden=true;
    hud();
  }
  function releaseSquad(x,y) {
    if(squad.ids.length) {
      const enemy=!squad.move && Renderer.pickUnit(s,side,x,y,true);
      if(enemy)return issue({type:"attack",ids:squad.ids,target:enemy.uid});
      const position=Math.max(0,Math.min(Sim.WIDTH,Math.round(Renderer.worldAt(x))));
      return issue({type:"move",ids:squad.ids,position});
    }
    const unit=!squad.box && Renderer.pickUnit(s,side,x,y,false);
    const ids=squad.box?Renderer.inBox(s,side,squad.box):unit?[unit.uid]:[];
    squad.box=null;
    if(!ids.length)return toast("没有选中己方部队，请重新拖框",1050);
    squad.ids=Sim.groupIds(s,side,ids);
    squad.move=false;
    squadHud();
  }
  // Decide what a drag owns at finger-down. Crossing a card, a building or
  // the starting point cannot turn a pan back into a tap or placement.
  const field=$("#field");
  field.onpointerdown=ev=>{
    if(!ev.isPrimary || !live() || showing())return;
    field.setPointerCapture(ev.pointerId);
    if(preview?.id==="repair")return;
    if(!$("#skills").hidden)showSkills(false);
    const x=ev.clientX,y=ev.clientY;
    const ghost=plan && plan.position!==null && Renderer.hitSite(plan.id,plan.position,x,y);
    const mode=ghost?"site":squad && !squad.ids.length?"box":"pan";
    gesture={id:ev.pointerId,mode,x,y,last:x,moved:false};
    if(ghost)plan.offset=plan.position-Renderer.worldAt(x);
  };
  function moveGesture(ev) {
    const g=gesture;
    if(!g || g.id!==ev.pointerId)return;
    const x=ev.clientX,y=ev.clientY;
    if(!g.moved) {
      if(Math.hypot(x-g.x,y-g.y)<6)return;
      g.moved=true;
      lastTap=null;
      tracking=null;
      if(selected!==null)cancelSelection();
    }
    if(g.mode==="box") {
      if(squad)squad.box={x1:g.x,y1:g.y,x2:x,y2:y};
    } else if(g.mode==="site") {
      if(plan) {
        plan.dragging=true;
        aim(ev);
      }
    } else if(x!==g.last) {
      Renderer.drag(x-g.last);
      g.last=x;
      if(plan)placementHint();
    }
  }
  field.onpointermove=moveGesture;
  field.onpointerup=ev=>{
    if(!gesture || gesture.id!==ev.pointerId)return;
    moveGesture(ev);
    const {moved,mode}=gesture;
    gesture=null;
    if(moved && mode==="pan")return;
    const x=ev.clientX,y=ev.clientY;
    if(plan)return place(ev);
    if(squad)return releaseSquad(x,y);
    if(moved || mode!=="pan")return;
    inspect(x,y);
  };

  let uiTick=-1;
  function airSupport() {
    for(const team of s.teams) {
      const raid=team.strike;
      if(!raid)continue;
      const own=team.side===side;
      if(raidSeen[team.side]!==raid.start){
        raidSeen[team.side]=raid.start;
        lastImpact[team.side]=-1;
        if(own && !gesture && !plan && !squad && !preview){
          tracking=null;
          Renderer.magnify(null);
          const mid=(raid.left+raid.right)/2;
          Renderer.center(side?Sim.WIDTH-mid:mid);
        }
        Sfx.play("aircall");
        toast(own?"前线空袭 · 支援编队抵达":"敌机突袭 · 注意前线",950);
      }
      const age=s.time-raid.start;
      const n=Math.floor((age-1.4)*7.5+.0001);
      if(n>=0 && n<13 && n>lastImpact[team.side]){
        Sfx.play("strike");
        lastImpact[team.side]=n;
      }
    }
  }
  function loop(timestamp) {
    requestAnimationFrame(loop);
    if(suspended || (!gesture && !plan?.dragging && timestamp-lastFrame<15))return;
    lastFrame=timestamp;
    const dt=Math.max(0,Math.min((timestamp-now)/1000,.15));
    now=timestamp;
    if(paused || finished)return;
    animation+=dt*(s?speed:1);
    if((mode==="joining"||mode==="guest") && timestamp-lastReceive>7500)return disconnect("等待房主响应超时");
    if(s && started) {
      if(side===0)Sim.step(s,dt*speed);
      airSupport();
      if(tracking!==null) {
        const jet=s.units.find(u=>u.uid===tracking);
        if(!jet || jet.returning)tracking=null;
        else Renderer.center((side?Sim.WIDTH-jet.x:jet.x)+102);
      }
      if(mode==="host" && (timestamp-lastSend>=62 || s.winner!==null))sendState();
      const tick=Math.floor(s.time*10);
      if(tick!==uiTick){
        hud();uiTick=tick;
        if(preview?.id==="repair" && preview.inside!==false)repairHint();
      }
      for(const e of s.events){
        if(e.seq<=lastSeq)continue;
        lastSeq=e.seq;
        if(!Sim.eventVisible(s,side,e))continue;
        if(e.type==="supply") {
          toast((e.side===side?"我方":"敌方")+"夺取 · "+Tactics.supplies[e.kind].name,2000);
          Sfx.play("supply");
        }
        if(e.type==="shot" || e.type==="hit" || e.type==="death")Sfx.combat(e,Sim.catalog[e.id]);
        if(e.type==="spawn" && e.side===side)Sfx.play("spawn");
      }
      if(s.time>=Sim.OVERTIME && s.time-dt*speed<Sim.OVERTIME)toast("决战阶段 · 部队加速，火力增强",3000);
      if(s.winner!==null) {hud();results();}
    }
    scrollPlacement(dt);
    Renderer.frame(s,side,animation,selected,plan,squad,preview);
  }
  requestAnimationFrame(loop);
})();
