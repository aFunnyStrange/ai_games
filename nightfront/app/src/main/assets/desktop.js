// PC input is a thin command layer. Purchases and orders still go through
// the same validation and host-authoritative simulation as touch input.
(() => {
  "use strict";
  if (window.Room && !Room.desktop) return;
  const $=selector=>document.querySelector(selector);
  const all=selector=>[...document.querySelectorAll(selector)];
  const groups=["作战","镜头","生产","技能","兵种直达","键盘鼠标"];
  const actions=[
    ["attack","主力出击","KeyF"],["raid","掠袭出击","KeyK"],["retreat","全军撤退","KeyD"],["charge","自爆冲锋","KeyC"],
    ["select","选择 / 取消","KeyV"],["go","选中部队移动","KeyA"],["advance","选中部队进攻","KeyX"],
    ["delay","延后 2 秒","Comma"],["unload","下车","Period"],
    ["compareEconomy","经济对比","KeyB"],["cycleBuilding","切换重叠建筑","Tab"],["sell","拆除选中建筑","Delete"],
    ["speed","变速 / 联机音效","Equal"],["sound","音效","KeyN"],["pause","暂停 / 对战菜单","KeyP"],
    ["bindings","快捷键设置","F1"],["settings","人机设置","F2"]
  ];
  const camera=[
    ["panLeft","左移镜头","ArrowLeft"],["panRight","右移镜头","ArrowRight"],
    ["zoom","切换缩放","KeyZ"],["navigate","战区地图","KeyM"],["jump.front","交火位置","Space"],
    ["supply","定位补给","KeyS"],["track","跟随空袭","KeyJ"],["scouting","探索目标","KeyH"],
    ...all("[data-sector]").filter(b=>b.dataset.sector!=="front").map(b=>["jump."+b.dataset.sector,b.dataset.sector==="objective"?"战场目标":b.textContent,
      b.dataset.sector==="home"?"Home":b.dataset.sector==="enemy"?"End":""])
  ];
  const tabs=all("[data-tab]").map((b,i)=>["tab."+b.dataset.tab,b.textContent.trim(),"Key"+"QWETYUIOL"[i]]);
  const slots=Array.from({length:12},(_,i)=>["slot."+i,"第 "+(i+1)+" 张卡 / 技能",i<10?"Digit"+((i+1)%10):"Shift+Digit"+(i-9)]);
  const spells=[["skills","战术技能面板","KeyG"],...Object.entries(Tactics.skills).map(([id,d])=>["spell."+id,d.name,""])];
  const units=Object.values(Sim.catalog).map(d=>["buy."+d.id,d.name,""]);
  // The pointer layer replaces the two ordinary camera bindings while on.
  // Other shortcuts remain available, including direct build and skill keys.
  const pointer=[
    ["keyMouse","键盘鼠标开关","F3"],
    ["pointer.up","光标向上","ArrowUp"],["pointer.down","光标向下","ArrowDown"],
    ["pointer.left","光标向左","ArrowLeft"],["pointer.right","光标向右","ArrowRight"],
    ["pointer.primary","鼠标左键","Enter"],["pointer.secondary","鼠标右键","Backslash"],
    ["pointer.panLeft","左移镜头","BracketLeft"],["pointer.panRight","右移镜头","BracketRight"],
    ["pointer.scrollUp","向上滚动","PageUp"],["pointer.scrollDown","向下滚动","PageDown"]
  ];
  const pages=[actions,camera,[...tabs,...slots],spells,units,pointer];
  const defaults=Object.fromEntries(pages.flat().map(([id,,key])=>[id,key]));
  const names=Object.fromEntries(pages.flat().map(([id,label])=>[id,label]));
  const storage="nightfront.keys.v1";
  const keys={...defaults};
  const mouseOnly=id=>id.startsWith("pointer.");
  const normalOnly=id=>id==="panLeft" || id==="panRight";
  const conflict=(a,b)=>a!==b && !(normalOnly(a) && mouseOnly(b) || mouseOnly(a) && normalOnly(b));
  const valid=/^(Ctrl\+)?(Alt\+)?(Shift\+)?(Key[A-Z]|Digit\d|Numpad\d|F[1-9]|F1[0-2]|Arrow(Left|Right|Up|Down)|Tab|Space|Enter|Home|End|Insert|Delete|PageUp|PageDown|BracketLeft|BracketRight|Comma|Period|Equal|Minus|Slash|Semicolon|Quote|Backquote|Backslash)$/;
  try {
    const saved=JSON.parse(localStorage.getItem(storage));
    for(const id of Object.keys(keys)) {
      const value=saved?.[id];
      if(typeof value==="string" && (value==="" || valid.test(value)))keys[id]=value;
    }
    // An older profile may use the new default as a custom shortcut.
    for(const id of ["raid","settings",...pointer.map(([id])=>id),...slots.slice(8).map(([id])=>id)])if(saved && saved[id]===undefined) {
      const used=new Set(Object.keys(keys).filter(k=>conflict(k,id)).map(k=>keys[k]));
      if(used.has(keys[id])) {
        const candidates=mouseOnly(id)?["Numpad0","Period","Comma","Minus","Slash","Insert","KeyM","Shift+"+keys[id]]:[(keys[id].startsWith("Shift+")?"Ctrl+":"Shift+")+keys[id],"F4"];
        keys[id]=candidates.find(code=>!used.has(code)) || "";
      }
    }
  } catch { /* Local files may have storage disabled. */ }
  const format=k=>k.replace(/Key|Digit/g,"").replace("ArrowLeft","←").replace("ArrowRight","→")
    .replace("ArrowUp","↑").replace("ArrowDown","↓").replace("Backslash","\\").replace("BracketLeft","[").replace("BracketRight","]")
    .replace("Equal","=").replace("Minus","-").replace("Space","空格");
  const chord=e=>(e.ctrlKey?"Ctrl+":"")+(e.altKey?"Alt+":"")+(e.shiftKey?"Shift+":"")+e.code;
  let api, editing=null, group=0;
  function hint(b,id,context) {
    const key=keys[id] || keys[context] || "";
    b.dataset.hotkey=format(key);
    b.title=names[id]+(key?"  ["+format(key)+"]":"");
  }
  function hints(){
    for(const b of all('[data-action="keyMouse"]'))hint(b,"keyMouse");
    for(const b of all("#match [data-action]"))if(keys[b.dataset.action]!==undefined)hint(b,b.dataset.action);
    for(const b of all("[data-tab]"))hint(b,"tab."+b.dataset.tab);
    all("#cards .card").forEach((b,i)=>hint(b,"buy."+b.dataset.id,"slot."+i));
    all("[data-spell]").forEach((b,i)=>hint(b,"spell."+b.dataset.spell,"slot."+i));
  }
  function rows(message="点击键位后按新键，可组合 Ctrl、Alt、Shift。退格清除，Esc 取消。"){
    $("#keyHelp").textContent=message;
    $(".mouseHint").textContent=group===pages.length-1?
      "按住左右键拖动　Shift 加速　Ctrl 微调或多选　移动真实鼠标退出":
      "左键拖框选兵　Ctrl 点选增减编队　右键下令　滚轮或右键拖动平移";
    $(".keyFooter span").textContent=(format(keys.keyMouse)||"未设置")+" · 键盘鼠标";
    all("[data-keypage]").forEach((b,i)=>b.classList.toggle("active",group===i));
    $("#keyRows").innerHTML=pages[group].map(([id,name])=>
      '<button data-bind="'+id+'" class="'+(editing===id?"recording":"")+'"><span>'+name+'</span><kbd>'+
      (editing===id?"请按键":format(keys[id]) || "未设置")+'</kbd></button>').join("");
  }
  function open(modal) {
    editing=null;group=0;
    modal("bindings","快捷键",
      '<div id="keySettings"><div class="mouseHint"></div>'+
      '<nav>'+groups.map((name,i)=>'<button data-keypage="'+i+'">'+name+'</button>').join("")+
      '</nav><div id="keyRows"></div><div id="keyHelp"></div>'+
      '<div class="keyFooter"><button data-resetkeys="1">恢复默认</button><span></span>'+
      '<button class="gold" data-action="back">完成</button></div></div>');
    rows();
  }
  function save(message) {
    try {localStorage.setItem(storage,JSON.stringify(keys));}
    catch {message="当前浏览器禁止保存，仅在本次运行有效。";}
    editing=null;rows(message);hints();
  }
  function button(b) {
    if (b.dataset.keypage!==undefined) {
      group=Number(b.dataset.keypage);editing=null;rows();$("#keyRows").scrollTop=0;
    } else if (b.dataset.bind) {
      editing=b.dataset.bind;
      rows("正在设置「"+names[editing]+"」，按新键绑定，退格清除，Esc 取消。");
    } else if (b.dataset.resetkeys) {
      Object.assign(keys,defaults);save("已恢复默认快捷键");
    }
  }
  // The browser cannot capture a synthetic pointer. Keep the original target
  // for moves and release, like native capture, and let the game's normal
  // pointer handlers perform all hit testing, ordering and cancellation.
  let cursor,point,virtual=false,down=null,frame=null,lastFrame=0;
  const held=new Map();
  const modifiers={ctrlKey:false,altKey:false,shiftKey:false};
  function updateModifiers(e) {
    for(const key of Object.keys(modifiers))modifiers[key]=!!e[key];
  }
  function paintCursor() {
    point.x=Math.max(0,Math.min(innerWidth-1,point.x));
    point.y=Math.max(0,Math.min(innerHeight-1,point.y));
    cursor.style.transform="translate3d("+point.x+"px,"+point.y+"px,0)";
  }
  function atPoint(){
    const hit=document.elementFromPoint(point.x,point.y);
    return hit?.closest("button") || hit || document.body;
  }
  function send(type,press=down) {
    const target=press?.target || atPoint();
    if(target.isConnected===false)type="pointercancel";
    const button=press?.button ?? -1;
    (target.isConnected===false?document.body:target).dispatchEvent(new PointerEvent(type,{
      view:window,bubbles:true,cancelable:true,pointerId:0x7ffffffe,pointerType:"mouse",isPrimary:true,
      clientX:point.x,clientY:point.y,button:type==="pointermove"?-1:button,
      buttons:down?(button===0?1:2):0,...modifiers
    }));
  }
  function release(type) {
    if(!down)return;
    const released=down;
    down=null;
    delete cursor.dataset.button;
    send(type,released);
  }
  function stopMotion(){
    held.clear();
    if(frame!=null)cancelAnimationFrame(frame);
    frame=null;
  }
  function cancelInput(){
    stopMotion();
    release("pointercancel");
  }
  function toggleMouse() {
    cancelInput();
    virtual=!virtual;
    cursor.hidden=!virtual;
    document.body.classList.toggle("keyMouse",virtual);
    for(const b of all('[data-action="keyMouse"]'))b.setAttribute("aria-pressed",String(virtual));
    if(virtual){
      point??={x:innerWidth/2,y:innerHeight/2};
      paintCursor();
      send("pointermove");
    }
  }
  function move(dx,dy){
    point.x+=dx;
    point.y+=dy;
    paintCursor();
    send("pointermove");
  }
  function scroll(dy) {
    for(let node=atPoint();node && node!==document.body;node=node.parentElement){
      if(node.scrollHeight>node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)){
        node.scrollTop+=dy*node.clientHeight*.7;
        return;
      }
    }
  }
  // Animate continuous navigation independently of the OS repeat setting.
  // A tap still moves a few pixels, even between two animation frames.
  const directions={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};
  function animate(now){
    frame=null;
    if(!held.size)return;
    const dt=Math.max(0,Math.min(.05,(now-lastFrame)/1000));
    lastFrame=now;
    let x=0,y=0,pan=0;
    for(const {id,start} of held.values()) {
      if(now<start)continue;
      if(id==="panLeft" || id==="panRight")pan+=id==="panLeft"?1:-1;
      else {
        const [dx,dy]=directions[id];
        x+=dx;y+=dy;
      }
    }
    const speed=modifiers.ctrlKey ? .24 : modifiers.shiftKey ? 2 : 1;
    if(pan && api.state().inGame && !api.state().page && !down)
      api.pan(pan*innerWidth*dt*1.35*speed);
    if(x || y) {
      const distance=Math.max(320,innerHeight*1.14)*speed*dt/Math.hypot(x,y);
      move(x*distance,y*distance);
    } else if(pan && virtual && !down)send("pointermove");
    if(held.size)frame=requestAnimationFrame(animate);
  }
  function startMotion(id,e){
    if(held.has(e.code))return;
    const direction=directions[id];
    if(direction) {
      const step=modifiers.ctrlKey?1:modifiers.shiftKey?15:5;
      move(direction[0]*step,direction[1]*step);
    } else {
      const {page,inGame}=api.state();
      if(page || !inGame || down)return;
      api.run(id);
      if(virtual)send("pointermove");
    }
    const now=performance.now();
    held.set(e.code,{id,start:now+(direction?55:110)});
    if(frame==null){
      lastFrame=now;
      frame=requestAnimationFrame(animate);
    }
  }
  function pointerKey(id,e){
    if(id==="primary" || id==="secondary") {
      if(down || e.repeat)return;
      const target=atPoint();
      if(target.disabled)return;
      if(target.tagName==="TEXTAREA" && id==="primary") {
        target.focus();
        target.select();
        return;
      }
      down={code:e.code,target,button:id==="primary"?0:2};
      cursor.dataset.button=down.button===0?"left":"right";
      send("pointerdown");
    } else if(id==="scrollUp" || id==="scrollDown") {
      if(!down)scroll(id==="scrollUp"?-1:1);
    } else if(!e.repeat)startMotion(id,e);
  }
  function lift(e){
    updateModifiers(e);
    // Release by physical key so Ctrl/Shift can change during a drag.
    if(held.delete(e.code) && !held.size)stopMotion();
    if(down?.code===e.code){
      e.preventDefault();
      release("pointerup");
    }
  }
  function press(e) {
    if(["SELECT","INPUT"].includes(e.target?.tagName))return;
    if(e.isComposing || e.metaKey)return;
    updateModifiers(e);
    const {page,inGame}=api.state();
    const key=chord(e);
    if(page==="bindings" && editing) {
      e.preventDefault();
      if(e.repeat)return;
      if(e.code==="Escape"){editing=null;return rows();}
      if(e.code==="Backspace"){keys[editing]="";return save("已清除该键位");}
      if(/^(Control|Shift|Alt)/.test(e.code))return;
      if(!valid.test(key))return rows("请使用字母、数字、方向键或常用功能键");
      const used=Object.keys(keys).find(id=>keys[id]===key && conflict(editing,id));
      if(used)return rows("此键已用于「"+names[used]+"」，请先清除旧键位或换一个键。");
      keys[editing]=key;return save("已保存「"+names[editing]+"」的快捷键");
    }
    if(e.code==="Escape" && (inGame || page || down)) {
      e.preventDefault();
      if(!e.repeat) {
        const dragging=!!down;
        cancelInput();
        if(!dragging)api.back();
      }
      return;
    }
    // Keep the native clipboard, navigation and editing keys in room codes.
    if(e.target?.tagName==="TEXTAREA" && !virtual)return;
    if(e.target?.tagName==="TEXTAREA" && (e.ctrlKey || e.altKey))return;
    const ids=Object.keys(keys);
    let id=ids.find(k=>keys[k]===key && !(virtual?normalOnly(k):mouseOnly(k)));
    // Explicit chords win. Otherwise keep moving and clicking when the
    // user holds Ctrl to multi-select or Shift to accelerate.
    if(virtual && !id && !e.altKey)id=ids.find(k=>mouseOnly(k) && keys[k]===e.code);
    if(id==="keyMouse" || id && mouseOnly(id)){
      e.preventDefault();
      e.stopPropagation?.();
      Sfx.unlock();
      if(id==="keyMouse"){
        if(!e.repeat)toggleMouse();
      } else pointerKey(id.slice(8),e);
      return;
    }
    if(down)return;
    if(page==="tutorial" && !virtual && ["ArrowLeft","ArrowRight"].includes(key)) {
      e.preventDefault();
      if(!e.repeat)api.run(key==="ArrowLeft"?"lessonPrev":"lessonNext");
      return;
    }
    if(page==="join" && !e.ctrlKey && !e.altKey) {
      if(e.key==="Enter")api.run("connect");
      else if(/^[0-9.]$/.test(e.key) || e.key==="Backspace")api.ip(e.key==="Backspace"?"⌫":e.key);
      else return;
      e.preventDefault();return;
    }
    if(!id || page && !(page==="pause" && ["pause","bindings","settings"].includes(id)) ||
       !inGame && !["bindings","settings"].includes(id) || id==="settings" && inGame && !api.state().solo)return;
    e.preventDefault();
    if(normalOnly(id))return startMotion(id,e);
    if(e.repeat)return;
    Sfx.unlock();
    if(["pause","settings","bindings"].includes(id))stopMotion();
    if(page==="pause" && id==="pause")api.back();
    else {
      api.run(id);
      if(virtual && !api.state().page)send("pointermove");
    }
  }
  function install(controls) {
    api=controls;
    document.body.classList.add("desktop");
    cursor=$("#keyCursor");
    cursor.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1 20 14l-8 .8 4.2 7-4 1.6-4-7.3L2 22Z" fill="currentColor" stroke="#031025" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    for(const b of all('[data-action="keyMouse"]')){
      b.hidden=false;b.setAttribute("aria-pressed","false");
    }
    hints();
    addEventListener("keydown",press,true);
    addEventListener("keyup",lift,true);
    addEventListener("blur",cancelInput);
    addEventListener("resize",()=>{
      cancelInput();
      if(virtual)paintCursor();
    });
    const realPointer=e=>{
      if(virtual && e.isTrusted && (e.type!=="pointermove" || e.movementX || e.movementY))toggleMouse();
    };
    addEventListener("pointerdown",realPointer,true);
    addEventListener("pointermove",realPointer,true);
    addEventListener("wheel",realPointer,{capture:true,passive:true});
    $("#field").addEventListener("wheel",e=>{
      if(!api.state().inGame || api.state().page || e.ctrlKey)return;
      e.preventDefault();
      const dx=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
      api.pan(-Math.sign(dx)*Math.min(innerWidth*.28,Math.abs(dx)*(e.deltaMode===1?36:1.4)));
    },{passive:false});
    $("#match").addEventListener("contextmenu",e=>e.preventDefault());
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)cancelInput();
      if(document.hidden && api.state().solo && !api.state().page)api.run("pause");
    });
  }
  window.Desktop={install,open,button,hints,toggleMouse};
})();
