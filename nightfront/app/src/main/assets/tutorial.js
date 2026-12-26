// A self-contained rehearsal stage. Each scene is a function of its local
// clock, so paging and replaying never advance a match or issue an order.
(() => {
  "use strict";
  const steps=[
    {title:"横滑查看战场", action:"按住战场向左滑，镜头就会向敌方移动。反向滑动可以回看我方基地。",
      tip:"点「战区」可直接跳转。双击空地或点时钟切换缩放。", scene:camera},
    {title:"点建矿场和工厂", action:"在「建筑」里先点矿场提高收入，再点工厂加快生产。两者都会自动建在后方。",
      tip:"同级自动合并。只剩基地仍有每秒 12 金和 1 倍产速，所有兵种都能造。", scene:industry},
    {title:"组建第一支部队", action:"点「步兵」里的步枪兵，再到「坦克」点主战坦克。生产完毕后，他们会自动前往前线驻防。",
      tip:"步枪班 5 人只占 1 个名额。长按卡片可看伤害、冷却和克制关系。", scene:train},
    {title:"拖出一条防线", action:"按住炮塔卡，拖到绿色区域松手。清空同区敌军，守住至少 3 座武装塔，就能形成前哨防线。",
      tip:"慎选己方前、后空地。成线后敌军在这一段永久免除探索减速。", scene:build},
    {title:"守军协同迎击", action:"让部队留在防区。守军或建筑挨打时，同区守军会一同迎击，优先打最近的攻击者。",
      tip:"遇到挡路的近敌会先开火，威胁消失后自动回防。", scene:defend},
    {title:"框选与调兵", action:"点「选择」，从左上拖到右下框住部队。再点地面，选中的编队就会过去驻守。",
      tip:"点敌人可集火，点「进攻」可推进。点「取消选择」退出框选。", scene:select},
    {title:"争夺空投补给", action:"点补给提示找到落点，派地面部队到箱子旁。等占领进度走满，就能拿到资源或战斗加成。",
      tip:"双方地面部队同时在场会争夺。空军可以加速占领，不能单独领取。", scene:supply},
    {title:"坦克掩护冲锋", action:"点「主力出击」，自爆队跟在坦克后方。等主战坦克向固定塔开火，出现「掩护」时再点「自爆冲锋」。",
      tip:"掩护只持续 "+Sim.ESCORT.seconds+" 秒。自爆队离坦克太远，就会失去减伤。", scene:charge},
    {title:"探索敌方空地", action:"攻破一线后，派作战部队留在敌方空地。推进到 60% 且驻留计时完成，才能解除这段限速。",
      tip:"两项独立记录。进二线要驻留 45 秒，进三线要 30 秒。撤退不受限速。", scene:scout},
    {title:"拖放前线技能", action:"点「技能」，把「抢修」拖到最前线受损的友军上，松手锁定。选中的目标会连续回血 5 秒。",
      tip:"所有技能共用能量。铁幕吸收伤害，磁暴能瘫痪敌方装甲和建筑。", scene:repair},
    {title:"掠袭机分批出击", action:"先点「主力出击」。等「掠袭出击」亮起建议提示再点，战斗机先接触防空，轰炸机跟进投弹。",
      tip:"提示只供参考，随时可以起飞。再次点掠袭只派待命战机，已出击的飞机继续往返。", scene:sortie},
    {title:"神风突击机俯冲", action:"点「掠袭出击」时神风突击机留守，点「自爆冲锋」才起飞。边扫射边俯冲，优先撞非掠袭敌机，其次撞地面目标。",
      tip:"撞中目标时爆炸威力为 100%，被击落则原地爆炸，威力为 50%。机炮能打战斗机和轰炸机，撞击和爆炸伤不到它们。", scene:kamikaze},
    {title:"撤退与召回", action:"正面打不过就点「全军撤退」。部队撤到最前方仍在的防线，掠袭战机返回基地待命。",
      tip:"交火区不能接应新撤退命令。所有防线失守后，部队撤回基地。", scene:retreat},
    {title:"突破最后防线", action:"用地面部队配合远程火力，逐道清掉守塔。敌方基地失去保护后，集中火力摧毁它。",
      tip:"结算后可在「战后复盘」查看双方经济曲线、各兵种输出和战损。", scene:victory},
  ];
  // The roster is a complete purchase example. The stage isolates its
  // decisive exchange instead of stacking dozens of silhouettes on a phone.
  const assistStart=steps.length;
  steps.push(
    {title:"开启战场托管", action:"点生产队列旁的「托管」，选「自动下单」或「自动技能」，点「已关闭」开启。两项可分别设置。",
      tip:"配置会保留，每局要重新开启。自动下单默认最多用 110 格，留 10 格手动下单。", scene:assistSetup},
    {title:"给建造留 300 金", action:"首行设 850 金，依次选天启和空中堡垒。手上有 1000 金时，买天启花 550，剩下 450，买不了堡垒。",
      tip:"下轮金够时，天启若还在冷却，就跳过它直接买空中堡垒。", scene:assistOrders},
    {title:"跳过不可用的技能", action:"先放铁幕，3 秒后再试抢修。若前线没有伤员，跳过抢修，继续检查下一项。",
      tip:"每行先查能量阈值。技能冷却时跳过，不扣能量，也不用多等 3 秒。", scene:assistSkills}
  );
  const tacticsStart=steps.length;
  const formations=[
    {title:"步坦空协同", scene:combinedArms,
      order:"tank gunship drone flak rocket heavy rocket tank smg",
      action:"对面堆防空时，先让主战坦克顶住地面火力。火箭兵跟进拆防空车，再让炮艇机压制剩下的步兵。",
      tip:"怕炮兵纵队。别让全队挤在坦克背后，分批推进能少吃一轮炮火。",
      cues:["主战坦克先接敌","火箭兵集火防空车","防空减弱，炮艇机跟进"]},
    {title:"机动防空", scene:airScreen,
      order:"bastion fighter flak rocket tank heli flak rifle",
      action:"看到敌机反复掠袭，用防空巡舰远射，两辆防空车错开站位。飞机冲过第一辆，第二辆还能继续扫射。",
      tip:"怕步坦空协同。防空车对地射程短，敌方坦克压上来就补反装甲火力。",
      cues:["巡舰先打三连发","两处防空接力开火","留主战坦克守住地面"]},
    {title:"连续掠袭", scene:airRaid,
      order:"fighter bomber drone rifle fighter bomber fighter fighter",
      action:"战斗机先截击空中堡垒，轰炸机分批掠过地面目标。留一班步枪兵抢补给，别把钱全投在天上。",
      tip:"怕机动防空。发现成排防空车就撤回飞机，换坦克开路。",
      cues:["战斗机先争制空","轰炸机接力投弹","步枪兵跟进抢补给"]},
    {title:"空地反装甲", scene:armorTrap,
      order:"fortress bomber hunter rocket hunter bomber",
      action:"重坦扎堆时，反坦克枪兵从远处打头车，轰炸机沿车列投弹。空中堡垒用主炮轰地面，副炮警戒空中。",
      tip:"怕连续掠袭。敌方战斗机多时，先补防空车，再造第二架轰炸机。",
      cues:["反坦克枪兵先打头车","沿着车列铺开航弹","堡垒主炮继续对地开火"]},
    {title:"重装突破", scene:breakthrough,
      order:"apocalypse behemoth tank lancer smg",
      action:"天启和重坦克顶住第一轮炮火，主战坦克跟上。导弹战车打穿护卫，前排靠近后直射炮组。",
      tip:"怕空地反装甲。留出防空预算，别为了等第二辆天启让队列空转。",
      cues:["重甲顶住第一轮炮击","导弹战车支援前排","拉近距离，双炮压制"]},
    {title:"炮兵纵队", scene:barrage,
      order:"volley howitzer mortarCrew hunter heavy tank flak",
      action:"让主战坦克挡住前锋，机枪兵守炮组。火箭炮车和榴弹炮从后排覆盖扎堆的步兵与车辆。",
      tip:"也可让鼠式顶在前排。打密集队形配榴弹炮或火箭炮车，专打装甲配坦克杀手。",
      cues:["主战坦克挡住前锋","火箭炮车五连发","榴弹炮覆盖后排"]}
  ];
  for(const [i,step] of formations.entries()){
    step.ids=step.order.split(" ");
    step.enemy=formations[(i+1)%formations.length].title;
    steps.push(step);
  }
  const teal="#72ffdb", gold="#ffd273", white="#f1f9ff", red="#ff937e";
  const tr=globalThis.Locale?.text || (s=>s);
  const ground=232, controls=301, tau=Math.PI*2;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const phase=(t,start,end)=>clamp((t-start)/(end-start));
  const ease=k=>k*k*(3-2*k);
  const mix=(a,b,p)=>a+(b-a)*p;
  function rect(c,x,y,w,h,fill,border) {
    c.fillStyle=fill;c.fillRect(x,y,w,h);
    if(border){c.lineWidth=2;c.strokeStyle=border;c.strokeRect(x,y,w,h);}
  }
  function line(c,x,y,X,Y,ink,width=2) {
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=ink;c.lineWidth=width;c.stroke();
  }
  function label(c,text,x,y,ink=white,size=23,width=2*Math.min(x,600-x)-10) {
    c.fillStyle=ink;c.textAlign="center";c.textBaseline="middle";
    c.font="bold "+size+"px system-ui, sans-serif";c.fillText(tr(text),x,y,Math.max(40,width));
  }
  function chip(c,text,x,y,ink=teal) {
    text=tr(text);
    const w=24+[...text].reduce((n,k)=>n+(k.charCodeAt(0)>127?22:13),0);
    rect(c,x-w/2,y-18,w,36,"#061728eb");
    label(c,text,x,y,ink,21);
  }
  function button(c,name,x,focus=false,w=152) {
    rect(c,x-w/2,controls-30,w,60,focus?gold:"#102740",focus?"#ffeab2":"#6584a0");
    label(c,name,x,controls,focus?"#171c26":white,24,w-14);
  }
  function unit(c,t,id,x,width,side=0,move=false,y=ground,flash=0) {
    c.save();c.translate(x,y);
    Art.draw(c,id,side,width,t,move,flash);
    c.restore();
  }
  function health(c,x,y,ratio,ink=teal,w=72) {
    rect(c,x-w/2-2,y-2,w+4,11,"#05131f");
    rect(c,x-w/2,y,w*clamp(ratio),7,ink);
  }
  function touch(c,x,y,t) {
    // The bright dot is the actual contact point, above the fingertip.
    c.save();c.translate(x,y);
    const r=(t*1.8)%1;
    c.beginPath();c.arc(0,0,15+r*17,0,tau);
    c.strokeStyle="rgba(255,235,166,"+(1-r)+")";c.lineWidth=4;c.stroke();
    Scenery.disk(c,0,0,13,"#ffc556");Scenery.disk(c,0,0,7,white);
    c.rotate(-.33);c.scale(.9,.9);
    c.beginPath();c.moveTo(-7,27);c.lineTo(-7,1);
    c.bezierCurveTo(-7,-9,7,-9,7,1);c.lineTo(7,16);
    c.bezierCurveTo(12,12,17,15,18,18);c.bezierCurveTo(24,16,28,19,28,22);
    c.bezierCurveTo(36,20,39,27,36,37);c.lineTo(30,55);c.lineTo(1,55);
    c.lineTo(-24,29);c.bezierCurveTo(-28,22,-21,17,-16,21);c.closePath();
    c.fillStyle=white;c.fill();c.strokeStyle="#12314e";c.lineWidth=2.5;c.stroke();c.restore();
  }
  function drag(c,t,a,b,x,y,X,Y) {
    if(t<a-.23 || t>b+.2)return;
    const p=ease(phase(t,a,b));
    c.save();c.setLineDash([9,8]);line(c,x,y,X,Y,"#fff1b4bf",3);c.restore();
    touch(c,mix(x,X,p),mix(y,Y,p),t);
  }
  function blast(c,x,y,age,size) {
    if(age<0 || age>.75)return;
    const p=age/.75;
    c.save();c.globalAlpha=1-p;
    Scenery.glow(c,x,y,size,"#ff9329");
    for(let i=0;i<15;i++) {
      const a=i*2.4,r=size*Math.sqrt(p)*(.3+(i%5)/6);
      Scenery.disk(c,x+Math.cos(a)*r,y+Math.sin(a)*r-20*p,2+size*.26*(1-p),i%2?gold:"#ff6c26");
    }
    c.restore();
  }
  function shot(c,x,y,X,Y,age) {
    const p=phase(age,0,.34);
    if(p>0 && p<1) {
      const q=Math.max(0,p-.28);
      line(c,mix(x,X,q),mix(y,Y,q),mix(x,X,p),mix(y,Y,p),gold,5);
    }
    blast(c,X,Y,age-.34,38);
  }
  function camera(c,t) {
    const dx=365*ease(phase(t,.8,2.65));
    unit(c,t,"base",119-dx,166);
    unit(c,t,"tower",292-dx,84);
    unit(c,t,"tank",460-dx,126);
    unit(c,t,"heli",641-dx,133,0,false,151+4*Math.sin(t*4));
    unit(c,t,"cannon",850-dx,122,1);
    chip(c,"我方",110-dx,53);
    chip(c,"敌方",850-dx,116,red);
    label(c,"向左滑动，查看右侧战场",300,controls,gold);
    drag(c,t,.8,2.65,490,103,125,103);
  }
  function industry(c,t) {
    const m=t>1.3?1:0,f=t>3.6?1:0;
    unit(c,t,"base",103,161);
    if(m)unit(c,t,"mine",295,137);
    if(f)unit(c,t,"factory",472,139);
    chip(c,"+"+Sim.incomeFor(m,f)+" 金/秒",105,41,gold);
    chip(c,"产速 ×"+Number(Sim.rateFor(f).toFixed(2)),487,41);
    button(c,"矿场",208,t<1.35);button(c,"工厂",392,t>=1.35 && !f);
    if(t>.37 && t<1.2)touch(c,239,controls+3,t);
    if(t>2.58 && t<3.45)touch(c,422,controls+3,t);
    if(m)chip(c,"+"+Sim.catalog.mine.income,297,106-Math.sin(t*3)*4,gold);
  }
  function assistSetup(c,t) {
    const panel=t>=1 && t<4.7,on=t>=2.25;
    unit(c,t,"factory",120,134);
    unit(c,t,"tank",274+ease(phase(t,4.7,6))*96,132,0,t>=4.7);
    unit(c,t,"tower",503,84);
    if(!panel){
      chip(c,"生产队列",300,47);
      button(c,on?"托管中":"托管",300,true,188);
      if(t>.3 && t<1)touch(c,329,controls,t);
      return;
    }
    rect(c,27,20,546,210,"#081832fa","#6182a4");
    for(const [i,text] of ["自动下单","自动技能",on?"已开启":"已关闭"].entries()){
      const active=i===0 || i===2 && on;
      rect(c,46+i*174,42,158,53,active?gold:"#17314b");
      label(c,text,125+i*174,68,active?"#101b2b":white,22,146);
    }
    label(c,"01",75,149,teal);
    for(const [i,text] of ["850","天启坦克","空中堡垒","＋"].entries()){
      rect(c,102+i*113,121,106,58,"#132d46","#5883a4");
      label(c,text,155+i*113,150,i?white:gold,20,98);
    }
    label(c,on?"独立开关":"开启下单",300,205,teal,20);
    button(c,"返回战场",300,true,230);
    if(t>1.6 && t<2.55)touch(c,481,72,t);
    if(t>3.9)touch(c,328,controls,t);
  }
  function assistOrders(c,t) {
    const tank=Sim.catalog.apocalypse,ship=Sim.catalog.fortress;
    const bought=t>=1.6,blocked=t>=3.2,retry=t>=4.7;
    const funds=retry?850-(t>5.4?ship.cost:0):1000-(bought?tank.cost:0);
    chip(c,"首行阈值",112,42);label(c,String(tank.cost+300),219,42,gold,25);
    chip(c,"保留 300 金",444,42,gold);
    for(const [i,id] of ["apocalypse","fortress"].entries()){
      const x=162+276*i,active=i?bought:!bought;
      rect(c,x-118,82,236,149,active?"#1f3852e6":"#0d213adc",active?gold:"#537295");
      unit(c,t,id,x,147,0,false,i?170+5*Math.sin(3*t):170);
      label(c,Sim.catalog[id].name,x-28,204,white,21,145);
      label(c,"−"+(i?ship:tank).cost,x+88,204,gold,19,58);
    }
    label(c,"→",300,151,gold,34);
    label(c,String(funds),115,controls,gold,36);
    button(c,t>5.4?"下单成功":retry?"跳过冷却":blocked?"金币不足":bought?"下单成功":"自动下单",363,!blocked||retry,288);
    if(t>.8 && t<1.6)touch(c,182,169,t);
    if(t>2.4 && t<3.2)touch(c,445,169,t);
    if(t>=4.7)touch(c,445,169,t);
  }
  function assistSkills(c,t) {
    const cast=t>=1,failed=t>=4,retry=t>=5;
    unit(c,t,"tank",252,146);
    unit(c,t,"flak",400,122);
    for(const x of [252,400])health(c,x-36,120,1);
    if(cast){
      c.save();c.translate(322,ground);c.scale(1,.92+.05*Math.sin(4*t));c.fillStyle="#6dd5ff21";c.strokeStyle=teal;c.lineWidth=4;
      c.beginPath();c.arc(0,0,158,Math.PI,2*Math.PI);c.fill();c.stroke();c.restore();
    }
    chip(c,failed?"没有伤员":cast?"等待 3 秒":"前线完好",300,39,failed?red:teal);
    button(c,"铁幕",135,!cast,190);
    button(c,retry?"速射":"抢修",465,cast,190);
    label(c,retry?"→":failed?"×":cast?Math.ceil(4-t)+"s":"→",300,controls,failed?red:gold,31);
    if(t>.25 && t<1.1)touch(c,160,controls,t);
    if(t>3.4 && t<4.4 || retry)touch(c,485,controls,t);
  }
  function train(c,t) {
    const p=ease(phase(t,1.2,4.8)),q=ease(phase(t,3.2,5.4));
    unit(c,t,"tower",523,79);
    if(t>1.1)for(let i=0;i<5;i++)unit(c,t+i,"rifle",30+i*39+p*128,46,0,p<1);
    if(t>3.1)unit(c,t,"tank",66+q*327,116,0,q<1);
    chip(c,t<1.1?"生产队列":t<3.1?"步枪兵 ×5":"混编驻防",300,44);
    button(c,"步枪兵",208,t<1.1);button(c,"主战坦克",392,t>=1.1 && t<3.1);
    if(t>.24 && t<1.1)touch(c,245,controls,t);
    if(t>2 && t<3.1)touch(c,432,controls,t);
  }
  function build(c,t) {
    const p=ease(phase(t,.85,2.8)),done=t>=3.3;
    rect(c,26,146,548,86,"#52f5d025",teal);
    unit(c,t,"tower",113,90);unit(c,t,"sam",259,112);
    if(p>0) {
      c.save();c.globalAlpha=done?1:.64;
      unit(c,t,"cannon",mix(225,448,p),125);c.restore();
      if(!done)health(c,448,136,phase(t,2.8,3.3));
    }
    chip(c,done?"3 / 3   前哨防线建成":"空地   2 / 3",300,42,done?teal:gold);
    button(c,"重炮塔",225,!done);label(c,"拖到绿区",409,controls,teal);
    drag(c,t,.85,2.8,225,controls,448,172);
    if(done)line(c,26,ground,574,ground,teal,5);
  }
  function defend(c,t) {
    const p=ease(phase(t,1.1,2.8))-ease(phase(t,4,5.5));
    unit(c,t,"bunker",210,109);
    unit(c,t,"tank",78+p*257,118,0,p>0 && p<1);
    for(let i=0;i<3;i++)unit(c,t+i,"rifle",133+i*32+p*103,39,0,p>0 && p<1);
    if(t<3.63)unit(c,t,"scout",523,100,1);
    shot(c,483,196,220,199,t-.5);
    shot(c,390,200,506,206,t-2.91);
    blast(c,513,198,t-3.53,81);
    chip(c,t<.9?"驻防中":t<3.9?"同区迎击":"返回阵地",300,44,t<.9 || t>3.9?teal:gold);
    label(c,"守军自动支援，无需单独下令",300,controls,white);
  }
  function select(c,t) {
    const p=ease(phase(t,1.32,2.78)),q=ease(phase(t,3.8,5.3));
    unit(c,t,"tower",62,75);
    for(let i=0;i<2;i++) {
      const x=182+i*79+q*252;
      unit(c,t+i,"rifle",x,59,0,q>0 && q<1);
      if(p===1)line(c,x-24,ground+3,x+24,ground+3,teal,5);
    }
    if(p>0 && p<1)rect(c,118,117,196*p,123*p,"#66fede33",teal);
    if(p===1)chip(c,q===1?"已驻守":"已选中",221+q*252,117);
    if(t>3.13) {
      line(c,483,236,483,172,teal,3);
      rect(c,483,172,24,16,teal);
    }
    button(c,t<.83 || t>3.7?"选择":"取消选择",492,t<.83);
    label(c,t<.83?"开启选择":p<1?"拖框选中":"点地面移动",196,controls,teal);
    if(t>.23 && t<.83)touch(c,522,controls,t);
    drag(c,t,1.32,2.78,118,117,314,240);
    if(t>3.05 && t<3.89)touch(c,483,219,t);
  }
  function supply(c,t) {
    const p=phase(t,.1,2.2), q=ease(phase(t,1,3.45)), capture=phase(t,2.92,4.52);
    const y=mix(5,ground-21,p);
    if(p<1) {
      c.beginPath();c.arc(408,y-51,46,Math.PI,tau);c.closePath();c.fillStyle=gold;c.fill();
      for(const dx of [-45,-16,16,45])line(c,408+dx,y-51,408,y,"#e7f6ff");
    }
    if(capture<1) {
      rect(c,382,y-18,52,36,"#604222",gold);
      rect(c,403,y-17,10,34,gold);line(c,384,y,432,y,gold,6);
      if(p===1)health(c,412,136,capture,gold,100);
    }
    for(let i=0;i<3;i++)unit(c,t+i,"rifle",34+i*51+q*226,52,0,q>0 && q<1);
    if(capture===1)chip(c,"我方增伤 "+Tactics.FIELD_BONUS+"%",355,121);
    button(c,"强攻弹药",146,t<1.1,192);
    label(c,capture===1?"已领取":p<1?"空投中":"占领 "+Math.floor(capture*100)+"%",413,controls,gold);
    if(t>.25 && t<1.03)touch(c,195,controls,t);
  }
  function charge(c,t) {
    const advance=ease(phase(t,.92,2.34)),rush=phase(t,3.68,4.66);
    unit(c,t,"tower",522,94,1);
    unit(c,t,"tank",201+advance*92,124,0,advance>0 && advance<1);
    for(let i=0;i<3;i++) {
      const p=clamp(rush-i*.086);
      if(p<1 && t<4.67+i*.09)unit(c,t+i,"sapper",mix(110-i*37+advance*80,503,p),45,0,rush>0 || advance>0 && advance<1);
      c.save();c.translate(0,ground);
      Art.chargeCloud(c,{id:"sapper",seq:i+1,x:498-i*12},t-4.67-i*.09);
      c.restore();
    }
    shot(c,347,194,506,185,t-2.28);
    if(t>2.28 && t<2.28+Sim.ESCORT.seconds)chip(c,"掩护",295,118);
    button(c,"主力出击",162,t<.95,204);button(c,"自爆冲锋",437,t>2.28 && !rush,204);
    if(t>.26 && t<.95)touch(c,212,controls,t);
    if(t>2.98 && t<3.74)touch(c,492,controls,t);
  }
  function scout(c,t) {
    const p=phase(t,.55,3.32),q=phase(t,.55,4.25);
    line(c,32,121,32,ground,white);
    c.save();c.setLineDash([6,6]);line(c,360,97,360,ground,p===1?teal:gold,3);c.restore();
    const x=38+322*p+154*phase(t,4.25,5.6);
    unit(c,t,"scout",x,90,0,p<1 || q===1);
    chip(c,q===1?"解除限速":"推进 "+Math.floor(p*60)+"% / 60%",360,65,p===1?teal:gold);
    label(c,"驻留 "+Math.floor(q*Sim.GAPS[0].seconds)+" 秒",111,301,q===1?teal:white);
    health(c,374,298,q,teal,352);
  }
  function repair(c,t) {
    const p=ease(phase(t,1.34,2.72)),x=mix(200,380,p);
    unit(c,t,"behemoth",326,140);unit(c,t,"flak",462,103);
    const pulses=Math.floor(phase(t,2.72,5.35)*5);
    for(const pos of [326,462]) {
      health(c,pos,122,.37+.08*pulses);
      if(t>=2.72) {
        const y=111-((t-2.72)*2%1)*46;
        line(c,pos-9,y,pos+9,y,teal,6);line(c,pos,y-9,pos,y+9,teal,6);
      }
    }
    if(t>1.14 && t<2.96)rect(c,x-157,83,314,150,"#5af7b827",teal);
    button(c,"技能",74,t<.9,110);button(c,"抢修",211,t>=.9 && t<2.8,126);
    label(c,"能量 "+(t<2.92?100:100-Tactics.skills.repair.cost)+"/100",435,controls,gold);
    if(t>.26 && t<.89)touch(c,97,controls,t);
    drag(c,t,1.34,2.72,211,controls,380,165);
  }
  function sortie(c,t) {
    const p=ease(phase(t,.68,4.8)), x=84+p*278;
    const jet=77+354*Math.max(0,t-2.71), bomber=74+311*Math.max(0,t-3.22);
    unit(c,t,"tank",x,110,0,p>0 && p<1);
    unit(c,t,"sam",521,108,1);
    unit(c,t,"fighter",jet,101,0,t>2.71,98);
    unit(c,t,"bomber",bomber,115,0,t>3.22,155);
    if(t>=3.26)shot(c,492,181,403,79,t-3.26);
    for(let i=0;i<6;i++){
      const a=t-4.43-i*.1;
      const bx=452+i*24;
      if(a>=0 && a<.31)line(c,bx,150+a*a*630,bx,159+a*a*630,gold,5);
      blast(c,bx,210,a-.31,36);
    }
    shot(c,410,202,511,210,t-4.96);
    button(c,"主力出击",160,t<.7,205);
    button(c,"掠袭出击",438,t>=1.8 && t<2.72,205);
    if(t>.11 && t<.71)touch(c,182,controls,t);
    if(t>1.8 && t<2.72)chip(c,"建议起飞",423,145);
    if(t>2.06 && t<2.72)touch(c,469,controls,t);
  }
  function kamikaze(c,t) {
    // Two passes show where each blast occurs. The second stops short of the target.
    const intercepted=t>=3.72, launch=intercepted?4.17:1.43, end=intercepted?5.03:2.79;
    const p=phase(t,launch,end), distance=intercepted?221:358;
    const x=77+distance*p, y=90+61*p*p, pitch=Math.atan2(122*p,distance);
    if(!intercepted && t<1.43)unit(c,t,"fighter",190+Math.max(0,t-.55)*568,92,0,t>.55,112);
    unit(c,t,intercepted?"flak":"tank",515,105,1);
    if(!intercepted && t<end)unit(c,t,"gunship",474,104,1,true,168);
    if(t<end){
      c.save();c.translate(x,y);c.rotate(pitch);
      unit(c,t,"kamikaze",0,84,0,p>0,42*Art.ratios.kamikaze);
      c.restore();
      tracers(c,t,launch+.22,end-.11,x+34*Math.cos(pitch),y+6+34*Math.sin(pitch),
        intercepted?501:448,intercepted?199:151);
      if(intercepted)tracers(c,t,launch+.12,end,486,188,x,y,red);
    } else {
      c.save();c.translate(0,ground);
      Art.chargeCloud(c,{id:"kamikaze",seq:intercepted?2:1,x,y:ground-y},t-end);
      c.restore();
    }
    const cue=intercepted?(t<end?"防空拦截":"击落 · 原地 50%"):
      t<launch?"掠袭时神风突击机待命":t<end?"扫射 · 俯冲撞炮艇机":"撞击 · 100%";
    chip(c,cue,300,36,intercepted?red:teal);
    button(c,"掠袭出击",159,t<.55,205);
    button(c,"自爆冲锋",439,t>=.8 && t<launch,205);
    if(t>.08 && t<.55)touch(c,194,controls,t);
    if(t>launch-.43 && t<launch)touch(c,479,controls,t);
  }
  function retreat(c,t) {
    const p=ease(phase(t,1.2,4.27)),q=ease(phase(t,1.2,3.55));
    unit(c,t,"cannon",151,126);
    unit(c,t,"behemoth",476-p*396,125,0,p>0 && p<1);
    unit(c,t,"fighter",397+Math.min(t,1.2)*70-q*570,120,t<1.2?0:1,true,104-10*Math.sin(t*3));
    chip(c,"前哨",143,124);
    button(c,"全军撤退",459,p===0,211);
    label(c,p===1?"已回防":p>0?"撤向前哨":"回到前哨",168,controls,teal);
    if(t>.36 && t<1.17)touch(c,516,controls,t);
  }
  function victory(c,t) {
    const p=ease(phase(t,1.65,3.18));
    unit(c,t,"apocalypse",127+p*140,158,0,p>0 && p<1);
    if(t<1.42)unit(c,t,"tower",316,81,1);
    if(t<4.61)unit(c,t,"base",492,169,1);
    shot(c,193,189,307,178,t-.53);shot(c,193,189,307,178,t-.69);
    blast(c,314,192,t-1.26,93);
    shot(c,331,184,455,160,t-3.62);shot(c,331,184,455,160,t-3.78);
    blast(c,493,173,t-4.32,130);blast(c,442,205,t-4.6,90);
    if(t>4.61)chip(c,"战斗胜利",300,90,gold);
    else health(c,482,48,1-phase(t,3.97,4.61),red,164);
    label(c,t<1.45?"清除最后一座守塔":t<4.61?"摧毁敌方基地":"战后复盘，回顾攻防",300,controls,gold);
  }

  function formationLabels(c,t,step){
    rect(c,0,0,600,43,"#05142be6");
    label(c,step.title,138,22,teal,22,252);
    label(c,"VS",300,22,gold,19);
    label(c,step.enemy,462,22,red,22,252);
    const stage=Math.floor(t/2);
    for(let i=0;i<3;i++)rect(c,247+i*37,273,32,5,i===stage?gold:"#374e65");
    label(c,"主力示意",86,275,teal,19,155);
    label(c,step.cues[stage],300,316,white,26,558);
  }
  function roster(c,step) {
    const cols=step.ids.length>6?3:2, cell=576/cols;
    const price=step.ids.reduce((sum,id)=>sum+Sim.catalog[id].cost,0);
    rect(c,0,0,600,360,"#071528");
    label(c,"出厂顺序",112,33,gold,25,200);
    label(c,tr("金币")+" "+price,300,33,teal,21,150);
    label(c,tr("生产窗口")+" 32s",483,33,white,20,216);
    step.ids.forEach((id,i)=>{
      const x=15+i%cols*cell,y=64+Math.floor(i/cols)*96;
      rect(c,x,y,cell-8,86,"#132b45","#395470");
      label(c,String(i+1),x+17,y+18,gold,19,30);
      const size=Math.min(87,43/Art.ratios[id]);
      c.save();
      c.translate(x+cell/2-4,y+51);
      Art.draw(c,id,0,size,0,false,0,true,"#c2e9fa");
      c.restore();
      label(c,Sim.catalog[id].name,x+cell/2-4,y+68,white,20,cell-14);
    });
  }
  function tracers(c,t,a,b,x,y,X,Y,ink=gold) {
    if(t<a || t>b)return;
    const k=(t-a)*8,p=k%1,dy=Math.sin(Math.floor(k)*9)*6;
    const dash=q=>[mix(x,X,q),mix(y,Y+dy,q)];
    line(c,...dash(p*.84),...dash(p*.84+.16),ink,3);
    Scenery.disk(c,x,y,5*(1-p),gold);
    if(p>.58)Scenery.glow(c,X,Y+dy,12,ink);
  }
  function arc(c,x,y,X,Y,age,height=95) {
    const p=age/.75;
    if(p>=0 && p<1) {
      const at=q=>[mix(x,X,q),mix(y,Y,q)-height*4*q*(1-q)];
      for(let i=1;i<=5;i++){
        const q=p-(i-1)*.027;
        if(q>0)line(c,...at(Math.max(0,q-.027)),...at(q),"#ffcd7c",4-i*.6);
      }
      Scenery.disk(c,...at(p),4,"#fff7bc");
    }
    blast(c,X,Y,age-.75,51);
  }
  function bombRun(c,t,start,first,y) {
    const x=first+(t-start)*320;
    if(x>=-85 && x<=685)unit(c,t,"bomber",x,118,0,true,y);
    for(let i=0;i<6;i++){
      const age=t-start-i*.1,X=first+32*i;
      if(age>=0 && age<.38){
        const h=y+(211-y)*(age/.38)**2;
        line(c,X,h-8,X,h+3,gold,5);
      }
      blast(c,X,211,age-.38,36);
    }
  }
  function combinedArms(c,t){
    const p=ease(phase(t,0,1.52)),tank=166+p*115;
    unit(c,t,"tank",tank,114,0,p<1);
    for(let i=0;i<3;i++)unit(c,t+i,"rocket",30+41*i+p*65,42,0,p<1);
    const plane=66+phase(t,3.36,5.42)*241;
    unit(c,t,"gunship",plane,119,0,true,121+4*Math.sin(t*5));
    if(t<3.5)unit(c,t,"flak",418,92,1);
    for(let i=0;i<3;i++)unit(c,t+i,"rocket",480+i*43,43,1);
    tracers(c,t,.75,3.39,389,194,tank+36,212,red);
    shot(c,tank+52,200,408,205,t-1.53);
    for(let i=0;i<3;i++)shot(c,111+i*41,198,422,210,t-2.35-i*.33);
    if(t<3.5)health(c,418,153,1-.3*phase(t,1.67,2)-.7*phase(t,2.65,3.48),red);
    blast(c,418,208,t-3.45,72);
    tracers(c,t,4.08,5.94,plane+40,111,490+63*phase(t,4,5.9),203);
    health(c,tank,159,1-.3*phase(t,.75,3.3));
  }
  function airScreen(c,t){
    const jet=650-179*t,second=790-171*t;
    const ship=111+15*Math.sin(t*1.4);
    unit(c,t,"bastion",ship,144,0,true,123+3*Math.sin(t*3));
    unit(c,t,"flak",81,89);unit(c,t,"flak",239,89);
    const p=ease(phase(t,3.76,5.4));
    unit(c,t,"tank",363+103*p,110,0,p>0 && p<1);
    if(t<2.42)unit(c,t,"fighter",jet,101,1,true,95);
    if(t<3.91)unit(c,t,"bomber",second,122,1,true,135);
    for(let i=0;i<3;i++){
      const start=.53+.14*i;
      shot(c,ship+61,90,650-179*(start+.34),80,t-start);
    }
    tracers(c,t,1.55,2.42,262,185,jet,86);
    blast(c,219,86,t-2.42,54);
    tracers(c,t,2.45,3.36,256,182,second,121);
    tracers(c,t,3.04,3.91,107,183,second,121);
    blast(c,123,120,t-3.89,60);
    for(let i=0;i<2;i++)unit(c,t+i,"rifle",549+34*i,32,1);
    shot(c,512,200,555,213,t-5.31);
  }
  function airRaid(c,t){
    const advance=ease(phase(t,3.3,5.38));
    for(let i=0;i<4;i++)unit(c,t+i,"rifle",22+32*i+189*advance,36,0,advance>0 && advance<1);
    if(advance<.99){
      rect(c,322,204,40,28,"#533a22",gold);line(c,342,204,342,232,gold,6);
      health(c,342,185,phase(t,4,5.3),gold,61);
    }else chip(c,"已领取",323,157);
    if(t<2.4)unit(c,t,"fortress",477,157,1,true,145+3*Math.sin(t*2));
    for(let i=0;i<2;i++){
      const x=-50+324*(t-i*.55);
      unit(c,t,"fighter",x,100,0,true,93+i*32);
      if(x<410)tracers(c,t,.3,2.23,x+42,76+i*32,445,121);
    }
    blast(c,461,117,t-2.28,82);
    for(let i=0;i<4;i++)if(t<3.45+i*.27)unit(c,t+i,"hunter",403+50*i,48,1);
    bombRun(c,t,2.52,378,110);
    bombRun(c,t,3.49,395,99);
  }
  function armorTrap(c,t){
    const advance=ease(phase(t,0,1.3));
    const fort=96+106*ease(phase(t,3,5));
    unit(c,t,"fortress",fort,161,0,true,153+3*Math.sin(t*3));
    for(let i=0;i<3;i++)unit(c,t+i,"hunter",58+i*58,56);
    if(t<3.32)unit(c,t,"tank",416-80*advance,99,1,advance<1);
    unit(c,t,"behemoth",525-80*advance,112,1,advance<1);
    unit(c,t,"apocalypse",635-80*advance,113,1,advance<1);
    for(let i=0;i<3;i++)shot(c,84+58*i,202,416-80*advance,208,t-.55-i*.4);
    bombRun(c,t,2.48,321,92);
    blast(c,336,207,t-3.22,62);
    shot(c,fort+52,151,445,201,t-4.39);
    health(c,445,154,1-.5*phase(t,3.19,3.48)-.35*phase(t,4.7,4.88),red);
  }
  function breakthrough(c,t){
    const p=ease(phase(t,.24,2.05)),q=ease(phase(t,3.25,4.41)),x=254+50*p+84*q;
    unit(c,t,"lancer",x-203,91,0,q<1);
    unit(c,t,"behemoth",x-104,104,0,q<1);
    unit(c,t,"apocalypse",x,113,0,q<1);
    if(t<3.62)unit(c,t,"tank",430,90,1);
    if(t<5.32)unit(c,t,"howitzer",545,108,1);
    arc(c,507,171,263,196,t-.33,76);
    arc(c,507,171,286,199,t-1,81);
    health(c,x,147,1-.25*phase(t,1.04,1.86));
    shot(c,338,196,416,206,t-1.92);
    shot(c,338,196,420,212,t-2.08);
    shot(c,140,187,417,211,t-2.91);
    blast(c,430,207,t-3.42,64);
    shot(c,440,196,530,208,t-4.52);
    shot(c,440,196,554,211,t-4.68);
    blast(c,544,208,t-5.2,63);
  }
  function barrage(c,t){
    const front=558-179*ease(phase(t,.08,1.81));
    unit(c,t,"volley",51,101);
    unit(c,t,"howitzer",151,105);
    unit(c,t,"heavy",216,46);
    unit(c,t,"tank",288,103);
    if(t<4.18)unit(c,t,"tank",front+15,99,1,t<1.81);
    for(let i=0;i<4;i++)if(t<4.91+.15*i)unit(c,t+i,"heavy",front+86+i*37,42,1,t<1.81);
    unit(c,t,"gunship",515,110,1,true,121+4*Math.sin(t*4));
    tracers(c,t,.96,4.02,492,104,290,204,red);
    shot(c,331,199,400,205,t-1.55);
    health(c,287,163,1-.56*phase(t,1,4.22));
    for(let i=0;i<5;i++)arc(c,87,176,390+i*33,t-2.02-i*.18,99-i*5);
    blast(c,397,207,t-3.97,70);
    arc(c,195,165,506,216,t-4.02,90);
    blast(c,526,205,t-4.9,86);
  }

  function create(canvas) {
    const c=canvas.getContext("2d");
    const sky=Scenery.paint(canvas.width,canvas.height,false).sky;
    c.setTransform(canvas.width/600,0,0,canvas.height/360,0,0);
    return (index,elapsed,showRoster=false)=>{
      if(showRoster && steps[index].ids)return roster(c,steps[index]);
      const t=elapsed%6;
      c.drawImage(sky,0,0,600,360);
      rect(c,0,250,600,110,"#071528");
      line(c,0,250,600,250,"#3e6282");
      const step=steps[index];
      step.scene(c,t);
      if(step.ids)formationLabels(c,t,step);
      rect(c,0,355,t*100,5,teal);
    };
  }
  globalThis.Tutorial={steps,assistStart,tacticsStart,create};
})();
