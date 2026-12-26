(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const icons = {
    medal:'<path d="M3 2h7l2 4 2-4h7l-5 7a8 8 0 1 1-8 0zm9 7-1.7 3.45-3.8.55 2.75 2.7-.65 3.8 3.4-1.8 3.4 1.8-.65-3.8 2.75-2.7-3.8-.55z" fill-rule="evenodd"/>',
    download:'<path d="M10 2h4v10l4-4 2 2-8 8-8-8 2-2 4 4zM3 17h3v3h12v-3h3v5H3z"/>',
    keyboard:'<path d="M2 5h20v14H2zM5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M7 15h10" stroke="currentColor" stroke-width="1.8" fill="none"/>',
    lesson:'<path d="M2 4h20v16H2zm2 2v12h16V6zm5 2 7 4-7 4z" fill-rule="evenodd"/>',
    select:'<path d="M2 2h7v2H4v5H2zm20 0v7h-2V4h-5V2zM2 22v-7h2v5h5v2zm8-12 12 5-5 2-2 5z"/><circle cx="8" cy="8" r="2"/>',
    bolt:'<path d="M13 1 3 14h8l-1 9 11-14h-8l2-8Z"/>',
    crate:'<path d="M2 8 12 2l10 6v11l-10 4-10-4zm2 2v8l7 2v-8zm16 0-7 2v8l7-2zM6 8l6 2 6-2-6-3z" fill-rule="evenodd"/>',
    cruise:'<path d="M21 3Q14 3 9 11L4 12 2 15 8 15 9 16 9 22 12 20 13 15Q21 10 21 3ZM6 17 2 22 7 19Z"/>',
    strike:'<path d="M12 2 24 16 15 12 13 20H11L9 12 0 16Z M1 18H8L9 21H1ZM15 21 16 18H23V21Z"/>',
    drop:'<path d="M1 11a11 10 0 0 1 22 0l-5-1-6 2-6-2zm2 1 3 1 4 4h1v-4h2v4h1l4-4 3-1-5 6v5H8v-5z"/>',
    repair:'<path d="M8 2h8v6h6v8h-6v6H8v-6H2V8h6z"/>',
    shield:'<path d="M12 1 3 5v6c0 5 4 9 9 12 5-3 9-7 9-12V5zm0 3v15c3-2 6-5 6-8V7z" fill-rule="evenodd"/>',
    emp:'<path d="M14 1 6 13h5l-1 10 8-13h-5z"/><path d="M6 5a9 9 0 0 0 0 14M18 5a9 9 0 0 1 0 14" fill="none" stroke="currentColor" stroke-width="2"/>',
    haste:'<path d="M1 4h5l6 8-6 8H1l6-8zm10 0h5l6 8-6 8h-5l6-8z"/>',
    battle: '<path d="M3 2l4 1 12 13-3 3L3 6zm18 0-4 1-5 5 3 3 6-5zM3 20l5-6 2 2-5 6zm11-1 5-5 1.8 1.8-5 5zm-11-4 1.8-1.8 5 5L8 20zM17 19l2-2 3 3-2 2z"/>',
    wifi: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.4" d="M2 8q10-9 20 0M5 12q7-6.5 14 0M8.5 16q3.5-3.3 7 0"/><circle cx="12" cy="19.5" r="1.7"/>',
    book: '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M2 4q5-1 10 2 5-3 10-2v15q-6-1-10 2-4-3-10-2zM12 6v15M5 8l4 1M5 12l4 1m6-4 4-1m-4 5 4-1"/>',
    compare:'<path d="M3 4h10l-2-2h3l4 4-4 4h-3l2-2H3zm18 12H11l2-2h-3l-4 4 4 4h3l-2-2h10z"/>',
    report:'<path d="M3 13h4v8H3zm7-5h4v13h-4zm7-5h4v18h-4z"/>',
    locate:'<path d="M12 1v6m0 10v6M1 12h6m10 0h6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2"/>',
    sound: '<path d="M2 9h4l6-5v16l-6-5H2z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M15 8q4 4 0 8m3-11q7 7 0 14"/>',
    mute: '<path d="M2 9h4l6-5v16l-6-5H2z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M15 9l6 6m0-6-6 6"/>',
    charge:'<path d="M1 3h6l8 9-8 9H1l8-9zm9 0h6l8 9-8 9h-6l8-9z"/>',
    retreat:'<path d="M23 3h-6l-8 9 8 9h6l-8-9zm-10 0H7l-7 9 7 9h6l-7-9z"/>',
    blast:'<path d="M11 0l3 7 7-4-3 7 6 2-6 3 3 7-8-4-3 6-2-7-8 2 5-7-5-5 8 1zM9 13l3 3 4-4-4-3z" fill-rule="evenodd"/>',
    fort:'<path d="M3 3h4v4h3V3h4v4h3V3h4v8l-2 2v6h2v2h-7v-6h-4v6H3v-2h2v-6l-2-2z"/>',
    pause:'<path d="M5 4h5v16H5zm9 0h5v16h-5z"/>',
    close:'<path fill="none" stroke="currentColor" stroke-width="2" d="M5 5l14 14M5 19 19 5"/>',
    menu:'<path d="M3 5h18v2H3zm0 6h18v2H3zm0 6h18v2H3z"/>'
  };
  const icon = id => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+icons[id]+'</svg>';
  for(const e of all("[data-icon]")) e.innerHTML=icon(e.dataset.icon);
  const updateSound = () => all(".sound").forEach(n=>n.innerHTML=icon(Sfx.enabled()?"sound":"mute"));
  updateSound();
  const desktop=window.Desktop;
  const browserRoom=!window.Room && window.WebPeer;
  if(browserRoom)window.Room=browserRoom;
  $("#exportLogs").hidden=typeof window.Room?.exportLogs!=="function";
  $("#keyboard").hidden=!desktop;

  let s=null, side=0, mode="home", page="", started=false, paused=false, finished=false;
  let lobby=null, mapChoice, compactWings=false;
  const mission=(attacker,side)=>attacker==="swap"?"攻守换边赛":attacker==="trial"?"同题挑战 01":
    attacker==="escort" || attacker==="pursuit" ? Sim.scenario(attacker).attacker===side?"断后追击":"断后护送":
    attacker==="relay"?"中继站争夺":attacker===undefined?"经典对战":attacker===side?"限时进攻":"限时防守";
  function maps(){
    const cards=[
      ["classic",undefined,"双方各守三线，发展经济，逐线突破。不限时，摧毁敌方基地获胜。"],
      ["relay","relay","步兵独占中继站 4 秒后每秒得 1 分。先得 120 分或破城。8 分钟比积分、基地耐久，平局加时 60 秒。"],
      ["assault",0,"15 分钟内破城。伤害 +15% · 收入 +25% · 产速 +20% · 冷却 −20%。"],
      ["defend",1,"从三道防线起步，抵挡有加成的进攻方，守住基地 15 分钟。"],
      ["swap","swap","五屏短图，只守末线。各攻 8 分钟，自动换边。先比破城用时，再比塔损和基地损失。"],
      ["trial","trial","单人 · 2400 金守 5 波，保住基地 3 分钟。禁空军和经济建筑，固定种子 11101。"],
      ["escort","escort","三辆撤离车分批从失守的一线出发，护送两辆回基地。车辆不可操控、抢修或加盾。"],
      ["pursuit","pursuit","截停两辆撤离车或破城。首车 28 秒出发，之后每分钟一辆，4 分钟未撤完则追击方胜。"]
    ];
    modal("maps","选择战场",'<div id="mapRules">'+cards.map(([id,value,desc])=>
      option(id,'<b>'+mission(value,0)+'</b><small>'+desc+'</small>',mapChoice===value)).join("")+'</div>');
  }
  function chooseMap(attacker){
    mapChoice=attacker;
    $("#mapChoice b").textContent=mission(attacker,0);
    $("#mapChoice").dataset.role=Sim.siegeInfo(attacker,0).role || "classic";
    dismiss();
  }
  let lesson=null;
  let speed=1, lastSeq=0, queueKey="", ip="", toastTimer, hideZoom, selected=null;
  let plan=null,tracking=null,chargePending=false,retreatPending=false,raidPending=false,routeIndex=-1;
  const fallbackName = line => s?.shortMap && line===3?"末线":line<0?"前哨":["","一线","二线","三线","基地"][line];
  let gesture=null, lastTap=null, inspectionIds=[];
  let squad=null, supplyStart=-1, preview=null;
  let balances=localStorage.getItem("compareEconomy")==="1";
  const modOptions=[
    {key:"gold",storage:"nightfront.freeGold",label:"无限金币",help:"生产和建造不扣金币"},
    {key:"cooldown",storage:"nightfront.noCooldown",label:"生产无冷却",help:"同一张生产卡可连续下单"},
    {key:"instant",storage:"nightfront.instant",label:"瞬间生产",help:"立即完成新订单和排队订单"},
    {key:"skills",storage:"nightfront.freeSkills",label:"无限技能",help:"能量无限，技能无冷却"},
    {key:"army",storage:"nightfront.unlimitedArmy",label:"无限兵力",help:"取消兵力上限。部队过多可能导致设备卡死或游戏崩溃，请量力开启。"}
  ];
  const modifiers=Object.fromEntries(modOptions.map(({key,storage})=>[key,localStorage.getItem(storage)==="1"]));
  const enabledMods=flags=>modOptions.some(({key})=>flags?.[key]);
  const settingsButton=$('#home [data-action="settings"]');
  function markSettings() {
    settingsButton.classList.toggle("activeMods",enabledMods(modifiers));
  }
  markSettings();
  const local=x=>side===1?Sim.WIDTH-x:x;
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
  let bot=null;
  const customButton=window.CustomAI && document.createElement("button");
  if(customButton){
    customButton.dataset.action="customAI";
    $("#difficulties").append(customButton);
  }
  function showDifficulty() {
    if(customButton){
      customButton.hidden=mapChoice!==undefined;
      customButton.textContent=trAssist("自定义","Custom");
      customButton.classList.toggle("active",!!bot);
      customButton.setAttribute("aria-pressed",String(!!bot));
    }
    $("#difficulties").hidden=s.variant==="trial";
    if(s.variant==="trial"){$("#difficultyHint").textContent="同题挑战 01 · 2400 · 03:00";return;}
    difficultyButtons.forEach((button,i)=>{
      button.classList.toggle("active",!bot && i===difficulty);
      button.setAttribute("aria-pressed",String(!bot && i===difficulty));
    });
    $("#difficultyHint").textContent=s.customAI || (window.NightmarePool?.available(s)
      ? trAssist("Pool-2 · 离线模型，根据侦察调整混编与集结","Pool-2 · Offline AI adapts forces to scouting")
      : Sim.difficulties[difficulty].hint);
  }
  function matchDifficulty() {
    return '<div class="matchDifficulty">'+(s.variant==="trial"?"同题挑战 01 · v1.11.0":"人机难度 · "+(s.customAI || Sim.difficulties[s.difficulty].name))+
      (s.usedModifiers?" · 畅玩 · 不保存复盘":"")+'</div>';
  }
  function resultMark(win) {
    if(usedMcp)return (solo()?matchDifficulty():"")+'<div class="honor">'+icon("shield")+"未使用修改器 · 本局已开启 MCP</div>";
    if(!solo())return "";
    if(!s.usedModifiers)return matchDifficulty()+'<div class="honor'+(win?" victory":"")+'">'+
      icon(win?"medal":"shield")+(win?"无修改通关":"未使用修改器")+'</div>';
    const labels=modOptions.filter(({key})=>s.usedModifiers[key])
      .map(({key,label})=>'<span>'+(key==="skills"?"技能无限能量、无冷却":label)+'</span>');
    return matchDifficulty()+'<div class="usedMods"><b>已使用修改器</b>'+labels.join("")+'</div>';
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
    showSectors(false);
    cancelBuild();
    cancelSelection();
    clearCard();
    page=id;
    $("#overlay").hidden=false;
    $("#dialog").innerHTML=(close?'<button class="close" data-action="back" aria-label="关闭">'+icon("close")+'</button>':"")+
      "<h2>"+heading+"</h2>"+body;
    if(canDelegate && (["lan","hosting","joining","lobby"].includes(id) || (id==="pause" && (!solo() || !started || !s.usedModifiers)))) {
      $("#dialog").insertAdjacentHTML("beforeend",mcpPanel());
      mcpHud();
    }
    $("#info").hidden=true;
    $("#toast").hidden=true;
  }
  function dismiss() {
    page="";
    lesson=null;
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
  function tutorial() {
    modal("tutorial","新手教程",
      '<div class="lessonTabs"><button data-action="lessonBasics">基础操作</button>'+
      '<button data-action="lessonAssist">自动托管</button>'+
      '<button data-action="lessonTactics">混编战术</button></div>'+
      '<div class="lesson"><canvas id="demo" width="1200" height="720" aria-label="循环操作演示"></canvas>'+
      '<div class="lessonText" aria-live="polite"><div class="lessonProgress"><strong></strong>'+
        Tutorial.steps.map(()=>'<i></i>').join("")+'</div>'+
      '<h3></h3><p></p><aside></aside></div></div>'+
      '<div class="lessonNav">'+option("back","退出教程")+option("lessonRoster","查看编组")+option("lessonPrev","上一步")+
      option("lessonNext","下一步",true)+'</div>',false);
    lesson={paint:Tutorial.create($("#demo")),chapters:[0,Tutorial.assistStart,Tutorial.tacticsStart]};
    showLesson(0);
  }
  function showLesson(index) {
    if(index<0)return;
    if(index===Tutorial.steps.length)return dismiss();
    const step=Tutorial.steps[index];
    const mixed=index>=Tutorial.tacticsStart;
    const chapter=mixed?2:index>=Tutorial.assistStart?1:0;
    lesson.chapters[chapter]=index;
    for(const [i,id] of ["lessonBasics","lessonAssist","lessonTactics"].entries()){
      const active=chapter===i;
      const tab=$('[data-action="'+id+'"]');
      tab.classList.toggle("active",active);
      tab.setAttribute("aria-pressed",String(active));
    }
    $('[data-action="lessonRoster"]').hidden=!mixed;
    $('[data-action="lessonRoster"]').textContent="查看编组";
    lesson.roster=false;
    $("#demo").setAttribute("aria-label","循环操作演示");
    lesson.index=index;
    lesson.start=performance.now();
    const bounds=[0,Tutorial.assistStart,Tutorial.tacticsStart,Tutorial.steps.length];
    const first=bounds[chapter],count=bounds[chapter+1]-first;
    $(".lessonProgress strong").textContent=String(index+1-first).padStart(2,"0")+" / "+String(count).padStart(2,"0");
    all(".lessonProgress i").forEach((el,i)=>{
      el.hidden=i>=count;
      el.classList.toggle("done",i<=index-first);
    });
    $(".lessonText h3").textContent=step.title;
    $(".lessonText p").textContent=step.action;
    $(".lessonText aside").textContent=step.tip;
    $('[data-action="lessonPrev"]').disabled=!index;
    $('[data-action="lessonNext"]').textContent=index+1===Tutorial.steps.length?"完成教程":"下一步";
    lesson.paint(index,0);
  }
  function lessonRoster() {
    const step=Tutorial.steps[lesson.index];
    if(!step.ids)return;
    if(lesson.roster)return showLesson(lesson.index);
    lesson.roster=true;
    $('[data-action="lessonRoster"]').textContent="返回演示";
    const names=step.ids.map(id=>Sim.catalog[id].name).join("、");
    $("#demo").setAttribute("aria-label","出厂顺序 · "+names);
    lesson.paint(lesson.index,0,true);
  }
  function guide() {
    guidePage("orders");
  }
  function guidePage(section,fromAssist=false) {
    const groups={orders:"指挥操作",assist:"自动托管",fronts:"攻防与补给",base:"建设与复盘",skills:"战术技能"};
    const nav=Object.entries(groups).map(([id,name])=>'<button data-manual="'+id+'" class="'+
      (id===section?"active":"")+'">'+name+'</button>').join("");
    const items={
      orders:[
        ["战术靶场","点阵容选边，点卡添加，长按卡片或阵容中的名称查看详情。滑杆调站位，加减调数量，开战后双方自动交火。"],
        ["兵种栏","左右滑动切换可见卡片，长按查看说明。建塔向上拖入战场，电脑也能滚轮翻卡。"],
        ["开战","人机对战先选难度，首次生产、建造或下令后计时。联机双方连同一 Wi-Fi 或热点，一方建房，另一方输入房主地址。"],
        ["视角","横滑移动镜头，双击空地或点时钟切换缩放。点右上「战区」跳到基地、各道防线或交火区。"],
        ...(desktop?[["电脑操作","左键框选，Ctrl 点选增减编队，右键下令或拖动平移。F3 开关键盘鼠标，方向键移动，Enter 左键、反斜杠右键。按 G 再按数字选择技能，F1 可改键。"]]:[]),
        ["延后 2 秒","框选第二梯队，点「延后 2 秒」原地等待，随后自动进攻。新指令会覆盖等待。掠袭机、神风突击机不参与。"],
        ["下车","选中运兵车，点「下车」释放两名步枪兵，需要两个空位。空车继续作战，摧毁时不会再次出兵。"],
        ["调兵","点「选择」，从左上向右下拖框或点选单个单位。选定后可横滑或跳转战区，再点地面驻守、点敌军集火或点「进攻」推进。"],
        ["驻防","常规部队自动赴前线。守军或工事遇袭，同区守军一同迎击，优先反击最近的攻击者，途中可先打拦路的敌人。青盾表示驻防，橙色准星表示反击。"],
        ["掠袭出击","主力出击会留下待命的战斗机和轰炸机。等主力快接敌时点「掠袭出击」。同批战斗机在前，轰炸机跟进。已出击的飞机照常往返。"],
        ["建议起飞","按主力与战机到达已知目标的时间差提示，尽量让飞机提前约 2 秒接敌。遇到移动目标或减速时会有偏差，实际起飞由你决定。"],
        ["全军撤退","撤到最前方仍存的己方防线，包含前哨。失守时自动改往下一线，全部失守则撤回基地。撤退不受探索减速。"],
        ["召回战机","点「全军撤退」也会召回战斗机和轰炸机。停止开火和投弹，已投航弹照常落下。掉头不重置一屏受击距离，提前返航不补血。整备中的飞机也会回基地待命，再次出击需重新下令。"],
        ["自爆冲锋","点「主力出击」让地面自爆队跟随最前方的主战、重坦、鼠式或天启，不会自动冲锋。自爆队会在坦克后方等候，看到「掩护」再点「自爆冲锋」。掩护坦克阵亡会自动换车，没有合适的坦克就原地待命。"],
        ["分批出击","待命数按编队计，每班自爆兵、每辆自爆战车、每架神风突击机各算 1 队。框选后点「进攻」可单独派出，移动到指定位置驻守后也可再次冲锋。"],
        ["神风突击机","点「自爆冲锋」起飞，主力和掠袭出击时留守。机炮可扫射空地目标，包括掠袭机。优先撞击非掠袭空军，其次俯冲攻击地面。撞击爆炸威力 100%，被击落时原地爆炸只有 50%。敌方战斗机和轰炸机不受爆炸影响。"],
        ["战场托管","点队列旁的「托管」，可分别开启下单和技能。每行最多 3 项，逐行检查阈值，跳过冷却项。每笔留 300 金。自动技能间隔 3 秒，玩家可手动干预。新局默认关闭。"],
        ["训练","点兵种卡下单，长按查参数与克制。步枪、突击每班 5 人，火箭、机枪 4 人，其余 3 人。每人独立开火，全班占 1 个名额，上限 "+Sim.MAX_ARMY+"。"],
      ],
      assist:[
        ["开启与关闭","点生产队列旁的「托管」。选「自动下单」或「自动技能」，再点右侧开关。两项独立，返回战场后生效。新局沿用配置，开关默认关闭。"],
        ["排列优先级","每页 3 行，每行最多 3 项。点「＋」或已有项目展开选择，按分类选兵种，点「−」移除。按行从左到右执行，空行跳过。"],
        ["自动下单","每 0.5 秒从首行开始。进入每行先查金币阈值，跳过冷却项。每笔留 300 金。托管兵力上限默认 110，含排队兵力。钱不够、队满或下单会超限时，本轮就停。手动下单仍可用剩余名额。"],
        ["下单示例","首行设 850 金，选天启和空中堡垒。先买天启剩 300 金。再攒到 850 金时，若天启仍冷却，就买堡垒，剩 380 金，第二行阈值 500 金则停。"],
        ["自动技能","每行首项检查能量阈值，后续项按各自消耗检查。成功后至少等 3 秒再尝试下一项，期间可以手动施放。抢修、铁幕、磁暴和巡航导弹会自动选择前线目标。"],
        ["跳过与重试","未达行阈值就停，下轮从第一个技能重试。达标后，冷却中、能量不够或没有目标的技能会跳过，继续检查后续项。"],
        ["手动指挥","托管只负责生产移动单位和施放技能。建造、调兵和出击由你控制。人机中打开面板会暂停，联机不会暂停。MCP 接管时无法开启托管。"],
      ],
      fronts:[
        ["烟幕工兵","驻守或接敌时每班每 10 秒布烟，半径 100，双方地面部队直射减伤 30%，持续 5 秒。烟幕轰炸机保护最前方友军，圈内己方地面部队和建筑减伤 30%，持续 5 秒。烟幕不叠加。"],
        ["激光拦截车",trAssist("跟在鼠式后方，保护 210 范围内的落点。每 0.3 秒拦一发抛射弹，连续 4 发后散热 3.6 秒。无主炮，不能挡平射、空袭和巡航导弹。","Keep behind armor. Blocks an arcing round within 210 every 0.3s. Vents for 3.6s after four. No main gun. Direct fire, air attacks and cruise missiles pass through.")],
        ["反炮兵侦测车","停车 3 秒后，附近抛射弹落下会标出炮位。点「炮位」查看 240 宽的区域，不会照亮迷雾。"],
        ["拦截炮塔","每 4 秒拦下落点距塔 245 以内的一发抛射弹，连续齐射可以突破拦截。"],
        ["攻守换边赛","房主先攻，各攻 8 分钟。双方各两屏，中间一屏争夺补给。攻方额外获得 600 初始金币、每秒 18 金币和 0.5 倍基础产速。击毁末线双塔后进攻基地，换边重置。"],
        ["断后护送","点比分定位可见的金色菱形撤离车。第 28、88、148 秒发车。护送两辆抵达基地，或追击并摧毁两辆。"],
        ["同题挑战 01","固定版本、种子、预算与五波敌军。禁空军和经济建筑。用战报对比基地耐久、用时和损失。"],
        ["中继站争夺","点比分定位中继站。首班进圈的步兵会驻守，再次下令可穿过。地面部队能干扰接通，自爆队和飞机不占点。"],
        ["限时攻防","主界面切换战场。进攻方从六屏空地起步，15 分钟内摧毁守方基地。守方保留三道防线，守到时间结束即胜。"],
        ["进攻加成","部队伤害 +15% · 收入 +25% · 产速 +20% · 生产和技能冷却 −20%"],
        ["装甲编队","战车分三列错位集结，各自按原速推进。快车可超越慢车，分批出击时机由你掌握。"],
        ["爆炸衰减","按距爆心从近到远结算，装甲前四辆分别承受 100%、80%、64%、50%，最多八辆。步兵单独计数，前三人不减，最多十五人。距离衰减另算。"],
        ["经典对战","从左向右进攻，逐道摧毁防线，击毁敌方基地获胜。全图 15 个战区，双方三线各有两屏，后方留给工业，前方可集中布防。"],
        ["前哨防线","空地和已攻破的固定防区都能重建前哨。仅一方有作战力量且有至少 3 座武装塔（含碉堡），才能成线。少于 3 座即失守。"],
        ["交火区","双方都有作战力量时为交火区，即使双方都有 3 座塔也不归任何一方。清场后重新判定，双方都撤空则变为无人空地。"],
        ["代价","己方前、后空地一旦建成前哨，敌军在对应路段的探索减速永久消失。两段分别计算，沦陷或拆光也不恢复。中部和占领区建塔不影响探索。"],
        ["纵深","从一线到三线，固定塔每座耐久 "+Sim.FORTS.map(f=>f.hp).join(" / ")+"，对地火力分别为普通塔的 "+Sim.FORTS.map(f=>f.ground).join(" / ")+" 倍，对空为 "+Sim.FORTS.map(f=>f.air).join(" / ")+" 倍。主基地耐久 7600。"],
        ["探索","进入敌方缓冲区即开始驻留计时，通往二线需 45 秒，三线需 30 秒。同时记录最远推进距离。驻留满时和推进到 60% 两项都完成，才永久解除该段限速。"],
        ["接力","可先让一个班守在入口，等计时完成后再派主力推进，也可以先冲到 60% 再回守入口。两项可由不同部队完成。驻留未满时，整段空地无人会重新计时。已完成的条件永久保留。"],
        ["通行","步兵、装甲和有武器的常规空军可以探索。支援兵和建筑不能占点。战斗机、轰炸机和神风突击机不受探索减速影响，也不计时。"],
        ["占地","地面部队推进可扩大建造区。撤军后保留土地，敌军反推可以收回。守住前沿才能安全扩建。"],
        ["补给","点空投提示定位，派地面部队独占 1.6 秒，空军协同可加快进度。常规箱有战备金、能量、速射、维修、强攻、防护六种，上一箱得主需让出下一只常规箱。"],
        ["破线空投","一线或二线失守时，下一片空地立即空投强攻或防护，双方都能抢。强攻使部队和防御塔增伤 "+Tactics.FIELD_BONUS+"%，防护使其减伤 "+Tactics.FIELD_BONUS+"%，持续 "+Tactics.COMBAT_SECONDS+" 秒。两者互相替换，不影响主基地与技能空袭。"],
        ["守线储备","剩余防线较少的一方在己方缓冲区夺取强攻或防护，可储备 "+Tactics.RESERVE_SECONDS+" 秒。最前方预设塔首次命中敌人时启用强攻，首次遇袭时启用防护。该线预设塔的效果提高至 "+Tactics.LINE_BONUS+"%。"],
        ["远程反击","部分预设塔有两种射程。主动射程内正常开火，更远处只反击刚开火暴露的目标。普通远程塔也能借助雷达和友军视野还击。"],
        ["迷雾","蓝色虚线标出侦察范围。己方基地持续侦察至末线。敌方基地与末线之间的地形可见，驻军仍需侦察。让侦察车或无人机在炮兵前方提供视野。敌人开火会短暂暴露位置。"],
        ["配兵","步枪班抢补给，火箭班掩护坦克并兼顾对空。光棱武器一击最多命中 5 名步兵，喷火能灼烧前方整排。机枪和范围火力压制自爆群。"],
        ["磁轨穿透","磁轨炮和坦克杀手由近到远穿透 3 格，依次造成 100%、65%、35% 伤害。主战坦克、重坦克和天启各消耗 2 格，其他地面目标消耗 1 格。两辆坦克能挡住整发。"],
        ["自爆","自爆兵和自爆战车接敌或被击毁时原地炸一次，只伤敌方地面目标，半径分别为 108 和 133。直接撞上固定塔可造成全额基础伤害，提前被击毁和波及邻塔仍按范围衰减。"],
        ["坦克掩护","主力出击后，待主战、重坦或天启向固定塔开炮再冲锋。每次开炮后 "+Sim.ESCORT.seconds+" 秒，距该坦克 "+Sim.ESCORT.radius+" 以内的冲锋队只承受固定塔 "+Math.round(Sim.ESCORT.damage*100)+"% 的基础伤害。坦克撤退、瘫痪或被毁会失去掩护。"],
        ["拦截","用光棱坦克或机枪塔拦截自爆兵，用反坦克枪兵或反坦克炮拦截自爆战车。三线固定声波塔能让冲击点周围 "+Sim.SONIC_INTERCEPT.radius+" 内缺少掩护的自爆单位停顿 "+Sim.SONIC_INTERCEPT.seconds+" 秒。"],
        ["空中堡垒","主炮轰击地面目标，防空机炮独立拦截近处的敌机。主炮装填时，机炮仍可射击。长按卡片可查两门炮各自的射程和间隔。"],
        ["无人母舰","占 3 格，10 架掠袭。每架对地投 1 弹，对空扫射 3 发，越过目标再折返，途中可被击落。幸存者返舰回满耐久，全返整备 3 秒，每损失一架加 0.7 秒，全损 10 秒。青格在舱，蓝箭头出动，金条整备。"],
        ["掠袭","战斗机和轰炸机首次交火后只飞一屏（1040）就脱离，返航整备恢复 20% 耐久。一般地面直击只造成 30% 伤害，防空车、空中拦截与防空破片造成全额伤害。"],
        ["防空","把防空车跟在坦克后面，别让轰炸机一次炸穿整列车队。建多座防空塔时试试间隔 210，能减少同一枚航弹波及的塔数。"],
        ["引导","拆固定塔时先让步兵或战车靠近塔一屏以内，引导战机命中工事。决战前若缺少地面引导，掠袭机和神风突击机对固定塔的伤害仅有 12%，有引导时为 35%。"],
        ["反自爆","机枪塔和喷火塔扫掉自爆兵，脉冲塔能让自爆战车停下。遇到神风机群可用前置双防空塔，后排则试试捕网塔减速、防空塔补射。对方换成重装时及时补反坦克火力。"],
        ["决战",time(Sim.OVERTIME)+" 起部队加速、火力增强。出击地面部队越过中线后逐渐减伤，最高 72%。16 至 18 分钟，双方预设塔的决战加成逐渐消退，保留各线原有火力。基地不会自动掉血。"],
      ],
      base:[
        ["经济","点左上「经济」切换双方库存、每秒收入、生产倍率和累计收入。累计收入不含开局金币。开关状态在本机保留。"],
        ["基地","只要基地仍有耐久，即使所有建筑都被摧毁，也能每秒获得 12 金，以 1 倍速度生产任何兵种。"],
        ["矿场","第 1～4 座矿场各加 10 金，第 5～12 座各加 6 金，此后每座再加 3 金。"],
        ["工厂","第 1～2 座各加 4 金和约 54% 基础产速，第 3～6 座各加 3 金和 26% 基础产速，此后每座加 2 金和 10% 基础产速。"],
        ["建造","点矿场或工厂会自动在后方选址，移出原卡片松手取消，长按查看本次增益。其他建筑仍可拖到绿色区域松手，或先点卡片再选址。落成后无法手动搬迁。"],
        ["合并","矿场与工厂各自同级二合一。基础为 0 级，2、4、8 座分别合为 1、2、3 级。3 级封顶，可建多座。耐久相加，已有损伤保留，收益按同类总份数递减。"],
        ["拆除","建筑可部分重叠，反复点同一位置或按「切换」逐座选择。拆除返还部分费用。初始防线的固定塔不可拆。"],
        ["复盘","保留最近五局，使用过修改器的对局不保存。点曲线对比同一时刻的数据，双指或按加减号缩放，放大后横滑时间轴。按兵种对比伤害、战损比、交换金额和恢复量，点列名排序。"],
        ["人机","各难度的造价、收入和火力相同。简单分批推进，中等会换兵回援，困难开始集火和建前哨，精英会安排重装先行和技能掩护。"],
        ["噩梦",window.NightmarePool?trAssist("经典对战由离线模型 Pool-2 指挥，侦察炮群、调整混编，重创后重新集结。其他战场保留原有战术。","Classic uses Pool-2 to counter artillery and regroup after losses. Other maps retain their tactics."):"根据实时公开经济数据、战损和侦察敌情调整行动。每次重选战术有九成概率选择当前最高分，一成选择次高分。"],
      ],
      skills:[
        ["回能","每造成 100 伤害回 1 点，每承受 200 伤害回 1 点。零散命中累计，每秒分别最多回 4 点和 2 点。护盾吸收和过量伤害不计。每秒另回 1 点，首次出击每队 +7，击毁整队或建筑 +4。"],
        ["能量","所有技能共享 100 能量，独立冷却。按住抢修、铁幕、磁暴拖到前线小框内，松手锁定。也可先点按钮，再点战场。主基地不受这三种技能影响。"],
        ["抢修","每秒恢复最大耐久的 8%，持续 5 秒。固定塔每秒最多恢复 120。移出选区仍有效，后来进入的单位不受益。"],
        ["铁幕","为选中的友军和建筑提供 8 秒护盾，每个目标抵挡最大耐久的 40%，最多 300 点。"],
        ["磁暴","锁定已发现的敌方装甲与建筑，瘫痪 4 秒。装甲停止移动和开火，建筑停火停产。"],
        ["空降","投下 2 名火箭兵、1 名步枪兵和 2 名突击兵，共占 1 个名额。开伞后 2.6 秒内会被对空火力拦截。先用磁暴压制防空，再让幸存者落地出击。"],
        ["巡航导弹",trAssist("消耗 80 能量，冷却 32 秒。拖到前线落点，1.8 秒后打击半径 100 内最近的 4 个敌方地面目标。伤害从 135 逐个递减，离中心越远越低，建筑减半。可预判走位，不伤基地和护送车。","80 energy, 32s cooldown. Aim ahead of moving troops. After 1.8s, hits up to four nearest ground targets within 100. Damage starts at 135 and falls with distance and rank. Half damage to structures. Spares HQ and convoys.")],
        ["空中支援","空袭扫过前线一屏，削弱地面目标。速射让全军攻速增加 35%，持续 8 秒。"],
      ],
    };
    const details='<div class="guide">'+items[section].map(([name,body])=>'<p><b>'+name+'</b>'+body+'</p>').join("")+'</div>';
    if(fromAssist)return modal("assistHelp","托管说明",details+row(option("back","返回设置",true)));
    modal("guide","作战手册",'<nav class="guideTabs">'+nav+'</nav>'+details+row(option("compare","兵种对比",true)));
  }
  const pair=["tank","apocalypse"];
  let picker=0, returnGuide=false;
  const weaponTarget=d=>d.blockBurst?trAssist("拦截抛射弹","Arc defense"):d.heal?(d.altitude?"己方空军":"己方步兵"):!d.damage && !d.trapPower?"—":d.airOnly?"仅对空":d.air?(window.Locale?.english?"Air & ground":"空地"):"仅对地";
  const weaponRange=d=>d.groundRange?"地 "+d.groundRange+" / 空 "+d.range:d.range||"—";
  const weaponPower=d=>{
    if(d.chargeSeconds)return d.chargeMin+"–"+d.damage;
    if(d.droneCap)return window.Locale?.english?"Ground 32 / Air 8 × 3":"地 32 / 空 8 × 3";
    const count=d.burst||d.volleyOffsets?.length||d.bombCount;
    if(count)return d.damage+" × "+count+(d.bombCount?" 枚 / 架次":" 发");
    return d.heal?"治疗 "+d.heal:d.damage||d.trapPower||"—";
  };
  const cadence=d=>{
    if(d.blockBurst)return trAssist("拦截","Intercept ")+d.reload+"s × "+d.blockBurst;
    if(d.droneCap)return window.Locale?.english?"Gun 0.1s · Refit 3–10s":"机炮 0.1 秒 · 整备 3～10 秒";
    if(d.trapPower || (d.suicide && !d.rammer))return "自爆一次";
    if(!d.reload)return "—";
    const form=d.heal?"治疗":d.bombCount?"投弹":d.burstInterval||d.automatic?"连射":"射击";
    return form+"间隔 "+(d.burstInterval||d.reload)+"秒";
  };
  function reloadInfo(d) {
    if(d.droneCap)return "载机 "+d.droneCap+" × "+d.droneHp+" 耐久 · 兵力 "+d.slots;
    if(d.blockBurst)return trAssist("散热 ","Vent ")+d.vent+"s";
    if(d.flyby)return "离场整备 "+d.turnaround+"秒";
    if(d.independentBarrels)return "每管独立装填 "+d.reload+"秒";
    if(d.burst)return "末发后装填 "+d.reload+"秒";
    if(d.volleyOffsets)return "首发起每轮 "+d.reload+"秒";
    return "";
  }
  function weaponEffect(d) {
    if(d.zeppelinBonus)return (window.Locale?.english?"vs Bomb Blimp ×":"对轰炸飞艇 ×")+d.zeppelinBonus;
    if(d.independentBarrels)return "前四发 0 / "+d.burstInterval+" / "+d.reload+" / "+(d.reload+d.burstInterval).toFixed(2)+"秒";
    if(d.chainLimit)return "连锁至多 "+d.chainLimit+" 个 · 每跳 "+Math.round(d.chainFactor*100)+"%";
    if(d.forks)return "折射 "+d.forks+" 路 + 步兵 "+d.infantryForks+" 路";
    if(d.focusLimit)return "连续锁定最高 "+(1+(d.focusLimit-1)*d.focusGain)+" 倍";
    if(d.penetration)return "穿透 "+d.penetration.length+" 格 · "+d.penetration.map(v=>Math.round(v*100)+"%").join(" / ");
    if(d.rammer)return "撞击 "+d.ramPower+" / 被击落 "+d.ramPower*d.ramShotFactor;
    if(d.suicide)return "贴塔自爆 "+d.damage+" · 坦克可掩护";
    if(d.effect==="flame")return "贯穿并灼烧";
    return "";
  }
  function splashInfo(d) {
    if(d.rammer)return "机炮对空 "+d.airSplash+" / 爆炸 "+d.ramRadius;
    const radius=d.wingRadius||d.splash||(d.airSplash?"对空 "+d.airSplash:"");
    return d.flakRadius?radius+" / 掠袭 "+d.flakRadius:radius;
  }
  function compare() {
    if(page!=="codex")returnGuide=page==="guide";
    const pairCards=pair.map(id=>Sim.catalog[id]);
    const dual=pairCards.some(d=>d.secondary);
    const choose=(d,i)=>'<button data-picker="'+i+'"><span></span><div><b>'+d.name+(d.squad?" ×"+d.squad:"")+
      '</b><small>点此更换 '+icon("compare")+'</small></div></button>';
    const stat=(label,value)=>'<div class="versusStat"><strong>'+value(pairCards[0])+'</strong><span>'+label+
      '</span><strong>'+value(pairCards[1])+'</strong></div>';
    const stats=[
      ["造价 / 生产",d=>d.cost+" 金　"+d.time+"s"],
      ["卡片冷却",d=>d.cooldown+"s"],
      ["耐久 / 移速",d=>d.hp+"　"+(d.speed||"固定")],
      ["侦察 / 射程",d=>d.sight+"　"+(d.suicide && !d.rammer?"接敌 "+d.range:weaponRange(d))],
      ["主武器目标",weaponTarget],
      ["基础威力",d=>d.income?"首座 +"+d.income+" 金/秒":weaponPower(d)],
      ["开火节奏",cadence],
      ...(pairCards.some(reloadInfo)?[["装填 / 整备",d=>reloadInfo(d)||"—"]]:[]),
      ...(pairCards.some(weaponEffect)?[["攻击效果",d=>weaponEffect(d)||"—"]]:[]),
      ["溅射半径",d=>splashInfo(d)||"—"],
      ...(pairCards.some(Sim.explosive)?[["爆炸衰减",d=>Sim.explosive(d)?"同类目标逐个递减":"—"]]:[]),
      ...(dual?[
        ["独立副炮",d=>d.secondary?weaponTarget(d.secondary)+"　射程 "+weaponRange(d.secondary):"—"],
        ["副炮火力",d=>d.secondary?d.secondary.damage+"　"+d.secondary.reload+"s / 发":"—"],
      ]:[]),
      ["提防",d=>d.counter],
    ];
    modal("compare","兵种对比",'<div class="versus'+(dual?' dualWeapons':'')+'">'+choose(pairCards[0],0)+'<span>VS</span>'+choose(pairCards[1],1)+'</div>'+
      '<div class="versusDesc">'+pairCards.map(d=>'<span>'+d.desc+'</span>').join("")+'</div>'+
      '<div class="versusStats">'+stats.map(args=>stat(...args)).join("")+'</div>'+
      '<small class="compareNote">生产与造价按整班计 · 火力按单体计算 · 连射显示单发伤害 × 每轮发数</small>');
    all(".versus button>span").forEach((node,i)=>sprite(node,pair[i],i?"#ffd076":"#52f5d0"));
  }
  function codex(group=Sim.catalog[pair[picker]].group) {
    const tabs=all("[data-tab]").map(t=>'<button data-group="'+t.dataset.tab+'" class="'+
      (group===t.dataset.tab?"active":"")+'">'+t.textContent.trim()+'</button>').join("");
    modal("codex","选择"+(picker?"右":"左")+"侧兵种",'<nav>'+tabs+'</nav><div id="entries"></div>');
    for(const d of unitsInTab(group)) {
      const card=document.createElement("button");
      card.dataset.choose=d.id;
      if(d.id===pair[picker])card.classList.add("active");
      card.innerHTML='<span></span><div><b>'+d.name+(d.squad?" ×"+d.squad:"")+'</b>　'+d.desc+'<br><small>'+d.cost+' 金 · 冷却 '+d.cooldown+'s · 提防 '+d.counter+'</small></div>';
      $("#entries").append(card);
      sprite(card.querySelector("span"),d.id);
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
  const unitTabs=()=>all("[data-tab]").map(b=>({id:b.dataset.tab,label:b.textContent.trim()}));
  const unitsInTab=tab=>Object.values(Sim.catalog).filter(d=>d.group===tab);
  function unitInfo(unit,match){
    const lines=[(unit.squad?"单兵耐久 ":"耐久 ")+unit.hp,...(unit.speed?["移速 "+unit.speed]:[]),"侦察 "+unit.sight,"生产 "+unit.time+"秒","冷却 "+(match?Sim.cooldownFor(match,side,unit.cooldown):unit.cooldown)+"秒"];
    if(unit.suicide && !unit.rammer)lines.push("<br>自爆伤害 "+unit.damage,"直接撞击固定塔可打满伤害","<br>坦克向固定塔开火后 "+Sim.ESCORT.seconds+" 秒内，距坦克 "+Sim.ESCORT.radius+" 以内冲锋可获掩护");
    else if(unit.blockBurst)lines.push("<br>"+weaponTarget(unit),"射程 "+unit.range,cadence(unit),reloadInfo(unit));
    else if(unit.damage||unit.trapPower||unit.heal) {
      lines.push("<br>"+(unit.secondary?"主炮 · ":"")+weaponTarget(unit),
        (unit.heal?"":"单发伤害 ")+weaponPower(unit),"射程 "+weaponRange(unit),cadence(unit));
      const more=[reloadInfo(unit),weaponEffect(unit)];
      if(splashInfo(unit))more.push((unit.blast?"爆炸半径 ":"溅射半径 ")+splashInfo(unit));
      if(more.some(Boolean))lines.push("<br>"+more.filter(Boolean).join("　"));
    }
    if(Sim.explosive(unit))lines.push("<br>爆炸衰减 · 同类目标逐个递减");
    const aux=unit.secondary;
    if(aux)lines.push("<br>独立副炮 · "+weaponTarget(aux),"单发伤害 "+weaponPower(aux),"射程 "+weaponRange(aux),cadence(aux));
    const desc=unit.income && match?"本次扩建"+yieldHint(unit.id)+" · 点击自动选址<br>同级二合一 · 3 级含 8 座，耐久 "+unit.hp*8+" · 满级不限座数":unit.desc;
    return "<b>"+unit.name+(unit.squad?" · "+unit.squad+" 人班":"")+"</b>　"+desc+"<small>"+lines.join("　")+"</small>"+
      '<div class="counter">提防　'+unit.counter+'</div>';
  }
  function switchTab(tab) {
    cancelBuild();
    cancelSelection();
    clearCard();
    const ids={build:"factory",turret:"cannon",special:"sam",inf:"rifle",armor:"tank",vehicle:"volley",elite:"apocalypse",air:"fighter",fleet:"fortress"};
    for (const b of all("[data-tab]")) {
      const on=b.dataset.tab===tab;
      b.classList.toggle("active",on);
      const slot=b.querySelector("span");
      slot.replaceChildren();
      sprite(slot,ids[b.dataset.tab],on?"#52f5d0":"#9bb4cc");
    }
    const box=$("#cards");
    box.replaceChildren();
    const cards=unitsInTab(tab);
    box.classList.toggle("dense",cards.length>=8);
    box.scrollLeft=0;
    box.style.gridTemplateColumns="repeat("+cards.length+","+(cards.length>5?"18.5%":"minmax(0,1fr)")+")";
    for(const unit of cards){
      const item=document.createElement("button");
      item.className="card";
      item.dataset.id=unit.id;
      item.innerHTML='<span>'+unit.name+'</span><canvas></canvas><span class="price"><i class="coin"></i>'+unit.cost+'</span><b class="timer" hidden></b>';
      if(unit.squad)item.insertAdjacentHTML("beforeend",'<small class="count">×'+unit.squad+'</small>');
      if(unit.slots)item.insertAdjacentHTML("beforeend",'<small class="count">占'+unit.slots+'</small>');
      box.append(item);
    }
    for(const b of all(".card")){
      const img=b.querySelector("canvas");
      img.width=Math.round(b.offsetWidth*.9*3);img.height=Math.round(innerHeight*.085*3);
      Renderer.icon(img,b.dataset.id,"#daeeff");
    }
    desktop?.hints();
    hud();
  }

  const spellLabels={strike:"前线削弱",drop:"增援 "+Tactics.SQUAD.length+" 人",repair:"拖选回血",shield:"拖选护盾",emp:"拖选瘫痪",haste:"攻速 +35%",cruise:"拖选落点"};
  const targeted=Tactics.targeted;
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
    const free=Sim.freeSkills(s,side);
    for(const b of all("[data-spell]")) {
      const id=b.dataset.spell, skill=Tactics.skills[id];
      const remaining=Math.ceil(Tactics.cooldown(s,side,id));
      const available=!Tactics.reason(s,side,id);
      ready ||= available;
      if($("#skills").hidden)continue;
      b.classList.toggle("available",available);
      const status=free?icon("bolt")+"∞　0s":remaining?"冷却 "+remaining+" 秒":icon("bolt")+skill.cost+"　"+Sim.cooldownFor(s,side,skill.cooldown)+"s";
      if(b.dataset.status!==status) {
        b.dataset.status=status;
        b.querySelector("b").innerHTML=status;
      }
    }
    $("#strike").classList.toggle("charged",ready);
    $("#strike b").textContent=free?"∞":me.energy+"/100";
    $("#strike i").style.transform="scaleX("+(free?1:me.energy/100)+")";
    $("#energyHelp").hidden=free;
    $("#freeSkillHelp").hidden=!free;
    const buffs=[];
    for(const id of [side,1-side]) {
      const team=s.teams[id], b=team.combatSupply;
      if(!b || b.until<=s.time)continue;
      const title=(id===side?"我方":"敌方")+(b.kind==="assault"?"增伤":"减伤");
      const line=b.line && b.line===team.line;
      const bonus=Tactics.FIELD_BONUS+"%"+(line?" · "+fallbackName(b.line)+"塔 "+Tactics.LINE_BONUS+"%":"");
      buffs.push(title+(b.standby?" · "+fallbackName(b.line)+"储备":" "+bonus)+" "+Math.ceil(b.until-s.time)+"s");
    }
    if(me.hasteUntil>s.time)buffs.push("攻速 ↑ "+Math.ceil(me.hasteUntil-s.time)+"s");
    if(me.serviceUntil>s.time)buffs.push("维修物资 "+Math.ceil(me.serviceUntil-s.time)+"s");
    if(me.repair?.end>s.time)buffs.push("抢修 "+Math.ceil(me.repair.end-s.time)+"s");
    if(me.shield?.end>s.time)buffs.push("铁幕 "+Math.ceil(me.shield.end-s.time)+"s");
    if(me.emp?.end>s.time)buffs.push("磁暴 "+Math.ceil(me.emp.end-s.time)+"s");
    $("#buffs").hidden=!buffs.length;
    $("#buffs").textContent=buffs.join("\n");
    const box=s.supply;
    $("#supply").hidden=!box;
    if(box) {
      const state=box.blockedSide===side?"已领过":box.contested?"争夺中":box.side!==null?
        (box.side===side?"我方 ":"敌方 ")+Math.floor(box.progress*100)+"%":box.landAt>s.time?"空投中":Math.ceil(box.expiresAt-s.time)+" 秒";
      const location=local(box.x);
      const sector=s.shortMap?"中央":location<Sim.WIDTH/2?"我方":location>Sim.WIDTH/2?"敌方":"中央";
      const label=box.kind==="assault"?"增伤 "+Tactics.FIELD_BONUS+"%":
        box.kind==="guard"?"减伤 "+Tactics.FIELD_BONUS+"%":Tactics.supplies[box.kind].name;
      $("#supply b").textContent=sector+" · "+label+"　"+state;
      if(supplyStart!==box.start) {
        supplyStart=box.start;
        Sfx.play("supply");
      }
    }
  }
  function airborne() {
    return s.units.filter(u=>u.side===side && Sim.catalog[u.id].flyby && !u.holding);
  }
  // Advisory only. Use public objectives and visible contacts on both host
  // and guest. Never look ahead into a fogged enemy army to time the raid.
  function raidWindow(ready,regular) {
    if(!ready.length)return false;
    let lead,rank=0;
    for(const u of regular){
      const d=Sim.catalog[u.id];
      if(u.y || !d.damage || u.guard || u.holding || u.retreating || u.destination!=null || u.hp<=0)continue;
      const priority=["apocalypse","behemoth","tank"].includes(u.id)?2:1;
      if(priority>rank || priority===rank && local(u.x)>local(lead.x)){lead=u;rank=priority;}
    }
    if(!lead)return false;
    const x=local(lead.x),d=Sim.catalog[lead.id],foe=s.teams[1-side];
    let target=foe.line<=3?Sim.WIDTH-Sim.LINES[foe.line-1]:local(foe.x);
    for(const u of s.units){
      if(u.side===side || u.y || u.hp<=0 || local(u.x)<x || local(u.x)>=target || !Sim.visible(s,side,u))continue;
      target=local(u.x);
    }
    const stop=target-(d.groundRange || d.range);
    let groundTime=Math.max(0,stop-x)/d.speed;
    for(const [i,gap] of Sim.GAPS.entries()){
      if(Sim.routeClear(s.teams[side],i))continue;
      const slow=Math.max(0,Math.min(stop,gap.right)-Math.max(x,gap.left));
      groundTime+=slow*(1/.45-1)/d.speed;
    }
    let flight=Infinity;
    const hasBomber=ready.some(u=>Sim.catalog[u.id].bombCount);
    for(const u of ready){
      if(hasBomber && !Sim.catalog[u.id].bombCount)continue;
      const jet=Sim.catalog[u.id];
      flight=Math.min(flight,Math.max(0,target-local(u.x)-(hasBomber?0:jet.range))/jet.speed);
    }
    const leadTime=groundTime-flight;
    return leadTime>=0 && leadTime<=3;
  }
  function economyHud() {
    $("#compareEconomy").setAttribute("aria-pressed",String(balances));
    $("#balances").hidden=!balances;
    $("#match").classList.toggle("balances",balances);
    if(!balances)return;
    const pair=Sim.economySnapshot(s);
    for(const [prefix,team] of [["own",pair[side]],["foe",pair[1-side]]]) {
      $("#"+prefix+"Gold").textContent=prefix==="own" && Sim.freeGold(s,side)?"∞":Math.floor(team.gold);
      $("#"+prefix+"Income").textContent="+"+team.income;
      $("#"+prefix+"Rate").textContent="×"+Number(team.rate).toFixed(2);
      $("#"+prefix+"Earned").textContent=Math.floor(team.earned);
    }
  }
  function showSectors(open) {
    $("#sectors").hidden=!open;
    if(open)sectorHud();
    $("#navigate").setAttribute("aria-expanded",String(open));
    $("#match").classList.toggle("navigating",open);
  }
  const sectorButtons=all("[data-sector]").filter(b=>!["front","objective","echo"].includes(b.dataset.sector));
  function sectorHud(){
    if(!s || $("#sectors").hidden)return;
    $("#sectors").classList.toggle("short",!!s.shortMap);
    sectorButtons.forEach((b,i)=>{
      const status=Sim.sectorStatus(s,side,i), {kind,owner,line}=status;
      const offset=Sim.mapStart(s,side)/Sim.SCREEN;
      b.hidden=i<offset || i>=Sim.mapEnd(s,side)/Sim.SCREEN;
      const label=s.relay && i===7?"中继站":kind==="entry"?"增援区":kind==="base"?"基地":kind==="fixed"?fallbackName(line):
        kind==="outpost"?"前哨":kind==="contested"?"交火区":kind==="occupied"?"驻军":"空地";
      const flag=owner===null?kind:owner===side?"us":"them";
      const name=(owner===null?"":flag==="us"?"我方":"敌方")+label;
      if(b.dataset.name===name && b.dataset.index===String(i+1-offset).padStart(2,"0"))return;
      b.dataset.name=name;b.dataset.control=flag;
      b.dataset.index=String(i+1-offset).padStart(2,"0");
      b.textContent=name;
    });
  }
  function jump(sector) {
    if(!live() || showing())return;
    showSectors(false);
    if(selected!==null)cancelSelection();
    tracking=null;
    $("#zoomHint").hidden=$("#toast").hidden=true;
    const front=local(Sim.front(s,side));
    let x;
    if(sector==="home")x=0;
    else if(sector==="enemy")x=Sim.WIDTH;
    else if(sector==="middle")x=Sim.WIDTH/2;
    else if(sector==="echo")x=local(s.teams[side].echo?.x??Sim.front(s,side));
    else if(sector==="objective"){
      const truck=s.units.find(u=>u.convoy && Sim.visible(s,side,u));
      x=truck?local(truck.x):s.variant==="trial"?650:s.variant?front:Sim.WIDTH/2;
    }
    else if(sector.startsWith("gap"))x=(Number(sector.slice(3))+.5)*Sim.SCREEN;
    else if(sector==="front") {
      // Choose the foremost visible firefight. Hidden desktop-host events
      // must not reveal the enemy's position through the camera.
      for(const e of s.events) {
        if(e.type!=="shot" || !Sim.eventVisible(s,side,e))continue;
        const at=local((e.x+e.tx)/2);
        if(Number.isFinite(at) && (x===undefined || Math.abs(at-front)<Math.abs(x-front)))x=at;
      }
      if(x===undefined) {
        for(let i=1;i<Sim.SECTORS-1;i++){
          if(Sim.sectorStatus(s,side,i).kind!=="contested")continue;
          const at=(i+.5)*Sim.SCREEN;
          if(x===undefined || Math.abs(at-front)<Math.abs(x-front))x=at;
        }
      }
      x??=front+160;
    } else {
      const center=Sim.LINES[Math.abs(Number(sector))-1];
      x=Number(sector)<0?Sim.WIDTH-center:center;
    }
    Renderer.center(x);
    if(plan)placementHint();
  }
  function routeHud(me) {
    const i=Sim.GAPS.findIndex((gap,n)=>s.teams[1-side].line>n+1 && !Sim.routeClear(me,n));
    if(routeIndex>=0 && Sim.routeClear(me,routeIndex))
      toast("前往敌方"+fallbackName(routeIndex+2)+"的路线已探明",2100);
    routeIndex=i;
    $("#scouting").hidden=i<0;
    if(i<0)return;
    const gap=Sim.GAPS[i], ticks=me.scouting[i], reach=me.scoutReach[i];
    const seconds=Math.ceil((gap.ticks-ticks)*gap.seconds/gap.ticks);
    $("#scouting b").textContent="敌"+fallbackName(i+2);
    const depth=$("#routeDepth"), stay=$("#routeStay");
    depth.textContent=reach>=gap.required?"推进 "+gap.required+"% ✓":"推进 "+reach+"% / "+gap.required+"%";
    stay.textContent=seconds?"驻留还需 "+seconds+" 秒":"驻留 "+gap.seconds+" 秒 ✓";
    depth.style.setProperty("--part",reach/gap.required);
    stay.style.setProperty("--part",ticks/gap.ticks);
    depth.classList.toggle("met",reach>=gap.required);
    stay.classList.toggle("met",!seconds);
  }
  function objectiveText(){
    if(s.variant==="trial")return "挑战 01 · "+s.wave+"/5";
    if(Sim.convoyMode(s))return "撤离 "+s.rescued+"/2 · 截停 "+s.lost+"/2";
    if(s.variant==="swap"){
      const score=a=>a.breach?time(a.seconds):(a.lines?'基地':'炮塔')+' '+Math.floor(100*(a.lines?a.base:a.damage))+"%";
      return s.second?score(s.first)+" / "+score(s.second):(s.first?"2/2":"1/2")+" · "+mission(s.attacker,side);
    }
    return "";
  }
  let swapSeen=false;
  function hud() {
    const me=s.teams[side];
    assistBadge();
    skillHud(me);
    sectorHud();
    routeHud(me);
    economyHud();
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
    if(!cam.hidden)cam.textContent=first?(tracking!==null?"停止跟随":first.retreating?"跟随返航":"跟随空袭"):
      "返航 "+Math.max(1,Math.ceil(jets.reduce((at,j)=>Math.min(at,j.returnAt),Infinity)-s.time))+" 秒";
    if(selected!==null)inspectionHud();
    $(".base.us b").textContent=s.attacker===side?"我方进攻":s.attacker===undefined?"我方基地":"我方防守";
    $(".base.them b").textContent=s.attacker===1-side?"敌方进攻":s.attacker===undefined?"敌方基地":"敌方防守";
    $(".base.us strong").textContent=s.attacker===side?"⚔ +15%":me.hp;
    $(".base.them strong").textContent=s.attacker===1-side?"⚔ +15%":s.teams[1-side].hp;
    $(".us i").style.transform="scaleX("+me.hp/me.maxHp+")";
    $(".them i").style.transform="scaleX("+s.teams[1-side].hp/s.teams[1-side].maxHp+")";
    $("#gold").textContent=Sim.freeGold(s,side)?"∞":me.gold;
    $("#modBadge").hidden=!agent && (!solo() || !enabledMods(s.modifiers));
    $("#modBadge").textContent=agent?"MCP 观战":"畅玩";
    $("#wallet").classList.toggle("compact",me.gold>=10000 || me.income>=100);
    $("#wallet").classList.toggle("large",me.gold>=100000);
    $("#income").textContent="+"+me.income+"/秒";
    const rate=Sim.productionRate(s,side);
    $("#productionRate").textContent=solo() && s.modifiers?.instant?"即时":rate>1?"×"+rate.toFixed(2):"";
    if(plan && plan.position!==null){
      const next=Sim.reason(s,side,plan.id,plan.position);
      if(plan.error!==next){plan.error=next;placementHint();}
    }
    if(s.attacker!==undefined){
      const selector=s.attacker===side?".us i":".them i";
      $(selector).style.transform="scaleX("+Math.max(0,1-s.time/Sim.duration(s))+")";
    }
    if(s.first && !swapSeen){
      swapSeen=true;
      cancelSelection();cancelBuild();tracking=null;queueKey="";
      Renderer.center(Sim.defensePoint(s.teams[side]),s,side);
      toast("攻守换边 · "+mission(s.attacker,side),3000);
    }
    const station=$("#relayScore");
    $("#echo").hidden=!(me.echo?.until>s.time);
    station.hidden=!s.relay && !s.variant;
    if(s.variant)station.textContent=objectiveText();
    if(s.relay){
      const r=Sim.relayInfo(s.relay,s.time,side);
      const status=r.contested?"争夺中":!r.owner?"中继站":r.progress<4?"接通 "+Math.floor(r.progress)+"/4":r.owner==="you"?"我方得分":"敌方得分";
      station.innerHTML='<b>'+r.score[0]+'</b><span>'+(r.sudden?"加时 · ":"")+status+'</span><b>'+r.score[1]+'</b>';
    }
    $("#clock").textContent=time(s.relay?Sim.relayInfo(s.relay,s.time).remaining:s.attacker===undefined?s.time:Math.max(0,Math.ceil(Sim.duration(s)-s.time)));
    $("#clock").style.color=s.time>=Sim.OVERTIME?"#ff7867":"";
    const regular=s.units.filter(u=>!u.convoy && u.side===side && Sim.catalog[u.id].speed && !Sim.catalog[u.id].suicide && !Sim.catalog[u.id].flyby && !u.returning);
    const readyJets=Sim.raidReady(s,side);
    const waiting=readyJets.length?0:s.units.filter(u=>u.side===side && u.raidWait).length;
    const cue=raidWindow(readyJets,regular);
    $("#raid").disabled=!readyJets.length || raidPending || s.winner!==null;
    $("#raid").classList.toggle("timed",cue);
    $("#raidState").textContent=cue?"建议起飞":waiting?"等待护航":!readyJets.length && jets.length?"出动":"待命";
    $("#raidCount").textContent=readyJets.length || waiting || jets.length;
    const reserve=new Set(regular.filter(u=>u.holding || u.guard).map(Sim.unitKey)).size;
    $("#reserve b").textContent=reserve;
    $("#armyCount").textContent=Sim.armyCount(s,side)+"/"+(Sim.unlimitedArmy(s,side)?"∞":Sim.MAX_ARMY);
    const {count,following,canJoin}=Sim.chargeStatus(s,side);
    $("#attack").classList.toggle("idle",!reserve && !canJoin && !regular.some(u=>u.destination!==undefined || u.focusUid || u.counterUid));
    $("#chargeState").textContent=following ? (following===count?"跟随":"跟随 "+following+"/") : "待命";
    $("#chargeCount").textContent=count;
    $("#charge").disabled=!count || chargePending || s.winner!==null;
    const troops=s.units.filter(u=>!u.convoy && u.side===side && u.hp>0 && Sim.catalog[u.id].speed);
    const line=Sim.activeLine(me);
    const withdrawing=troops.some(u=>u.retreating) && troops.every(u=>!u.retreating || u.retreatLine===line);
    $("#retreatLine").textContent=(withdrawing?"撤向":"回到")+(line===4 && side===s.attacker?"集结点":fallbackName(line));
    const newDrop=me.drop?.units.at(-1)?.squadId;
    $("#retreat").disabled=retreatPending || s.winner!==null ||
      (!(newDrop>(me.retreatDropId??-1)) && !troops.some(u=>u.retreatLine!==line || u.counterUid));
    for(const card of all(".card")) {
      const id=card.dataset.id, cd=Sim.buyCooldown(s,side,id);
      card.classList.toggle("dim",!!Sim.reason(s,side,id));
      card.classList.toggle("cooling",cd>0);
      const timer=card.querySelector(".timer");
      timer.hidden=!cd;
      if(cd) {
        timer.textContent=Math.ceil(cd)+"s";
        timer.style.setProperty("--remaining",cd/Sim.cooldownFor(s,side,Sim.catalog[id].cooldown));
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

  // Only the ordered rows persist. Each match starts under manual control.
  const trAssist=(zh,en)=>window.Locale?.english?en:zh;
  let helper,assistClock,assistTab;
  function readAssist(){
    let saved;
    try{saved=JSON.parse(localStorage.getItem("nightfront.assist"));}catch{}
    const preset={buy:[{min:850,ids:["apocalypse","fortress"]},{min:550,ids:["fighter","bomber"]}],
      skill:[{min:65,ids:["shield"]},{min:40,ids:["repair"]}]};
    const result={orders:false,casts:false,armyLimit:Tactics.assistLimit(saved?.armyLimit)};
    for(const key of ["buy","skill"]){
      const cards=key==="buy"?Sim.catalog:Tactics.skills;
      result[key]=Array.from({length:3},(_,i)=>{
        const row=(saved?.[key]??preset[key])[i];
        const ids=Array.isArray(row?.ids)?row.ids.filter(id=>typeof id==="string" && Object.hasOwn(cards,id) &&
          (key==="skill" || cards[id].speed)).slice(0,3):[];
        return {ids,min:Math.min(key==="buy"?99999:100,Math.max(0,Math.floor(Number(row?.min)||0)))};
      });
    }
    return result;
  }
  function assistBadge(){
    const b=$("#assist");
    b.disabled=!!agent;
    const on=!agent && (helper.orders||helper.casts);
    b.classList.toggle("on",on);
    b.textContent=agent?"MCP":on?trAssist("托管中","Auto ON"):trAssist("托管","Auto");
  }
  let assistSlot,assistGroup="inf";
  function assistChoices(buying,current){
    const tabs=buying?unitTabs().filter(t=>unitsInTab(t.id).some(d=>d.speed)):[];
    const nav=tabs.map(t=>'<button data-assist-group="'+t.id+'" aria-pressed="'+(t.id===assistGroup)+'">'+t.label+'</button>').join("");
    const ids=buying?unitsInTab(assistGroup).filter(d=>d.speed).map(d=>d.id):Object.keys(Tactics.skills);
    return '<div class="assistPicker"><div class="assistTabs">'+nav+
      '<button data-action="back">'+trAssist("收起","Close")+' ▴</button></div><div class="assistChoices'+(buying?'':' skillChoices')+'">'+
      ids.map(id=>{
        const d=buying?Sim.catalog[id]:Tactics.skills[id];
        return '<button data-assist-pick="'+id+'" aria-pressed="'+(id===current)+'">'+
          (buying?'<canvas width="160" height="68"></canvas>':icon(id))+
          '<span>'+d.name+'</span><em>'+ (buying?'<i class="coin"></i>':icon("bolt"))+d.cost+'</em></button>';
      }).join("")+'</div></div>';
  }
  function assistPanel(key="buy",slot=null){
    if(!s || agent || finished)return;
    if(solo())paused=true;
    assistTab=key;
    assistSlot=slot;
    const buying=key==="buy",enabled=helper[buying?"orders":"casts"];
    const cards=buying?Sim.catalog:Tactics.skills;
    const tr=trAssist;
    const title=buying?tr("金币阈值","Gold"):tr("能量阈值","Energy");
    const cells=helper[key].map(({min,ids},i)=>{
      const slots=Array.from({length:3},(_,j)=>{
        const d=cards[ids[j]],open=slot?.i===i && slot.j===j;
        return '<div><button class="assistSlot" data-slot="'+i+'-'+j+'" aria-expanded="'+open+'" aria-label="'+(i+1)+' / '+(j+1)+' '+(d?.name||tr("添加","Add"))+'">'+
          (d?'<span>'+d.name+'</span><em>'+d.cost+'</em>':'＋')+(open?' ▴':' ▾')+'</button>'+
          (ids[j]?'<button data-remove="'+i+'-'+j+'" aria-label="'+tr("移除","Remove")+'">−</button>':'')+'</div>';
      });
      return '<section><b>0'+(i+1)+'</b><input aria-label="'+title+' '+(i+1)+'" data-assist-key="'+key+'" data-minimum="'+i+'" type="number" inputmode="numeric" min="0" max="'+(buying?99999:100)+'" value="'+min+'">'+slots.join("")+'</section>';
    });
    const limit=buying?'<label class="assistLimit">'+tr("托管兵力上限","Order cap")+
      '<input data-army-limit type="number" inputmode="numeric" min="1" max="'+Sim.MAX_ARMY+'" value="'+helper.armyLimit+'"> / '+Sim.MAX_ARMY+'</label>':"";
    const note=buying?tr("含排队兵力，超限即停。跳过冷却项，每笔留 300 金。","Includes queued troops. Stop before exceeding the cap. Skip cooldowns and keep 300 gold.") :
      tr("逐行检查阈值，跳过冷却或无目标的技能。成功施放后等 3 秒。","Check each row. Skip unavailable skills. Wait 3s after a cast.");
    modal("assist",tr("战场托管","Battle assist"),'<div id="assistGrid"><header>'+
      option("autoBuy",tr("自动下单","Orders")+(helper.orders?" ●":""),buying)+option("autoSkill",tr("自动技能","Skills")+(helper.casts?" ●":""),!buying)+
      option("autoToggle",enabled?tr("已开启","ON"):tr("已关闭","OFF"),enabled)+'</header><aside><span>#</span><span>'+title+'</span><span>1</span><span>2</span><span>3</span></aside>'+
      (slot?cells[slot.i]+assistChoices(buying,helper[key][slot.i].ids[slot.j]):cells.join("")+'<div class="assistLimits">'+limit+'<small>'+note+'</small></div>')+
      '</div>'+(slot?'':row(option("assistHelp","托管说明"),option("back",tr("返回战场","Resume"),true))));
    if(slot && buying)for(const b of all("[data-assist-pick]")){
      Renderer.icon(b.querySelector("canvas"),b.dataset.assistPick,"#c5e2fa");
    }
  }
  function saveAssist(){
    const {buy,skill,armyLimit}=helper;
    try{localStorage.setItem("nightfront.assist",JSON.stringify({buy,skill,armyLimit}));}catch{}
  }
  function changeAssist(i,j,value){
    if(agent || page!=="assist")return;
    const row=helper[assistTab][i];
    if(value)row.ids[Math.min(j,row.ids.length)]=value;
    else row.ids.splice(j,1);
    // Removing the last slot disables the row without discarding its threshold.
    assistClock.next=0;
    saveAssist();
    assistPanel(assistTab);
  }
  // Android may dismiss the keyboard or replace the modal without firing
  // change. Persist each valid edit, but leave partial input and caret alone.
  function editAssistNumber({target,type}){
    if(agent || page!=="assist")return;
    const {minimum,armyLimit,assistKey}=target.dataset;
    if(assistKey && assistKey!==assistTab)return;
    const commit=type==="change";
    if(armyLimit!==undefined && assistTab==="buy"){
      if(!commit && !Number.isFinite(target.valueAsNumber))return;
      helper.armyLimit=Tactics.assistLimit(target.valueAsNumber);
      if(commit)target.value=helper.armyLimit;
    }else if(minimum!==undefined){
      const row=helper[assistTab][minimum];
      if(!row)return;
      if(target.value!=="" && Number.isFinite(Number(target.value))){
        const max=assistTab==="buy"?99999:100;
        row.min=Math.max(0,Math.min(max,Math.floor(Number(target.value))));
      }else if(!commit)return;
      if(commit)target.value=row.min;
      assistClock.next=0;
    }else return;
    saveAssist();
  }
  document.addEventListener("input",editAssistNumber);
  document.addEventListener("change",editAssistNumber);
  function runAssist(){
    if(agent || !helper || page==="assist" || page==="assistHelp" || (!helper.orders && !helper.casts))return;
    Tactics.assist(s,side,helper,assistClock,action=>{
      if(!s)return false;
      if(side){
        if(action.type==="skill")action.autoCast=assistClock.serial=(assistClock.serial||0)+1;
        Room.send(JSON.stringify(action));
      }else if(Sim.command(s,side,action))return false;
      window.Diagnostics?.order(action);
      return !!s;
    });
  }
  function start(which,state) {
    helper=readAssist();
    assistClock={};
    gesture=lastTap=null;
    cancelSelection();
    dismiss();
    if(which==="solo")stopMcp();
    usedMcp=!!agent?.port;
    compactWings=which==="host" && !!lobby?.compactWings;
    lobby=null;
    mode=which;
    side=which==="guest"?1:0;
    bot=null;
    s=state||Sim.create(solo()?{difficulty,...Sim.scenario(mapChoice)}:{ai:false,...Sim.scenario(mapChoice)});
    if(solo() && enabledMods(modifiers))Sim.setModifiers(s,modifiers);
    window.Diagnostics?.start(s,side,mode);
    swapSeen=false;
    started=!solo();
    loggedMinute=-1;
    finished=false; paused=false; speed=1; raidPending=chargePending=retreatPending=false; routeIndex=-1;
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
    assistBadge();
    if(solo())showDifficulty();
    switchTab("build");
    Renderer.magnify(null);
    Renderer.center(s.shortMap?Sim.defensePoint(s.teams[side]):s.variant==='trial'?650:Sim.convoyMode(s) && s.attacker===side?8300:Sim.LINES[0],s,side);
    Renderer.frame(s,side,animation);
    now=lastReceive=performance.now();
    Sfx.play("start");
    if(s.attacker!==undefined && !s.variant)toast(mission(s.variant??s.attacker,side)+" · "+time(Sim.duration(s)),2200);
    else if(!solo())toast("联机成功 · 左侧为我方",2200);
  }

  function home(keepAgent=false) {
    bot=null;
    if(!keepAgent)stopMcp();
    window.Diagnostics?.end("menu");
    gesture=lastTap=null;
    cancelBuild();
    clearCard();
    cancelSelection();
    window.Room?.close();
    s=null; mode="home"; paused=false; finished=false;
    lobby=null;
    $("#toast").hidden=true;
    $("#match").hidden=true;$("#home").hidden=false;
    dismiss();
  }
  function settings() {
    if(usedMcp && solo())return;
    if((mode!=="home" && !solo()) || finished)return;
    if(solo())paused=true;
    const toggle=({key,label,help})=>'<button data-mod="'+key+'" role="switch" aria-checked="'+modifiers[key]+'">'+
      '<span><b>'+label+'</b><small>'+help+'</small></span><i aria-hidden="true"></i></button>';
    modal("settings","设置",'<p class="modNote">仅人机对战生效，设置保存在本机。</p>'+
      '<div class="modOptions">'+modOptions.map(toggle).join("")+'</div>'+
      '<p class="modWarning">本局开启过的选项会在结算时列出，本局不保存复盘。</p>'+
      row(option("settingsDone","完成",true)));
  }
  function toggleModifier(button,key) {
    const option=modOptions.find(mod=>mod.key===key);
    if((solo() && usedMcp) || page!=="settings" || !option)return;
    const next={...modifiers,[key]:!modifiers[key]};
    if(mode!=="home" && !(solo() && paused && Sim.setModifiers(s,next)))return;
    modifiers[key]=next[key];
    button.setAttribute("aria-checked",String(next[key]));
    try {
      localStorage.setItem(option.storage,next[key]?"1":"0");
    } catch { toast("无法保存，设置仅本次有效"); }
    markSettings();
    if(solo()){
      hud();
      window.Diagnostics?.snapshot("settings");
    }
  }
  function pause() {
    if(solo())paused=!agent;
    modal("pause",solo()?(agent?"MCP 观战":"战斗暂停"):"联机对战",
      (solo()?matchDifficulty():"<p>联机对战仍在进行，离开将断开连接。</p>")+
      row(option("home","主界面"),option("guide","手册"),solo() && !usedMcp?option("settings","设置"):"",desktop?option("bindings","快捷键"):"",
        option("sound",Sfx.enabled()?"音效开":"音效关"),option("back","继续战斗",true)));
  }
  function results(returning=false) {
    finished=true;
    const win=s.winner===side, draw=s.winner===2;
    const modified=solo() && !!s.usedModifiers;
    if(!returning) {
      window.Diagnostics?.end("result");
      if(!draw)Sfx.play(win?"win":"loss");
      if(!modified)BattleReview.save(s,side,solo(),usedMcp);
    }
    const title=s.relay || s.variant?(draw?"战平":win?"战斗胜利":"战斗失败"):s.attacker!==undefined?(s.winner===s.attacker?(win?"攻破基地":"防守失败"):(win?"守住基地":"进攻超时")):draw?"双方基地同时被摧毁":win?"战斗胜利":"基地陷落";
    const health=(label,team)=>s.attacker!==undefined && team.side===s.attacker?'<div>'+icon("battle")+mission(s.attacker,side)+'</div>':'<div>'+icon("fort")+label+'<strong>'+team.hp+'</strong></div>';
    const detail=resultMark(win)+(s.variant?'<div class="mission">'+mission(s.variant,side)+' · '+objectiveText()+'</div>':'')+(s.relay?'<div class="mission">中继站争夺 · '+s.relay.score[side]+' : '+s.relay.score[1-side]+'</div>':"")+
      '<div class="finalHealth">'+health("我方基地",s.teams[side])+health("敌方基地",s.teams[1-side])+'</div>'+
      "<p>作战时间　"+time(Sim.elapsed(s))+"　　 击毁敌军　"+Number(s.teams[side].kills)+"</p>";
    modal("result",title,detail+row(option("home","主界面"),modified?"":option("review","战后复盘",true),
      solo()?option("solo","再来一局",modified):""),false);
    if(mode==="guest")Renderer.frame(s,side,animation);
  }
  function issue(action) {
    if(agent || !live() || showing())return;
    if(action.wave==="raid" && (raidPending || !Sim.raidReady(s,side).length))return;
    if(action.type==="charge" && (chargePending || !Sim.chargeCount(s,side)))return;
    if(action.type==="retreat" && (retreatPending || $("#retreat").disabled))return;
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
      if(!error) {
        if(action.wave==="raid")raidPending=true;
        if(action.type==="charge")chargePending=true;
        if(action.type==="retreat")retreatPending=true;
        Room.send(JSON.stringify(action));
        if(!s)return; // A browser send error can close the room synchronously.
      }
    } else error=Sim.command(s,side,action);
    window.Diagnostics?.order(action,error);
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
    if(action.type==="delay")toast("编队将在 2 秒后出击");
    if(action.type==="retreat") {
      tracking=null;
      toast("全军撤向我方"+(side===s.attacker && !s.teams[side].forward?"集结点":fallbackName(Sim.activeLine(s.teams[side])))+(airborne().length?" · 掠袭机回基地待命":""));
      Sfx.play("retreat");
    } else if(action.type==="charge")Sfx.play("attack");
    else if(action.type!=="strike")Sfx.play(action.type==="skill" && ["emp","shield"].includes(action.id)?action.id:action.type);
    hud();
  }

  // MCP is owned by this one local game window. It never supplies a player
  // number, moves the renderer, changes a selection or opens solo play.
  const canDelegate=!!window.NightfrontMcp && typeof window.Room?.mcpOpen==="function";
  let agent=null,roomAddresses=[],usedMcp=false;
  if(canDelegate)$("#soloMcp").hidden=false;
  function mcpPanel() {
    if(!canDelegate)return "";
    return '<div id="mcpPanel"><div><b id="mcpAddress"></b><small id="mcpNote"></small></div>'+
      '<button data-action="delegate" role="switch"></button></div>';
  }
  function mcpHud() {
    if(!canDelegate)return;
    $("#match").classList.toggle("observing",!!agent);
    const button=$('[data-action="delegate"]');
    if(!button)return;
    button.setAttribute("aria-checked",String(!!agent));
    button.textContent=agent?"关闭 MCP":"开启 MCP";
    $("#mcpAddress").textContent=agent?(agent.port?"http://127.0.0.1:"+agent.port+"/mcp":"正在开启本机端口…"):"本方 MCP";
    $("#mcpNote").textContent=agent?"仅供本机连接 · 可移动镜头，不能下令":"开启后由 Agent 指挥，你可以观看战况。";
    if(solo() && !agent)$("#mcpNote").textContent="MCP 对战禁用修改器，保留本机设置。";
    if(solo() && agent && !started)$("#mcpNote").textContent="等待 Agent 准备 · 本局禁用修改器";
    for(const key of ["host","join","leaveLobby","home","back"]){
      const control=$('#dialog [data-action="'+key+'"]');
      if(control && (key!=="back" || page==="hosting" || page==="joining"))control.disabled=!!agent;
    }
    if(page==="lobby" && lobby)lobbyHud();
  }
  function announceSeat(){
    if(lobby)Room.send(JSON.stringify({type:"player",kind:agent?"mcp":"human"}));
  }
  function stopMcp() {
    if(!agent)return;
    agent=null;
    Room.mcpClose();
    if(solo() && page==="pause"){hud();pause();}
    announceSeat();
    mcpHud();
  }
  function toggleMcp() {
    if(agent)return stopMcp();
    if(!canDelegate || finished || (solo() && started && s.usedModifiers) || !["lan","hosting","joining","lobby","pause"].includes(page))return;
    const seat=new NightfrontMcp.Seat();
    agent=seat;
    if(helper)helper.orders=helper.casts=false;
    seat.solo=solo();
    seat.rpc=NightfrontMcp.endpoint(seat,true);
    seat.host=()=>{
      if(page!=="lan" || mode!=="home")throw Error("Leave the current room first");
      host();
      return seat.observe();
    };
    seat.join=address=>{
      if(page!=="lan" || mode!=="home")throw Error("Leave the current room first");
      if(typeof address!=="string" || !/^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address) ||
        !/^\d{1,3}(\.\d{1,3}){3}$/.test(address) || address.split(".").some(v=>+v>255))
        throw Error("Use the room's private IPv4 address");
      ip=address;
      connect();
      return seat.observe();
    };
    seat.ready=value=>{
      if(seat.solo){
        if(typeof value!=="boolean" || started)throw Error("Wait for a solo lobby");
        if(value){
          started=true;
          $("#ready").hidden=true;
          dismiss();
          paused=false;
          now=performance.now();
        }
        return seat.observe();
      }
      if(!lobby || page!=="lobby" || typeof value!=="boolean")throw Error("Wait for both seats to enter the lobby");
      if(lobby.pending===null && value!==lobby.ready[lobby.mine])toggleReady();
      return seat.observe();
    };
    seat.leave=()=>{
      if(s)home(true);
      lan();
      return seat.observe();
    };
    seat.observe=center=>{
      if(seat.solo && !started)return {phase:"lobby",mode:"solo",...Sim.siegeInfo(s.variant??s.attacker,side),...Sim.relayInfo(s.relay,s.time,side),difficulty:s.difficulty,youReady:false};
      if(s && (seat.solo || mode==="host" || mode==="guest")){
        seat.side=side;
        seat.setView(s);
        return NightfrontMcp.Seat.prototype.observe.call(seat,center);
      }
      if(lobby)return {phase:"lobby",...(lobby.attacker!==undefined?{mission:Sim.siegeInfo(lobby.attacker,lobby.mine)}:{}),role:lobby.mine?"guest":"host",hostReady:lobby.ready[0],
        guestReady:lobby.ready[1],youReady:lobby.ready[lobby.mine],pending:lobby.pending!==null};
      if(mode==="hosting")return {phase:"hosting",addresses:roomAddresses};
      return {phase:mode==="joining"?"connecting":"disconnected"};
    };
    seat.act=args=>{
      if(seat.solo && (!started || paused || suspended || s.usedModifiers))throw Error("Solo battle is not running");
      if(!s || s.winner!==null || (!seat.solo && mode!=="host" && mode!=="guest"))throw Error("No active PvP or solo frame");
      seat.side=side;
      seat.setView(s);
      const packet=seat.order(args);
      if(side===1)Room.send(JSON.stringify(packet));
      else {
        const reason=Sim.command(s,0,packet);
        if(reason)throw Error(reason);
      }
      window.Diagnostics?.order(packet);
      return {sent:true,op:args.op,position:packet.position};
    };
    mcpHud();
    Room.mcpOpen();
    announceSeat();
  }
  window.mcpEvent=async(type,id,body)=>{
    const seat=agent;
    if(!seat)return;
    if(type==="port"){
      seat.port=id;
      if(seat.solo){
        // Only a pristine setup may discard a saved free-play preference.
        if(!started && s.usedModifiers){
          s=Sim.create({difficulty,...Sim.scenario(mapChoice)});
          if(bot)bot=CustomAI.attach(s,bot.host,bot.name);
          window.Diagnostics?.start(s,side,mode);
        }
        speed=1;
        $("#speed").textContent="1×";
        paused=false;
        now=performance.now();
      }
      if(s)usedMcp=true;
      if(seat.solo){hud();pause();}
      mcpHud();
    }else if(type==="error"){
      stopMcp();
      toast("无法开启本机 MCP，请检查端口");
    }else if(type==="request" && seat.port){
      const response=await seat.rpc(body);
      if(agent===seat)Room.mcpReply(id,response||"");
    }
  };
  // Only camera and read-only HUD controls remain available during delegation.
  const watcherKeys=new Set(["pause","speed","sound","zoom","navigate","supply","track","scouting",
    "compareEconomy","panLeft","panRight","bindings","delegate","back","guide","keyMouse"]);
  function watcherAction(key) {
    return watcherKeys.has(key) || key?.startsWith("jump.");
  }
  function lan() {
    if(mapChoice==="trial")return modal("lan","同题挑战 01","<p>同题挑战仅限人机，请先切换战场。</p>"+row(option("maps","选择战场",true)));
    agent?.reset();
    roomAddresses=[];
    window.Room?.close();
    lobby=null;
    mode="home";
    if(!window.Room)return modal("lan","局域网对战","<p>请打开独立 HTML 或 PC 扩展包开始联机。</p>"+row(option("back","返回",true)));
    if(browserRoom)return modal("lan","局域网对战",
      '<div class="peerIntro">'+icon("wifi")+'<b>浏览器直连</b></div>'+
      '<p>双方在同一 Wi-Fi 或热点下打开同版本 HTML。房主发送邀请码，来宾发回回执。</p>'+
      '<p class="peerNote">要通过 IP 连接手机应用或接入 MCP，请使用 PC 扩展包。</p>'+
      row(option("join","加入房间"),option("host","创建房间",true)));
    modal("lan","局域网对战","<p>使用同一版本，连接同一 Wi-Fi 或热点。</p><p>一人创建房间，另一人输入房主显示的地址加入。</p>"+
      row(option("join","加入房间"),option("host","创建房间",true)));
  }
  // In the standalone browser build the two players exchange codes by hand.
  // The normal lobby and its response timeout start only once the link is open.
  function codeRoom(hosting) {
    const step=(number,out,label,action,title)=>'<section><label for="'+(out?"peerOut":"peerIn")+'"><b>'+number+
      '</b>'+label+'</label><textarea id="'+(out?"peerOut":"peerIn")+'" autocomplete="off" autocapitalize="off" '+
      'spellcheck="false" maxlength="32768"'+(out?" readonly":"")+'></textarea>'+option(action,title,!out)+'</section>';
    const send=step(hosting?1:2,true,hosting?"发送邀请码给来宾":"发送回执给房主","copyCode",hosting?"复制邀请码":"复制回执");
    const receive=step(hosting?2:1,false,hosting?"粘贴来宾回执":"粘贴房主邀请码","submitCode",hosting?"确认连接":"生成回执");
    modal(hosting?"webHost":"webJoin",hosting?"创建房间":"加入房间",
      '<div id="webRoom">'+(hosting?send+receive:receive+send)+'</div>'+
      '<div class="peerFooter"><div id="peerStatus" role="status"></div>'+option("back","退出房间")+'</div>',false);
    $('[data-action="copyCode"]').disabled=true;
    $('[data-action="submitCode"]').disabled=hosting;
    $("#peerIn").disabled=hosting;
    $("#peerStatus").textContent=hosting?"正在生成邀请码…":"粘贴完整邀请码，再生成回执。";
  }
  function showCode(code,hosting) {
    $("#peerOut").value=code;
    $('[data-action="copyCode"]').disabled=false;
    if(hosting) {
      $("#peerIn").disabled=false;
      $('[data-action="submitCode"]').disabled=false;
    }
    $("#peerStatus").textContent=hosting?"请发送邀请码，等待来宾回执。":"请发回回执，等待房主连接。";
  }
  async function copyCode() {
    const field=$("#peerOut"), button=$('[data-action="copyCode"]');
    if(!field?.value)return;
    let copied=false;
    try {
      await navigator.clipboard.writeText(field.value);
      copied=true;
    } catch {
      // Local files and embedded browsers can lack Clipboard API access.
      if(!field.isConnected)return;
      field.focus();
      field.select();
      try {copied=document.execCommand("copy");} catch {}
    }
    if(!field.isConnected)return;
    if(copied)button.textContent="已复制";
    else $("#peerStatus").textContent="已选中，请用 Ctrl+C 或 ⌘C 复制。";
  }
  function submitCode() {
    const hosting=page==="webHost";
    if(!browserRoom || (!hosting && page!=="webJoin"))return;
    const field=$("#peerIn");
    if(field.disabled)return;
    const code=field.value.trim();
    if(!code) {
      $("#peerStatus").textContent=hosting?"请先粘贴回执。":"请先粘贴邀请码。";
      field.focus();
      return;
    }
    field.disabled=true;
    $('[data-action="submitCode"]').disabled=true;
    $("#peerStatus").textContent=hosting?"正在连接…":"正在生成回执…";
    if(hosting)Room.answer(code);
    else {
      mode="webJoining";
      Room.join(code);
    }
  }
  function host() {
    if(!window.Room)return toast("请使用联机启动程序");
    mode="hosting";
    if(browserRoom) {
      codeRoom(true);
      return Room.host();
    }
    modal("hosting","等待对手","<p>请对方在「加入房间」中输入以下地址</p><div id='address'>正在创建房间…</div><p>请保持游戏在前台，双方准备后开战。</p>"+row(option("back","取消等待")));
    Room.host();
  }
  function join() {
    mode="home";
    if(browserRoom)return codeRoom(false);
    const keys=["1","2","3","4","5","6","7","8","9",".","0","⌫"];
    const pad=keys.map(k=>'<button data-key="'+k+'">'+k+'</button>').join("");
    modal("join","加入房间",'<div id="dial"><div id="pad">'+pad+'</div><div><p>房主的局域网地址</p><div id="ip"></div>'+option("connect","连接",true)+"</div></div>");
    $("#ip").textContent=ip||"· · ·";
  }
  function connect() {
    if(!window.Room)return toast("请使用联机启动程序");
    if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip.split(".").some(v=>Number(v)>255))return toast("请输入完整的 IPv4 地址");
    mode="joining";
    modal("joining","正在连接","<div id='address'></div>"+row(option("back","取消连接")));
    $("#address").textContent=ip;
    Room.join(ip);
    lastReceive=performance.now();
  }
  function disconnect(reason) {
    if(mode==="home" || solo() || finished)return;
    const retry=mode==="joining" || mode==="webJoining" || mode==="guestLobby"?"join":"lan";
    home();
    modal("dropped","连接已中断","<p id='reason'></p>"+row(option("home","主界面"),option(retry,"重新连接",true)));
    $("#reason").textContent=reason;
  }
  // The host owns both ready flags. No simulation, build queue, fog state
  // or battle timer exists until both players agree to start.
  function openLobby(mine,ready,attacker=mine?undefined:mapChoice) {
    mode=mine?"guestLobby":"hostLobby";
    if(agent)agent.side=mine;
    lobby={mine,ready,attacker,pending:null,mcpGuest:false};
    const seat=(role,index)=>'<div class="seat '+(mine===index?"local":"remote")+'">'+
      '<div><b id="'+role+'Role">'+(index?"来宾":"房主")+'</b><small>'+(mine===index?"我方":"对手")+'</small></div>'+
      '<strong id="'+role+'Ready"></strong></div>';
    modal("lobby","对战准备",
      (attacker===undefined?"":'<div class="mission">'+mission(attacker,mine)+(attacker==='relay'?' · 08:00':' · '+time(Sim.duration({variant:attacker})))+'</div>')+
      '<div id="lobby">'+seat("host",0)+icon("battle")+seat("guest",1)+'</div>'+
      '<p id="lobbyHint" aria-live="polite"></p>'+
      row(option("leaveLobby","退出房间"),option("ready","准备",true)),false);
    lobbyHud();
  }
  function lobbyHud() {
    const {mine,ready,pending}=lobby;
    const starting=ready.every(Boolean);
    $("#guestRole").textContent=(mine===1?!!agent:lobby.mcpGuest)?"MCP 代理":"来宾";
    $("#hostRole").textContent=(mine===0?!!agent:lobby.mcpHost)?"MCP 代理":"房主";
    ["#hostReady","#guestReady"].forEach((key,i)=>{
      const status=$(key);
      status.textContent=ready[i]?"已准备":"未准备";
      status.classList.toggle("confirmed",ready[i]);
    });
    const button=$('[data-action="ready"]');
    button.disabled=!!agent || starting || pending!==null;
    button.setAttribute("aria-pressed",String(ready[mine]));
    button.textContent=starting?"即将开战":pending!==null?"确认中…":ready[mine]?"取消准备":"准备";
    $("#lobbyHint").textContent=starting?"双方已准备，正在进入战场…":
      pending!==null?"正在同步准备状态…":ready[mine]?"等待对方准备。":agent?"等待本方 Agent 准备。":
      ready[1-mine]?"对方已准备，点击准备立即开战。":"双方准备后开战，等待期间不计时。";
  }
  function broadcastLobby() {
    Room.send(JSON.stringify({type:"lobby",ready:lobby.ready,attacker:lobby.attacker}));
    if(!lobby)return;
    if(!lobby.ready.every(Boolean))return lobbyHud();
    start("host");
    sendState();
  }
  function toggleReady() {
    if(page!=="lobby" || !lobby || lobby.pending!==null || lobby.ready.every(Boolean))return;
    if(mode==="hostLobby") {
      lobby.ready[0]=!lobby.ready[0];
      broadcastLobby();
    } else {
      lobby.pending=!lobby.ready[1];
      lastReceive=performance.now();
      lobbyHud();
      Room.send(JSON.stringify({type:"ready",ready:lobby.pending}));
    }
  }
  function receiveLobby(ready,attacker) {
    if(![undefined,0,1,"relay","escort","pursuit","swap"].includes(attacker) || (lobby && attacker!==lobby.attacker))
      return disconnect("对方游戏版本不兼容");
    if(!Array.isArray(ready) || ready.length!==2 || ready.some(v=>typeof v!=="boolean"))
      return disconnect("无法读取对战数据，请重新连接");
    // The host can acknowledge a request, never make the guest ready by itself.
    const previous=lobby?.ready[1]??false;
    if(ready[1]!==previous && ready[1]!==lobby?.pending)
      return disconnect("无法读取对战数据，请重新连接");
    if(!lobby)return openLobby(1,ready,attacker);
    if(lobby.ready.every(Boolean))return;
    if(ready[1]===lobby.pending || ready.every(Boolean))lobby.pending=null;
    lobby.ready=ready;
    if(ready.every(Boolean))lastReceive=performance.now();
    lobbyHud();
  }
  function sendState() {
    const view=Sim.playerView(s,1);
    // Ordered, reliable LAN transport. A legacy guest never opts into tuples.
    if(compactWings && view.wings.length>=32){
      view.wingCodec=1;
      view.wings=view.wings.map(w=>[w.uid,w.x,w.y,w.hp,w.side,w.dir,w.back,w.bank]);
    }
    Room.send(JSON.stringify({type:"state",s:view}));
    lastSend=performance.now();
  }
  function validState(v) {
    if(v?.wingCodec===1){
      if(!Array.isArray(v.wings) || v.wings.length>2*Sim.MAX_ARMY*Sim.catalog.carrier.droneCap/Sim.catalog.carrier.slots)return false;
      for(let i=0;i<v.wings.length;i++){
        const row=v.wings[i];
        if(!Array.isArray(row) || row.length!==8)return false;
        const [uid,x,y,hp,side,dir,back,bank]=row;
        if(!Number.isSafeInteger(uid) || typeof back!=="boolean" ||
           (bank!==null && (!Number.isFinite(bank) || bank<0 || bank>1)))return false;
        v.wings[i]={id:"drone",uid,x,y,hp,maxHp:Sim.catalog.carrier.droneHp,side,dir,back,bank:bank??undefined};
      }
      delete v.wingCodec;
    }
    const pos=u=>Number.isFinite(u.x)&&Number.isFinite(u.y)&&[0,1].includes(u.side);
    return Number.isFinite(v?.time) && Array.isArray(v.teams?.[1]?.sightBands) &&
      v.teams[1].sightBands.every(b=>Number.isFinite(b.left)&&Number.isFinite(b.right)&&b.left<=b.right&&b.left>=0&&b.right<=Sim.WIDTH) &&
      !!v.teams[1].buyReady && !!v.teams[1].skillReadyAt &&
      Array.isArray(v.control) && v.control.length===Sim.SECTORS && v.control.every(n=>[0,1,2,3,5,6].includes(n)) &&
      Array.isArray(v.teams[1].towerCounts) && v.teams[1].towerCounts.length===Sim.SECTORS &&
      Sim.GAPS.every((g,i)=>Number.isInteger(v.teams[1].scouting?.[i]) && v.teams[1].scouting[i]>=0 &&
        v.teams[1].scouting[i]<=g.ticks && Number.isInteger(v.teams[1].scoutReach?.[i]) &&
        v.teams[1].scoutReach[i]>=0 && v.teams[1].scoutReach[i]<=g.required) &&
      Array.isArray(v.economy) && v.economy.length===2 &&
      v.economy.every(e=>[e?.gold,e?.income,e?.rate,e?.earned].every(Number.isFinite)) &&
      (!v.supply || Object.hasOwn(Tactics.supplies,v.supply.kind)) && Array.isArray(v.units) &&
      Array.isArray(v.wings) && v.wings.length<=2*Math.floor(Sim.MAX_ARMY/Sim.catalog.carrier.slots)*Sim.catalog.carrier.droneCap &&
      v.wings.every(w=>pos(w) && w.id==="drone" && (w.dir===1 || w.dir===-1) && Number.isFinite(w.hp) && w.maxHp===Sim.catalog.carrier.droneHp) &&
      Number.isFinite(v.teams[1].buildEdge) && v.teams[1].buildEdge>=Sim.BUILD_MIN &&
      v.teams[1].buildEdge<=Sim.WIDTH-Sim.BUILD_MIN && v.units.length<=Sim.MAX_VIEW_UNITS &&
      v.units.every(u=>pos(u)&&typeof u.id==="string"&&Sim.catalog[u.id]) &&
      Array.isArray(v.teams) && v.teams.length===2 &&
      v.teams.every(b=>pos(b)&&b.id==="base"&&Number.isFinite(b.hp)&&Number.isFinite(b.gold)&&
        Array.isArray(b.queue)&&b.queue.length<=Sim.MAX_QUEUE&&b.queue.every(q=>typeof q.id==="string"&&Sim.catalog[q.id])) &&
      Sim.matchesScenario(v,lobby?lobby.attacker:s?.relay?"relay":s?.variant??s?.attacker) && v.winner===Sim.outcome(v) &&
      (v.cruises===undefined || (Array.isArray(v.cruises) && v.cruises.every(m=>m && [0,1].includes(m.side) &&
        [m.x,m.left,m.right,m.start,m.due].every(Number.isFinite) && m.start<=v.time && m.due>v.time &&
        0<=m.left && m.left<=m.x && m.x<=m.right && m.right<=Sim.WIDTH))) &&
      Array.isArray(v.events) && v.events.length<1600 && v.events.every(pos);
  }
  // Android WebView posts trusted strings to the bundled top-level page.
  if(window.location?.href==="file:///android_asset/index.html" && window.Room){
    window.addEventListener("message",e=>{
      if(!e.isTrusted || e.source || typeof e.data!=="string" || !e.data.startsWith("nightfront/"))return;
      const split=e.data.indexOf("\n");
      if(split>11)window.lanEvent(e.data.slice(11,split),e.data.slice(split+1));
    });
  }
  window.lanEvent=(type,data)=>{
    if(mode==="home" || solo() || finished)return;
    if(browserRoom) {
      if(type==="offer" && page==="webHost")return showCode(data,true);
      if(type==="answer" && page==="webJoin")return showCode(data,false);
      if(type==="connected" && mode==="webJoining") {
        mode="joining";
        lastReceive=performance.now();
        $("#peerStatus").textContent="正在连接…";
        return;
      }
    }
    if(type==="hosting" && page==="hosting") {
      roomAddresses=data?data.split(","):[];
      $("#address").textContent=data?data.split(",").join("　"):"未检测到地址，请检查 Wi-Fi 或热点";
    }
    if(type==="error"||type==="closed")return disconnect(data);
    if(type==="connected" && mode==="hosting") {
      openLobby(0,[false,false]);
      broadcastLobby();
      if(agent)announceSeat();
      return;
    }
    if(type!=="message")return;
    try {
      const m=JSON.parse(data);
      if(mode==="hostLobby") {
        if(m.type==="wingCodec" && m.version===1){lobby.compactWings=true;return;}
        if(m.type==="player" && ["mcp","human"].includes(m.kind)) {
          lobby.mcpGuest=m.kind==="mcp";
          lobbyHud();
        }
        if(m.type!=="ready" || typeof m.ready!=="boolean" || Object.keys(m).length!==2)return;
        if(m.ready===lobby.ready[1])return;
        lobby.ready[1]=m.ready;
        broadcastLobby();
      } else if(mode==="joining" || mode==="guestLobby") {
        if(m.type==="player" && lobby && ["mcp","human"].includes(m.kind)){
          lobby.mcpHost=m.kind==="mcp";return lobbyHud();
        }
        if(m.type==="lobby"){
          const first=!lobby;
          receiveLobby(m.ready,m.attacker);
          if(first && lobby)Room.send(JSON.stringify({type:"wingCodec",version:1}));
          if(first && agent && lobby)announceSeat();
          return;
        }
        if(!lobby?.ready.every(Boolean) || m.type!=="state" || !validState(m.s) ||
           m.s.time!==0 || m.s.tick!==0 || m.s.winner!==null)return disconnect("对方游戏版本不兼容");
        start("guest",m.s);
      } else if(mode==="host") {
        if(!["attack","retreat","charge","buy","sell","strike","move","skill","delay","unload"].includes(m.type))return;
        const error=Sim.command(s,1,m);
        if(error){
          const autoCast=m.type==="skill" && Number.isSafeInteger(m.autoCast)?m.autoCast:undefined;
          Room.send(JSON.stringify({type:"error",error,autoCast}));
        }
      } else if(mode==="guest") {
        if(m.type==="lobby" || m.type==="ready")return;
        if(m.type==="error"){
          if(s && m.autoCast && m.autoCast===assistClock?.serial){
            assistClock.next=0;
            assistClock.cast=Sim.elapsed(s)+.25;
          }
          if(agent)agent.lastError=String(m.error).slice(0,80);
          if(raidPending || chargePending || retreatPending){raidPending=chargePending=retreatPending=false;hud();}
          return toast(String(m.error).slice(0,38));
        }
        if(m.type!=="state" || !validState(m.s))return disconnect("对方游戏版本不兼容");
        s=m.s;
        agent?.setView(s);
        window.Diagnostics?.update(s);
        if(raidPending || chargePending || retreatPending){raidPending=chargePending=retreatPending=false;hud();}
        lastReceive=performance.now();
        if(s.winner!==null){hud();results();}
      }
    }catch (err){console.error("Room data: "+err.message);disconnect("无法读取对战数据，请重新连接");}
  };
  window.goBack=()=>{
    if(page==="updating"){Updates.cancel();return dismiss();}
    if(window.RangeLab?.active)return RangeLab.back();
    if(agent && page==="lan")stopMcp();
    if(agent && ["hosting","joining","lobby"].includes(page))return;
    if(!$("#sectors").hidden)return showSectors(false);
    if(plan)return cancelBuild();
    if(squad || !$("#skills").hidden)return cancelSelection();
    if(selected!==null)return cancelSelection();
    if(page==="codex")return compare();
    if(page==="compare" && returnGuide)return guide();
    if(page==="review" && finished)return results(true);
    if((page==="guide" || page==="bindings" || page==="settings") && s)return pause();
    if(["hosting","join","webHost","webJoin","lobby"].includes(page))return lan();
    if(page==="joining"){Room.close();return join();}
    if(page==="result" || page==="dropped")return home();
    if(page==="assistHelp" || (page==="assist" && assistSlot))return assistPanel(assistTab);
    if(page==="assist" && !started && ((helper.orders && helper.buy.some(r=>r.ids.length)) || (helper.casts && helper.skill.some(r=>r.ids.length)))){
      started=true;
      $("#ready").hidden=true;
    }
    if(showing()){dismiss();paused=false;now=performance.now();return;}
    if(s)return pause();
    window.Room?.exitGame();
  };
  window.backgroundGame=()=>{
    window.Diagnostics?.snapshot("background");
    suspended=true;
    Sfx.suspend();
    if(solo() && live() && !agent)pause();
    else if(mode!=="home"&&!solo())disconnect("联机时需保持游戏在前台");
  };
  window.foregroundGame=()=>{
    suspended=false;
    now=performance.now();
  };
  window.logExported=(status,path)=>{
    $("#exportLogs").disabled=false;
    const ok=status==="success";
    modal("export",ok?"日志已保存":"日志导出失败",
      (ok?"<p>可在文件管理器的下载目录找到这份日志。</p>":"")+
      '<div class="logPath"></div>'+row(option("back","知道了",true)));
    $(".logPath").textContent=path || "请检查可用空间和存储权限后重试";
  };
  function selectModel(host,name){
    if(page!=="customAI" || started || !solo() || agent)return;
    bot=CustomAI.attach(s,host,name);
    dismiss();
    paused=false;
    now=performance.now();
    showDifficulty();
    hud();
  }
  const actions={
    customAI(){
      if(!solo() || started || agent || mapChoice!==undefined || showing())return;
      paused=true;
      modal("customAI",trAssist("自定义人机","Custom opponent"),
        "<p>"+trAssist("经典对战 · 离线模型可直接玩，也可连接同一网络中的训练电脑。","Classic · play offline or use a model on your LAN.")+"</p>"+
        '<label class="aiHost">IPv4 <input id="aiHost" inputmode="decimal" autocomplete="off" maxlength="15" placeholder="192.168.1.10"> :8765</label>'+
        '<p id="aiStatus" role="status">'+trAssist("仅连接可信电脑。对局中断线将自动切换离线模型。","Use a trusted PC. If disconnected, play continues offline.")+"</p>"+
        row(option("useScout",trAssist("离线 · ","Offline · ")+ScoutModel.name,true),option("useLan",trAssist("连接并使用","Connect"))));
      $("#aiHost").value=localStorage.getItem("policyHost")||"";
    },
    useScout(){selectModel();},
    async useLan(){
      if(page!=="customAI")return;
      const field=$("#aiHost"),status=$("#aiStatus"),host=field.value.trim();
      if(field.disabled)return;
      if(!CustomAI.local(host)){status.textContent=trAssist("请输入局域网 IPv4 地址","Enter a LAN IPv4 address");return;}
      field.disabled=true;
      status.textContent=trAssist("正在测试模型…","Testing model…");
      try{
        const reply=await CustomAI.query(host);
        if(page!=="customAI" || $("#aiHost")!==field)return;
        localStorage.setItem("policyHost",host);
        selectModel(host,reply.name);
      }catch{
        field.disabled=false;
        status.textContent=trAssist("连接失败，请检查地址、服务和端口 8765","Check the IP, service and port 8765");
      }
    },
    range:()=>{if(!s && !agent)RangeLab.open({tabs:unitTabs(),unitsInTab,unitInfo});},
    swap:()=>chooseMap("swap"),trial:()=>chooseMap("trial"),escort:()=>chooseMap("escort"),pursuit:()=>chooseMap("pursuit"),
    relay:()=>chooseMap("relay"),
    maps,classic:()=>chooseMap(undefined),assault:()=>chooseMap(0),defend:()=>chooseMap(1),
    soloMcp(){if(solo() && !started)pause();},
    assistHelp:()=>guidePage("assist",true),
    assist:()=>assistPanel(),autoBuy:()=>assistPanel(),autoSkill:()=>assistPanel("skill"),
    autoToggle(){
      if(agent || page!=="assist")return;
      const key=assistTab==="buy"?"orders":"casts";
      helper[key]=!helper[key];
      assistBadge();
      assistPanel(assistTab);
    },
    delegate:toggleMcp,
    settings,settingsDone:goBack,keyMouse:()=>desktop?.toggleMouse(),
    ready:toggleReady,leaveLobby:lan,copyCode,submitCode,
    language:()=>Locale.toggle(),
    github:()=>Updates.open(),
    later:()=>dismiss(),
    downloadUpdate,
    installUpdate:()=>Room.installUpdate(),
    bindings(){
      if(s && solo() && !agent)paused=true;
      desktop.open(modal);
    },
    exportLogs(){
      $("#exportLogs").disabled=true;
      try {Room.exportLogs();}
      catch {window.logExported("error");}
    },
    tutorial,lessonRoster,lessonBasics:()=>showLesson(lesson.chapters[0]),lessonAssist:()=>showLesson(lesson.chapters[1]),lessonTactics:()=>showLesson(lesson.chapters[2]),
    lessonPrev:()=>showLesson(lesson.index-1), lessonNext:()=>showLesson(lesson.index+1),
    back:goBack,solo:()=>start("solo"),guide,compare,lan,host,join,connect,pause,home,cancelBuild,
    review:()=>BattleReview.open(modal),
    compareEconomy(){
      balances=!balances;
      localStorage.setItem("compareEconomy",balances?"1":"0");
      economyHud();
    },
    navigate:()=>showSectors($("#sectors").hidden),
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
    attack:()=>issue({type:"attack",wave:"main"}),
    raid:()=>issue({type:"attack",wave:"raid"}),
    retreat:()=>issue({type:"retreat"}),
    charge:()=>issue({type:"charge"}),
    scouting(){
      const gap=Sim.GAPS[routeIndex];
      if(!gap)return;
      tracking=null;
      Renderer.center(gap.mark);
      toast("全段驻留 "+gap.seconds+" 秒 + 推进至 "+gap.required+"% · 先后不限，可换兵接力",2500);
    },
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
      const box=s.supply;
      Renderer.center(local(box.x));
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
    delay(){if(squad?.ids.length)issue({type:"delay",ids:squad.ids});},
    unload(){if(squad?.ids.length)issue({type:"unload",ids:squad.ids});},
    advance(){
      if(squad?.ids.length)issue({type:"attack",ids:squad.ids});
    },
    track(){
      const jets=airborne().filter(u=>!u.returning);
      const jet=jets.find(u=>Sim.catalog[u.id].bombCount)||jets[0];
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
      if(agent && solo())return;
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
    if(preview?.id)$('[data-spell="'+preview.id+'"]').classList.remove("aimed");
    preview=null;
    $("#repairAim").hidden=true;
    $("#match").classList.remove("aiming");
  }
  function beginTarget(id) {
    if(!live() || showing() || $("#skills").hidden)return;
    clearPreview();
    const error=Tactics.reason(s,side,id);
    if(error){toast(error);Sfx.play("error");return;}
    tracking=null;
    $("#zoomHint").hidden=$("#toast").hidden=true;
    const band=Sim.strikeZone(s,side);
    const position=Tactics.plan(s,side,id).position ?? local(Sim.front(s,side));
    // Bring the whole targeting band into view, even from a distant base.
    if(Renderer.worldAt(innerWidth)-Renderer.worldAt(0)<band.right-band.left)Renderer.magnify(null);
    Renderer.center(local((band.left+band.right)/2));
    preview={id,position};
    $('[data-spell="'+id+'"]').classList.add("aimed");
    $("#match").classList.add("aiming");
    $("#repairAim").hidden=false;
    targetHint();
  }
  function targetHint() {
    const {id,position}=preview;
    const error=Tactics.reason(s,side,id,position);
    preview.valid=!error;
    const count=Tactics.aimTargets(s,side,id,position).length;
    const label=id==="cruise"?error || trAssist("巡航导弹 · 拖选落点 · 1.8 秒后命中","Cruise missile · Aim for impact in 1.8s"):
      Tactics.skills[id].name+" · "+(error || (preview.onField?"松手锁定 ":"拖到战场 · 锁定 ")+count+" 个目标");
    const hint=$("#repairAim");
    hint.classList.toggle("blocked",!!error);
    if(hint.textContent!==label)hint.textContent=label;
  }
  function aimTarget(ev) {
    const inside=ev.clientX>=0 && ev.clientX<=innerWidth && ev.clientY>innerHeight*.11 && ev.clientY<innerHeight*.662;
    preview.inside=inside;
    if(inside) {
      preview.onField=true;
      preview.position=Renderer.worldAt(ev.clientX);
      targetHint();
    } else if(preview.onField) {
      preview.valid=false;
      $("#repairAim").textContent="松手取消";
    }
    return inside;
  }
  document.addEventListener("pointerdown",ev=>{
    Sfx.unlock();
    if(desktop && ev.pointerType==="mouse" && ev.button!==0){buttonPress=null;return;}
    if(ev.isPrimary) {
      if(ev.target!==$("#field"))lastTap=null;
      buttonPress=ev.target.closest("button");
      if(buttonPress?.disabled)buttonPress=null;
      if(agent && buttonPress?.dataset.spell)buttonPress=null;
      if(!$("#sectors").hidden && buttonPress?.dataset.action!=="navigate" && !buttonPress?.dataset.sector)showSectors(false);
      if(targeted(buttonPress?.dataset.spell)) {
        beginTarget(buttonPress.dataset.spell);
        if(ev.isTrusted!==false)buttonPress.setPointerCapture(ev.pointerId);
      } else if(buttonPress?.dataset.spell) {
        clearPreview();
        preview=buttonPress.dataset.spell;
      }
      if(preview?.id && (buttonPress?.dataset.spell===preview.id || ev.target===$("#field"))) {
        preview.pointer=ev.pointerId;
        if(ev.target===$("#field"))aimTarget(ev);
      }
    }
  });
  document.addEventListener("pointermove",ev=>{
    if(preview?.id && preview.pointer===ev.pointerId)aimTarget(ev);
  });
  document.addEventListener("pointerup",ev=>{
    if(!ev.isPrimary)return;
    const b=buttonPress;
    buttonPress=null;
    if(preview?.id && preview.pointer===ev.pointerId) {
      const placed=aimTarget(ev);
      if(!placed && !preview.onField && b?.contains(document.elementFromPoint(ev.clientX,ev.clientY))) {
        delete preview.pointer;
        delete preview.inside;
        return;
      }
      const {position,id}=preview;
      clearPreview();
      if(placed)issue({type:"skill",id,position});
      return;
    }
    clearPreview();
    if(targeted(b?.dataset.spell))return;
    if(b?.contains(document.elementFromPoint(ev.clientX,ev.clientY)))activate(b);
  });
  document.addEventListener("click",ev=>{
    if(!ev.detail)activate(ev.target.closest("button"));
  });
  function activate(b) {
    if(!b || b.disabled || b.dataset.id)return;
    const {action,tab,diff,key,group,spell,sector,manual,choose}=b.dataset;
    if(agent && !finished && (diff!==undefined || spell || tab || key || (action && !watcherAction(action))))return;
    if(page==="bindings" && !action)return desktop.button(b);
    if(!["attack","charge","raid","retreat"].includes(action))Sfx.play("tap");
    if(page==="assist" && !agent){
      const {remove,slot,assistGroup:groupId,assistPick}=b.dataset;
      if(remove)return changeAssist(...remove.split("-").map(Number),"");
      if(slot){
        const [i,j]=slot.split("-").map(Number);
        if(assistSlot?.i===i && assistSlot.j===j)return assistPanel(assistTab);
        const current=helper[assistTab][i].ids[j];
        if(current && assistTab==="buy")assistGroup=Sim.catalog[current].group;
        return assistPanel(assistTab,{i,j});
      }
      if(assistSlot && groupId){
        assistGroup=groupId;
        return assistPanel(assistTab,assistSlot);
      }
      if(assistSlot && assistPick)return changeAssist(assistSlot.i,assistSlot.j,assistPick);
    }
    if(b.dataset.mod)return toggleModifier(b,b.dataset.mod);
    if(page==="review" && !action)return BattleReview.select(b.dataset);
    if(sector)return jump(sector);
    if(manual)return guidePage(manual);
    if(choose){pair[picker]=choose;return compare();}
    if(b.dataset.picker!==undefined){picker=Number(b.dataset.picker);return codex();}
    if(targeted(spell))return beginTarget(spell);
    if(spell)return issue({type:"skill",id:spell});
    if(action)actions[action]();
    if(group)codex(group);
    if(tab)switchTab(tab);
    if(diff!==undefined && s?.variant!=="trial" && solo() && !started && live() && !showing()){
      if(difficultyButtons[diff]!==b || (!bot && difficulty===Number(diff)))return;
      bot=null;
      difficulty=Number(diff);
      localStorage.setItem("difficulty",diff);
      const used=s.usedModifiers;
      s=Sim.create({difficulty,...Sim.scenario(mapChoice)});
      if(used)s.usedModifiers=used;
      if(!usedMcp && enabledMods(modifiers))Sim.setModifiers(s,modifiers);
      window.Diagnostics?.start(s,side,mode);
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
    let hint=Sim.catalog[id].name+"　"+label;
    const sector=Sim.sectorAt(position), me=s.teams[side];
    if(!offscreen && !error && Sim.isTower(id) && Sim.canFortify(s,side,sector)) {
      const {kind,owner}=Sim.sectorStatus(s,side,sector);
      const contested=kind==="contested" || owner!==null && owner!==side;
      const n=Sim.outpostCount(s,side,sector)+me.queue.filter(q=>Sim.isTower(q.id) && Sim.sectorAt(q.position)===sector).length;
      hint+=me.outposts[sector]?" · 加固前哨":n<2?" · 前哨 "+(n+1)+"/3":contested?" · 清敌后成线":" · 完工成线";
      if(n>=2 && !me.paved[sector] && (sector===2 || sector===4))hint+=" · 成线永久解除敌军减速";
    }
    if($("#placement span").textContent!==hint)$("#placement span").textContent=hint;
  }
  function yieldHint(id) {
    if(!Sim.catalog[id].income)return "";
    const mine=id==="mine";
    const count=other=>s.units.reduce((v,u)=>v+(u.id===other && u.side===side && u.hp>0 && !(u.empUntil>s.time)?u.stacks||1:0),0)+s.teams[side].queue.filter(q=>q.id===other).length;
    const m=count("mine"),f=count("factory");
    const income=Sim.incomeOf(s,side,m+Number(mine),f+Number(!mine))-Sim.incomeOf(s,side,m,f);
    return " +"+income+"/秒"+(mine?"":" · 产速 +"+Math.round(100*(Sim.rateFor(f+1)-Sim.rateFor(f))*(s.attacker===side?Sim.SIEGE.production:1))+"%");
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
  $("#cards").addEventListener("wheel",ev=>{
    const box=$("#cards");
    if(box.scrollWidth>box.clientWidth){ev.preventDefault();box.scrollLeft+=ev.deltaX || ev.deltaY;}
  },{passive:false});
  $("#cards").addEventListener("pointerdown",ev=>{
    if(agent)return;
    if(desktop && ev.pointerType==="mouse" && ev.button!==0)return;
    const b=ev.target.closest("[data-id]");
    if(!b||hold||!ev.isPrimary)return;
    cancelBuild();
    cancelSelection();
    const unit=Sim.catalog[b.dataset.id];
    if(ev.isTrusted!==false)b.setPointerCapture(ev.pointerId);
    b.classList.add("pressed");
    hold={b,pointer:ev.pointerId,x:ev.clientX,offset:$("#cards").scrollLeft,start:ev.clientY,long:false,dragging:false,timer:setTimeout(()=>{
      hold.long=true;
      $("#info").innerHTML=unitInfo(unit,s);
      $("#info").hidden=false;
    },360)};
  });
  $("#cards").addEventListener("pointermove",ev=>{
    if(hold?.pointer!==ev.pointerId)return;
    const dx=ev.clientX-hold.x,dy=ev.clientY-hold.start,box=$("#cards");
    if(!hold.dragging && (hold.slide || (box.scrollWidth>box.clientWidth && Math.abs(dx)>7 && Math.abs(dx)>Math.abs(dy)))){
      hold.slide=true;
      clearTimeout(hold.timer);
      hold.b.classList.remove("pressed");
      $("#info").hidden=true;
      box.scrollLeft=hold.offset-dx;
      return;
    }
    if(Sim.catalog[hold.b.dataset.id].speed)return;
    if(Sim.catalog[hold.b.dataset.id].income) {
      if(hold.long)return;
      const inside=hold.b.contains(document.elementFromPoint(ev.clientX,ev.clientY));
      if(!inside) {
        clearTimeout(hold.timer);
        $("#info").textContent="松手取消建造";
      }
      hold.b.classList.toggle("pressed",inside);
      $("#info").hidden=inside;
      return;
    }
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
    const {b,long,dragging,slide}=hold;
    clearCard();
    if(slide)return;
    if(dragging)return place(ev);
    if(!long && b.contains(document.elementFromPoint(ev.clientX,ev.clientY))){
      const d=Sim.catalog[b.dataset.id];
      if(d.speed || d.income)issue({type:"buy",id:d.id});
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
    const state=group.some(u=>u.retreating)?"撤退中":group.some(u=>u.raidWait)?"等待护航":group.some(u=>u.ramming)?"突击中":group.every(u=>u.followUid)?"跟随坦克":group.some(u=>u.counterUid)?"反击中":group.every(u=>u.post!==undefined)?
      (group.some(u=>u.moving)?"前往防线":"前线驻防"):"";
    let label=unit?unit.name+" ×"+n+" · "+(state?state+" · ":"")+"侦察 "+unit.sight:"已选 "+n+" · 点敌集火";
    if(unit?.chargeSeconds){
      const percent=Math.round(100*group.reduce((sum,u)=>sum+(u.capacitor||0),0)/n);
      label+=trAssist(n>1?" · 平均电量 ":" · 电量 ",n>1?" · Avg charge ":" · Charge ")+percent+"%";
    }
    if(unit?.droneCap){
      const docked=group.reduce((sum,u)=>sum+u.drones,0);
      const flying=group.reduce((sum,u)=>sum+u.inFlight,0);
      const lost=n*unit.droneCap-docked-flying;
      label=unit.name+" ×"+n+" · 在舱 "+docked+" · 出动 "+flying+(lost?" · 补造 "+lost:"");
    }
    $("#squad span").textContent=!n?(desktop?"左键框选 · Ctrl 点选增减":"从左上向右下拖框选择部队"):
      squad.move?(desktop?"右键指定驻守位置":"横滑看战场 · 点地面驻守"):label;
    $("#delay").hidden=!group.some(u=>!Sim.catalog[u.id].flyby && !Sim.catalog[u.id].rammer);
    $("#unload").hidden=!group.some(u=>u.id==="apc" && !u.empty);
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
    const sector=Sim.sectorAt(u.slot);
    const suffix=u.line?" · "+fallbackName(u.line)+"固定塔":u.level>0?" · "+u.level+" 级 ×"+u.stacks:
      u.outpost?" · 前哨防线":Sim.isTower(u.id) && Sim.canFortify(s,side,sector)?
      (Sim.sectorStatus(s,side,sector).kind==="contested"?" · 交火区":" · 前哨 "+Sim.outpostCount(s,side,sector)+"/3"):"";
    const power=u.airPower?" · 地 ×"+u.power+" / 空 ×"+u.airPower:u.line?" · 火力 ×"+u.power:"";
    $("#inspect strong").textContent=d.name+suffix+power+(count>1?" · "+label:"");
    const speed=u.id==="factory" && u.rateBonus?"　产速 +"+Math.round(100*u.rateBonus)+"%":"";
    $("#inspect small").textContent="耐久 "+Math.ceil(u.hp)+"/"+u.maxHp+(speed||"　侦察 "+Sim.sight(u))+
      (u.empUntil>s.time?"　瘫痪中":u.stoppedUntil>s.time?"　冻结中":(u.id==="interceptor" || d.blockBurst)?"　拦截 ×"+(u.blocks||0)+"　"+Math.ceil(u.cooldown)+"s":d.income?"　+"+(u.income??d.income)+" 金/秒":d.suicide?"　自爆半径 "+d.splash:d.range?"　射程 "+(u.groundRange?weaponRange(u):u.range??weaponRange(d)):"");
    if(u.openingRange)$("#inspect small").textContent+=trAssist(" · 主动射程 "," · Opening range ")+u.openingRange;
    $("#inspect .gold").hidden=!!u.line;
    $("#inspect .gold").textContent="拆除 +"+Sim.refund(u);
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
  function mouseSelect(x,y,box,add) {
    const u=box?null:Renderer.pickUnit(s,side,x,y,false);
    if(!box && !u) {
      if(add)return;
      if(squad?.ids.length)return releaseSquad(x,y);
      clearSquad();
      return inspect(x,y);
    }
    const ids=Sim.groupIds(s,side,box?Renderer.inBox(s,side,box):[u.uid]);
    const chosen=new Set(add?squad?.ids:[]);
    const remove=!box && add && chosen.has(u.uid);
    for(const id of ids) {
      if(remove)chosen.delete(id);
      else chosen.add(id);
    }
    cancelSelection();
    if(!chosen.size)return;
    tracking=null;
    squad={ids:[...chosen],box:null,move:false};
    squadHud();
  }
  // Decide what a drag owns at finger-down. Crossing a card, a building or
  // the starting point cannot turn a pan back into a tap or placement.
  const field=$("#field");
  field.onpointerdown=ev=>{
    if(!ev.isPrimary || !live() || showing())return;
    const mouse=desktop && ev.pointerType==="mouse";
    if(mouse && ev.button===2 && (preview || plan)){
      cancelBuild();cancelSelection();return;
    }
    if(ev.isTrusted!==false)field.setPointerCapture(ev.pointerId);
    if(preview?.id)return;
    if(!$("#skills").hidden)showSkills(false);
    const x=ev.clientX,y=ev.clientY;
    const ghost=plan && plan.position!==null && Renderer.hitSite(plan.id,plan.position,x,y);
    const mode=agent?"pan":ghost?"site":mouse && !plan?(ev.button===0?"mouseBox":"pan"):squad && !squad.ids.length?"box":"pan";
    gesture={id:ev.pointerId,mode,x,y,last:x,moved:false,mouse,button:ev.button,add:ev.ctrlKey};
    if(ghost)plan.offset=plan.position-Renderer.worldAt(x);
  };
  function moveGesture(ev) {
    const g=gesture;
    if(!g && desktop && ev.pointerType==="mouse" && !ev.buttons) {
      if(preview?.id)aimTarget(ev);
      else if(plan && !plan.dragging)aim(ev);
      return;
    }
    if(!g || g.id!==ev.pointerId)return;
    const x=ev.clientX,y=ev.clientY;
    if(!g.moved) {
      if(Math.hypot(x-g.x,y-g.y)<6)return;
      g.moved=true;
      lastTap=null;
      tracking=null;
      if(selected!==null)cancelSelection();
    }
    if(g.mode==="box" || g.mode==="mouseBox") {
      if(g.mode==="mouseBox" && !squad)squad={ids:[],box:null,move:false};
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
    const {moved,mode,mouse,button,add}=gesture;
    gesture=null;
    if(agent)return;
    if(moved && mode==="pan")return;
    const x=ev.clientX,y=ev.clientY;
    if(plan)return place(ev);
    if(mouse && mode==="mouseBox")return mouseSelect(x,y,moved?squad?.box:null,add);
    if(mouse && button!==0) {
      if(button===2 && squad?.ids.length)return releaseSquad(x,y);
      return cancelSelection();
    }
    if(squad)return releaseSquad(x,y);
    if(moved || mode!=="pan")return;
    inspect(x,y);
  };

  function panDesktop(dx) {
    tracking=null;
    Renderer.drag(dx);
    if(plan)placementHint();
  }
  function shortcut(key) {
    if(agent && !watcherAction(key))return;
    if(lesson && (key==="lessonPrev" || key==="lessonNext"))return actions[key]();
    if(key==="bindings")return actions.bindings();
    if(key==="settings")return settings();
    if(key==="connect")return connect();
    if(!live() || showing() || hold || gesture)return;
    const [kind,value]=key.split(".");
    if(kind==="panLeft" || kind==="panRight")return panDesktop((kind==="panLeft"?1:-1)*innerWidth*.1);
    if(kind==="tab")return switchTab(value);
    if(kind==="jump")return jump(value);
    if(kind==="slot") {
      if(!$("#skills").hidden) {
        const spell=all("[data-spell]")[value];
        if(spell)shortcut("spell."+spell.dataset.spell);
      } else {
        const card=all(".card")[value];
        if(card){card.scrollIntoView?.({block:"nearest",inline:"nearest"});shortcut("buy."+card.dataset.id);}
      }
      return;
    }
    if(kind==="buy") {
      const d=Sim.catalog[value];
      if(!d)return;
      cancelBuild();
      if(d.speed || d.income)return issue({type:"buy",id:d.id});
      if($("#skills").hidden===false || !$('.card[data-id="'+value+'"]'))switchTab(d.group);
      cancelSelection();
      return beginBuild($('.card[data-id="'+value+'"]'),false);
    }
    if(kind==="spell") {
      if($("#skills").hidden)actions.skills();
      clearPreview();
      if(targeted(value))return beginTarget(value);
      return issue({type:"skill",id:value});
    }
    if(key==="cycleBuilding" && selected===null || key==="track" && $("#tracking").hidden)return;
    actions[key]?.();
  }
  desktop?.install({state:()=>({page,inGame:!!s,solo:solo()}),run:shortcut,back:goBack,pan:panDesktop,
    ip:key=>activate({dataset:{key}})});
  if(desktop)$("#ready .hint small").textContent="滚轮或右键拖动平移 · 左键框选 · Ctrl 点选增减编队";

  let uiTick=-1, loggedMinute=-1;
  // Only the simulator has both armies. Keep the diagnostic log independent
  // of the HUD toggle and exclude device, network and player information.
  function logMatch() {
    const minute=Math.floor(s.time/60);
    if(loggedMinute===minute && s.winner===null)return;
    loggedMinute=minute;
    const teams=Sim.economySnapshot(s).map(({income,rate},i)=>({
      income,rate,army:Sim.armyCount(s,i),line:s.teams[i].line,hp:s.teams[i].hp
    }));
    console.info("[NF] "+JSON.stringify({time:Math.floor(s.time),teams,winner:s.winner}));
  }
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
    if(window.RangeLab?.active)return RangeLab.frame(dt,timestamp);
    if(paused || finished)return;
    if(lesson){
      if(!lesson.roster)lesson.paint(lesson.index,Math.max(0,timestamp-lesson.start)/1000);
      return;
    }
    animation+=dt*(s?speed:1);
    const awaitingHost=mode==="joining" || mode==="guest" ||
      (mode==="guestLobby" && (lobby.pending!==null || lobby.ready.every(Boolean)));
    if(awaitingHost && timestamp-lastReceive>7500)return disconnect("等待房主响应超时");
    if(s && started) {
      if(side===0) {
        if(bot)CustomAI.tick(s,bot,()=>toast(trAssist("服务中断，已切换离线模型","Service lost · offline model active"),4000));
        Sim.step(s,dt*speed);
        if(agent && agent.handles.size)agent.setView(s);
        window.Diagnostics?.update(s);
        logMatch();
      }
      runAssist();
      if(!s)return;
      airSupport();
      if(tracking!==null) {
        const jet=s.units.find(u=>u.uid===tracking);
        if(!jet || jet.returning)tracking=null;
        else Renderer.center((side?Sim.WIDTH-jet.x:jet.x)+102);
      }
      if(mode==="host" && (timestamp-lastSend>=62 || s.winner!==null)) {
        sendState();
        if(!s)return;
      }
      const tick=Math.floor(s.time*10);
      if(tick!==uiTick){
        hud();uiTick=tick;
        if(preview?.id && preview.inside!==false)targetHint();
      }
      for(const e of s.events){
        if(e.seq<=lastSeq)continue;
        lastSeq=e.seq;
        if(!Sim.eventVisible(s,side,e))continue;
        if(e.type==="outpost" && e.side===side)toast("前哨防线建成"+(e.paved?" · 此段敌军不再减速":""),2500);
        if(e.type==="supply") {
          const b=s.teams[e.side].combatSupply;
          const reserve=b?.kind===e.kind && b.standby?" · "+fallbackName(b.line)+"预设塔"+(e.kind==="assault"?"命中":"遇袭")+"时启用":"";
          toast((e.side===side?"我方":"敌方")+"夺取 · "+Tactics.supplies[e.kind].name+reserve,2400);
          Sfx.play("supply");
        }
        if(e.type==="shot" || e.type==="hit" || e.type==="death")Sfx.combat(e,Sim.catalog[e.id]);
        if(e.type==="spawn" && e.side===side)Sfx.play("spawn");
      }
      if(s.time>=Sim.OVERTIME && s.time-dt*speed<Sim.OVERTIME)toast("决战 · 火力增强，越过中线的地面部队获得减伤",3000);
      if(s.winner!==null) {hud();results();}
    }
    scrollPlacement(dt);
    Renderer.frame(s,side,animation,selected,plan,squad,preview);
  }
  let availableVersion="",updateSize=0;
  const mb=n=>(n/1048576).toFixed(2)+" MB";
  function downloadUpdate(){
    if(Updates.platform==="html"){dismiss();return Updates.download(availableVersion);}
    const title="Nightfront · v"+availableVersion;
    const back=option("back",trAssist("返回","Back"));
    const start=Date.now();
    modal("updating",title,'<p id="updateStatus"></p><progress id="updateBar" style="width:90%;accent-color:#ffcf6b" max="100"></progress>'+
      row(option("back",trAssist("取消下载","Cancel download"))),false);
    function render(status,bytes=0,total=0){
      if(page!=="updating")return;
      if(status==="download" || status==="verify"){
        const bar=$("#updateBar");
        if(!bar)return;
        if(total)bar.value=100*bytes/total;
        $("#updateStatus").textContent=status==="verify"?trAssist("正在校验更新包…","Verifying package…"):
          !bytes?trAssist("正在连接 GitHub…","Connecting to GitHub…"):
          mb(bytes)+(total?" / "+mb(total)+" · "+Math.floor(100*bytes/total)+"%":"")+
          " · "+mb(bytes*1000/Math.max(100,Date.now()-start))+"/s";
        return;
      }
      const install=["ready","permission","installer"].includes(status);
      const messages={
        ready:trAssist("校验通过。请在系统安装界面确认更新。","Verified. Confirm the update in the system installer."),
        permission:trAssist("请允许夜幕战线安装应用，再返回游戏。","Allow installs from Nightfront, then return here."),
        installer:trAssist("无法启动系统安装器，请检查安装权限。","Could not open installer. Check installation permissions."),
        staged:trAssist("新版已就绪。关闭启动窗口后，用原启动程序重新打开游戏。","Update ready. Close the server and restart with the same launcher."),
        invalid:trAssist("更新包校验失败，已停止安装。","Verification failed. Installation stopped."),
        failed:trAssist("下载失败，请检查网络和可用空间后重试。","Download failed. Check your connection and free space.")
      };
      modal("updating",title,"<p>"+(messages[status]||messages.failed)+"</p>"+
        (status==="staged"?row(back):row(back,install?option("installUpdate",trAssist("确认安装","Install"),true):
          option("downloadUpdate",trAssist("重新下载","Retry"),true))),false);
    }
    render("download",0,updateSize);
    Updates.download(availableVersion,render);
  }
  window.Updates?.check($("#buildVersion").textContent.slice(1),(version,size)=>{
    if(mode!=="home" || s || showing() || suspended || window.RangeLab?.active)return;
    availableVersion=version;
    updateSize=size;
    const detail=(size?mb(size)+" · ":"")+(Updates.platform==="apk"?
      trAssist("游戏内下载并校验，安装需系统确认。","Download and verify here, then confirm with Android."):
      Updates.platform==="html"?trAssist("下载后打开新版 HTML 即可游玩。","Open the downloaded HTML to play."):
      trAssist("游戏内下载并校验，重启启动程序后生效。","Download and verify here. Restart the launcher to apply."));
    modal("update",Locale.english?"Nightfront v"+version+" available":"发现新版本 v"+version,
      "<p>"+detail+"</p>"+row(option("later","稍后再说"),option("downloadUpdate","立即更新",true)));
  });
  requestAnimationFrame(loop);
})();
