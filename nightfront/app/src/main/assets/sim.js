(() => {
  "use strict";

  // A match is plain JSON. Only its owner issues commands and advances the fixed clock.
  const FPS = 30;
  const SCREEN = 1040;
  // Each keep has a rear industry screen and a separate forward battery.
  const SECTORS = 15;
  const WIDTH = SECTORS * SCREEN;
  const sectorAt = localX => Math.min(SECTORS-1,Math.max(0,Math.floor(localX/SCREEN)));
  const LINES = [5,3,1].map(i=>i*SCREEN+700);
  const OPEN_SECTORS = [2,4,6,7,8,10,12];
  const ORIGINAL_LINE = Array.from({length:SECTORS},(_,i)=>LINES.findIndex(x=>sectorAt(x)===i)+1);
  const mapSector = (side,i) => side ? SECTORS-1-i : i;
  // The second gun sits one slot behind the line. Cover the full 410
  // units in front of the first gun, even when a sniper stops there.
  const FORT_SPACING=84, BACK_GUN_REACH=410+FORT_SPACING;
  const FORTS = [
    {hp:3000, ground:1.10, air:1.20, guns:[
      ["tower",310,350], ["cannon",BACK_GUN_REACH,0,350], ["sam",0,529]]},
    {hp:4100, ground:1.20, air:1.53, guns:[
      ["prism",320,380], ["battery",BACK_GUN_REACH,0,385], ["flakTower",0,488], ["rail",410]]},
    {hp:5800, ground:1.35, air:1.96, guns:[
      ["sonic",406], ["rail",410,0,375], ["sam",0,585], ["battery",550], ["prism",507,628]]},
  ];
  // Coordinates are relative to the advancing side, so both players cross
  // the same two open sectors, in the same order.
  const GAPS = [45,30].map((seconds,i) => {
    const left = WIDTH - (5-2*i)*SCREEN, required = 60;
    return { left, required, mark:left+SCREEN*required/100, right:left+SCREEN, seconds, ticks:seconds*FPS };
  });
  const BUILD_MIN = 230;
  const BUILD_MAX = LINES[0] + 190;
  const OVERTIME = 780;
  const SIEGE = Object.freeze({seconds:900, income:1.25, production:1.2, cooldown:.8, damage:1.15});
  const cooldownFor = (s,side,seconds) => s.attacker===side ? Math.round(seconds*SIEGE.cooldown*FPS)/FPS : seconds;
  const swapSupport=(s,side)=>s.variant==="swap" && s.attacker===side;
  const incomeOf = (s,side,m,f) => (swapSupport(s,side)?18:0)+Math.round(incomeFor(m,f)*(s.attacker===side?SIEGE.income:1));
  function siegeInfo(attacker,side,time=0,seconds=SIEGE.seconds){
    if(Object.hasOwn(variants,attacker))return {variant:attacker,...siegeInfo(variants[attacker],side,time,duration({variant:attacker}))};
    if(attacker==='relay')return relayInfo(newRelay(),0,side);
    return attacker===0 || attacker===1 ? {role:attacker===side?"attack":"defend",
      remaining:Math.max(0,Math.ceil(seconds-time)),attackBonuses:{...SIEGE,seconds}} : {};
  }
  const MAX_QUEUE = 6;
  const MAX_ARMY = 120;
  const MAX_INDUSTRY_LEVEL = 3;
  const ESCORT = { radius:280, seconds:3, damage:.4 };
  const SONIC_INTERCEPT = {radius:192, seconds:1.3};
  const STRIKE_WIDTH = SCREEN;
  const STRIKE_BOMBS = 13;
  const catalog = Object.create(null);
  // The combat loop and card readouts share the same weapon parameters.
  // Rockets reload from the first launch, shared magazines after the last.
  const firePatterns = {
    rail: { penetration:[1,.65,.35] },
    volley: { volleyOffsets:[0,31,-31,62,-62], burstInterval:.08 },
    laser: { focusLimit:6, focusGain:.4 },
    tesla: { chainLimit:3, chainFactor:.75 },
    prism: { forks:2, infantryForks:2, forkFactor:.58, infantryFactor:.5 },
  };

  function add(group, id, name, desc, cost, time, hp, speed, range, damage, reload, width, weapon = {}) {
    catalog[id] = {
      id, group, name, desc, cost, time, hp, speed: Math.round(speed * 1.5), range, damage, reload, width,
      kind: !speed ? "build" : weapon.altitude ? "air" : group === "inf" ? "inf" : "armor",
      cooldown: Math.max(1, Math.round(time * (cost >= 300 ? 1.6 : 1.15))),
      muzzle: group === "air" ? 8 : 24,
      altitude: 0, splash: 0, arc: 0, ...firePatterns[weapon.effect], ...weapon,
    };
  }

  // Damage distinguishes infantry, armor (including special vehicles), aircraft and structures.
  // Time and price cover a squad. HP, damage and weapon timing belong to one soldier.
  add("inf", "rifle", "步枪兵", "低价抢补给、护卫炮组，可集火低空目标", 50, 1.6, 49, 59, 177, 5, .75, 32,
    { muzzle: 26, offset: .5, air: .75, armor: .6 });
  add("inf", "smg", "突击兵", "高速突进，贴身扫射压制单体射手", 70, 1.7, 68, 84, 113, 2, .13, 27,
    { muzzle: 26, offset: .5, automatic: true, inf: 1.5, armor: .5 });
  add("inf", "sniper", "狙击手", "超远射程，优先狙杀步兵", 115, 2.8, 46, 52, 390, 36, 2.15, 40,
    { muzzle: 26, offset: .5, inf: 1.65, armor: .4, build: .4, priority: "inf" });
  add("inf", "rocket", "火箭兵", "优先拦截装甲，对空破片克制扎堆的掠袭机", 125, 2.6, 57, 48, 254, 29, 2, 37,
    { muzzle: 28, offset: .5, armor: 1.8, air: 1.65, airSplash:60, flakRadius:95, flakPower:.7,
      inf: .65, priority: "armor", missile: true });
  add("inf", "medic", "医疗兵", "每人每秒治疗附近步兵 16 点", 90, 2.2, 64, 63, 195, 0, 1, 26,
    { heal: 16 });
  add("inf", "heavy", "机枪兵", "持续扫射，可对空", 135, 3.1, 109, 43, 194, 3, .13, 36,
    { muzzle: 22, offset: 17 / 36, automatic: true, air: .85, inf: 1.2, armor: .56 });
  add("inf", "mortarCrew", "迫击炮兵", "单兵架炮抛射，每名幸存炮手独立开火", 195, 3.8, 46, 41, 340, 36, 3.2, 46,
    { muzzle: 31, offset: 16 / 46, blast: true, splash: 91, arc: 115, missile: true, inf: 1.4, armor: .65, build: 1.15 });
  add("inf", "sapper", "自爆兵", "三人独立冲锋，仅靠自爆攻击。接敌或阵亡时原地爆炸，半径 108", 120, 2.4, 47, 116, 32, 100, 0, 30,
    { muzzle: 17, suicide: true, blast: true, splash: 108, armor: 1.25, build: .4, cooldown: 7 });

  add("vehicle", "scout", "侦察车", "高速突击，可对空，命中后持续标记目标", 135, 2.9, 208, 93, 182, 4, .15, 58,
    { muzzle: 34, offset: -2 / 58, automatic: true, air: .8, inf: 1.4, armor: .65 });
  add("vehicle", "apc", "运兵车", "选中下车或被击毁时释放两名步枪兵，仅一次", 180, 3.8, 250, 64, 162, 14, .8, 68,
    { muzzle: 30.5, offset: 21 / 68, air: .7 });
  add("armor", "tank", "主战坦克", "直射高爆弹，对装甲增伤 25%", 210, 4.2, 380, 47, 218, 64, 1.85, 80,
    { muzzle: 24, offset: .5, blast: true, splash: 64, armor: 1.25, missile: true });
  add("vehicle", "flak", "防空车", "对空双倍直击，破片拦截机群，地面射程短。普通轰炸机航弹减伤 33%", 175, 3.6, 240, 57, 348, 4, .13, 68,
    { automatic: true, air: 2, bombResist:.33, groundRange:247, airSplash:95, flakRadius:220, flakPower:.88,
      inf: .85, armor: .55, build: .55, priority: "air" });
  add("vehicle", "howitzer", "榴弹炮", "远程轰炸，擅长攻城", 245, 4.8, 155, 36, 389, 86, 3.35, 84,
    { muzzle: 46, offset: 41 / 84, build: 1.6, inf: 1.25, blast: true, splash: 112, arc: 104, missile: true });
  add("armor", "behemoth", "重坦克", "超重装甲，大范围炮击", 365, 6.5, 695, 33, 227, 92, 2, 90,
    { muzzle: 32, offset: 43.5 / 90, blast: true, splash: 78, armor: 1.3, missile: true });
  add("vehicle", "ram", "自爆战车", "仅靠自爆攻击。接敌或被击毁时原地爆炸，半径 133，克制装甲集群", 205, 3.2, 190, 104, 45, 300, 0, 60,
    { muzzle: 18, suicide: true, blast: true, splash: 133, armor: 1.3, build: .5, cooldown: 11 });

  add("air", "drone", "无人机", "低价空中侦察，可对空，命中后持续标记目标", 95, 2.1, 84, 102, 191, 12, .62, 46,
    { altitude: 89, air: 1, armor: .7 });
  add("air", "heli", "直升机", "优先锁定装甲，对装甲造成 175% 伤害，可近距对空", 185, 3.7, 155, 69, 204, 37, 1.2, 78,
    { altitude: 116, groundRange: 288, priority: "armor", armor: 1.75, air: .75, missile: true });
  add("air", "fighter", "战斗机", "优先截击机群，机枪对地单体扫射，装甲承受 30%、建筑 20%，返航补修", 195, 3.5, 250, 264, 395, 13, .12, 74,
    { altitude: 185, offset: .365, flyby: true, turnaround: 4.2, automatic: true, cooldown: 9,
      air: 1.9, airSplash: 52, inf: 1, armor: .30, build: .2, priority: "air" });
  add("air", "bomber", "轰炸机", "优先轰炸密集装甲，每轮 6 枚航弹，返航补修", 260, 5, 310, 240, 390, 64, 12.5, 88,
    { altitude: 163, flyby: true, turnaround: 5, bombCount: 6, burstInterval: .1,
      armor: 1.4, build: 1.65, splash: 97, missile: true, cooldown: 13 });
  add("air","veil","烟幕轰炸机","掠袭投下 3 枚轻弹，掩护最前方友军。烟内己方地面单位和建筑减伤 30%，持续 5 秒",285,5.2,310,240,390,45,12.5,88,
    {altitude:163,flyby:true,turnaround:5,bombCount:3,burstInterval:.1,armor:1.4,build:1.65,splash:97,missile:true,cooldown:14});
  add("air", "gunship", "炮艇机", "持续扫射，范围压制步兵，对装甲造成 115% 伤害，可对空", 295, 5.4, 292, 52, 241, 7, .13, 90,
    { altitude: 136, automatic: true, air: .7, armor: 1.15, splash: 43 });
  add("air", "airship", "浮空艇", "远程范围炮只对地，需防空护航", 380, 7, 540, 34, 315, 115, 2.35, 100,
    { altitude: 184, blast: true, splash: 96, missile: true });
  add("air", "kamikaze", "神风突击机", "自爆冲锋时扫射并撞击，优先拦截非掠袭空军。被击落时原地半伤爆炸", 235, 4.2, 155, 230, 395, 13, .12, 60,
    { altitude:185, muzzle:9, offset:23/60, automatic:true, cooldown:12, suicide:true, rammer:true,
      ramRange:28, ramRadius:95, ramPower:220, ramShotFactor:.5, air:1.9, airSplash:52, inf:.35, armor:.22, build:.2, priority:"air" });

  add("build", "mine", "矿场", "点建于后方，8 座合成 3 级，满级不限座数。每秒新增 10 / 6 / 3 金", 190, 4, 300, 0, 0, 0, 0, 60,
    { income: 10 });
  add("build", "factory", "工厂", "点建于后方，8 座合成 3 级，满级不限座数。新增产速约 54% / 26% / 10%", 175, 4, 330, 0, 0, 0, 0, 64,
    { income: 4, productionBonus: .35 / .65 });
  add("build", "bunker", "碉堡", "高耐久，近程机枪扫射", 125, 3, 510, 0, 218, 3, .1, 60,
    { muzzle: 19, offset: .5, automatic: true, inf: 1.5, armor: .6 });
  add("build", "wall", "路障", "建议置于防线前沿，吸收地面火力", 80, 2, 620, 0, 0, 0, 0, 60,
    { muzzle: 20 });
  add("build", "radar", "雷达站", "各自侦察，全军及工事增伤 15% 不叠加", 230, 4.2, 210, 0, 0, 0, 0, 64,
    { muzzle: 55 });

  add("turret", "tower", "机枪塔", "每秒 10 发连续扫射，压制自爆冲锋", 160, 3.4, 335, 0, 298, 5, .1, 54,
    { muzzle: 66, automatic: true, air: 1, inf: 1.5, armor: .65 });
  add("turret", "flame", "喷火塔", "前方扇区灼烧 2 秒，克制密集步兵", 155, 3.2, 310, 0, 253, 16, .48, 64,
    { muzzle: 39, effect: "flame", inf: 2, armor: .6 });
  add("turret", "cannon", "重炮塔", "远程对地，擅长反装甲", 225, 4.7, 340, 0, 410, 86, 2.2, 66,
    { muzzle: 25, offset: .5, blast: true, splash: 72, armor: 1.45, missile: true });
  add("turret", "mortar", "迫击炮", "高抛爆破，远程覆盖密集地面部队", 245, 4.8, 215, 0, 423, 89, 3, 64,
    { muzzle: 30, offset: .20, blast: true, splash: 116, arc: 137, missile: true, armor: .72, inf: 1.3 });
  add("special", "missile", "导弹塔", "空地跟踪，优先锁定近处或刚开火的火箭炮车、榴弹炮和坦克杀手，其次装甲", 260, 4.9, 270, 0, 357, 70, 1.8, 64,
    { muzzle: 48, offset: .34, groundRange:420, counterBattery:true, zeppelinBonus:2, effect: "missile", missile: true, armor: 1.36, air: 1.15, priority: "armor" });
  add("special", "sam", "防空塔", "制导弹拦截重型空舰，破片克制密集掠袭机群", 155, 3.4, 380, 0, 419, 115, 1.25, 60,
    { muzzle: 45, air: 1, airOnly: true, homing: true, splash: 70, flakRadius: 175, missile: true });

  add("turret", "tesla", "电弧塔", "电弧最多连锁 3 个空地目标", 220, 4.2, 255, 0, 291, 43, 1.35, 64,
    { muzzle: 72, offset: 0, effect: "tesla", air: 1, armor: .75, inf: 1.25 });
  add("special", "laser", "激光塔", "锁定同一空地目标，伤害逐步升至 3 倍", 290, 5, 255, 0, 309, 7, .3, 64,
    { muzzle: 48, effect: "laser", air: 1 });
  add("special", "rail", "磁轨炮", "直线反装甲，主战、重坦、天启各耗 2 格穿透", 285, 5.3, 245, 0, 415, 83, 2.9, 68,
    { muzzle: 43, effect: "rail", armor: 1.65, inf: .7 });
  add("special", "flakTower", "高射炮", "仅对空，每秒 10 发破片弹覆盖机群", 185, 3.6, 315, 0, 340, 8, .1, 64,
    { muzzle: 50, automatic: true, air: 1, zeppelinBonus:1.5, airOnly: true, splash: 116, flakRadius: 175 });

  add("vehicle", "inferno", "喷火战车", "近程喷火，灼烧前方步兵 2 秒", 195, 3.6, 296, 62, 185, 15, .48, 68,
    { muzzle: 23, effect: "flame", inf: 2, armor: .48, build: .7 });
  add("armor", "coil", "磁暴坦克", "优先瘫痪首个装甲目标 0.7 秒，电弧连锁至多 3 个目标，跳跃不传递瘫痪", 240, 4.5, 260, 54, 216, 38, 1.3, 68,
    { muzzle: 41, offset: .02, effect: "tesla", priority:"armor", shock:.7, inf: 1.45, air: 1, armor: 1.15, build: .7 });
  add("vehicle", "lancer", "导弹战车", "优先锁定近处或刚开火的火箭炮车、榴弹炮和坦克杀手。对装甲双倍，直击掠袭中的普通轰炸机保留 58% 对空伤害", 255, 4.7, 262, 53, 325, 66, 1.6, 76,
    { muzzle: 39, offset: .29, effect: "missile", missile: true, armor: 2, air: 1.1, bomberTracking:.58, counterBattery:true, zeppelinBonus:1.1, airSplash:62,
      flakRadius:146, inf: .55, priority: "armor" });
  add("elite", "breaker", "坦克杀手", "装甲双倍伤害，主战、重坦、天启各耗 2 格穿透", 280, 5.1, 315, 46, 388, 86, 2.5, 86,
    { muzzle: 23, offset: .5, effect: "rail", armor: 2, inf: .6, build: .8 });
  add("vehicle", "cryo", "急冻战车", "范围减速 55%，降低攻速。步兵受 1.7 倍伤害并冻结 0.5 秒，装甲受 0.75 倍伤害", 205, 3.9, 285, 53, 245, 27, 1.65, 68,
    { muzzle: 31, offset: .26, effect: "frost", splash: 105, freeze:.5, inf: 1.7, armor:.75 });
  add("vehicle", "volley", "火箭炮车", "五连发火箭覆盖阵地，对建筑双倍伤害", 315, 5.8, 158, 39, 410, 37, 3.9, 80,
    { muzzle: 42, offset: .18, effect: "volley", missile: true, blast: true, splash: 61, arc: 109, build: 2, armor: .6 });

  add("fleet", "fortress", "空中堡垒", "主炮只对地，防空机炮只对空，可同时开火", 470, 7.2, 680, 23, 292, 113, 2.4, 150,
    { altitude: 157, muzzle: 6, offset: 57 / 150, blast: true, splash: 80, missile: true,
      secondary: { muzzle: 44, offset: 58 / 150, range: 225, reload: .13, damage: 4, automatic: true,
        air: 1, airOnly: true, width: 150 } });
  add("fleet", "zeppelin", "轰炸飞艇", "抵近悬停，每 0.5 秒投一枚范围炸弹，对建筑增伤", 370, 6.3, 625, 36, 97, 56, .5, 140,
    { altitude: 110, muzzle: 4, offset: 19 / 140, splash: 106, build: 1.35, missile: true });
  add("fleet", "carrier", "无人母舰", "10 架掠袭，对地投弹或对空三连射，越过目标再返舰回满耐久。整备 3 秒，每损失一架加 0.7 秒", 360, 6.1, 475, 31, 405, 32, 3, 152,
    { altitude: 181, muzzle: 12, offset: 48 / 152, air: .75, armor: 1.2, slots:3,
      droneCap:10, droneBuild:.7, droneHp:32, wingRadius:38, gunRounds:3, gunInterval:.1 });
  add("fleet", "storm", "雷暴飞艇", "空地连锁，3.9 秒蓄满。每次开火耗尽电量，未满也能打，连续射击约 59 伤害", 325, 5.7, 350, 32, 245, 81, 1.3, 126,
    { chargeMin:48, chargeSeconds:3.9, altitude: 129, muzzle: 6, offset: 28 / 126, air: 1.1, effect: "tesla", inf: 1.25, armor: .8 });
  add("fleet", "support", "维修飞艇", "随队修复友军飞机和空舰，每秒恢复 32 点", 220, 4.3, 223, 53, 215, 0, 1, 124,
    { altitude: 172, muzzle: 7, offset: 10 / 124, heal: 32 });
  add("fleet", "bastion", "防空巡舰", "远程导弹三连发拦截机群，对地较弱", 335, 5.8, 385, 37, 370, 39, 1.4, 134,
    { altitude: 106, muzzle: 40, offset: 53 / 134, missile: true, effect: "missile", burst: 3, burstInterval: .13,
      air: 1.35, splash: 43, flakRadius:185, flakPower:.88, priority: "air", inf: .3, armor: .24, build: .24, groundRange: 168 });

  add("inf", "pyro", "烈焰兵", "近距离火焰覆盖前方，克制步兵群", 100, 2.4, 81, 72, 143, 6, .43, 38,
    { kind: "inf", muzzle: 22, offset: 15 / 38, effect: "flame", inf: 1.65, armor: .4, build: .6 });
  add("inf", "grenadier", "掷弹兵", "高抛榴弹，爆破地面集群及建筑", 130, 2.7, 57, 49, 255, 23, 1.85, 30,
    { kind: "inf", muzzle: 33, offset: .3, missile: true, blast: true, splash: 82, arc: 87, inf: 1.35, armor: .6, build: 1.6 });
  add("inf", "hunter", "反坦克枪兵", "远程穿甲枪优先瞄准战车，对装甲双倍伤害", 165, 3.2, 61, 46, 312, 39, 2.4, 46,
    { kind: "inf", muzzle: 25, offset: 22 / 46, priority: "armor", armor: 2, inf: .45, build: .45 });
  add("armor", "prismTank", "光棱坦克", "主光束分叉至 2 个地面目标，另可折射至 2 名步兵", 340, 5.7, 268, 42, 333, 72, 2.15, 79,
    { muzzle: 39, offset: 12 / 79, effect: "prism", inf: 1.65, armor: .85 });
  add("elite","maus","鼠式坦克","超重装甲吸引塔火，低伤单发穿甲弹，无溅射。仅对地",510,8,2000,28,180,37,2.4,106,
    {muzzle:35,offset:.49,missile:true,cooldown:27});
  add("elite", "apocalypse", "天启坦克", "双管重炮交替开火，各自装填，重甲仅对地", 550, 8, 990, 29, 252, 92, 2.45, 100,
    { muzzle: 32, offset: .47, burst: 2, independentBarrels: true, burstInterval: .16, missile: true, blast: true, splash: 84, armor: 1.3, build: 1.2, cooldown: 30 });

  add("special", "prism", "光棱塔", "主光束分叉至 2 个空地目标，另可折射至 2 名步兵", 275, 4.9, 250, 0, 352, 62, 1.8, 64,
    { muzzle: 62, offset: 1 / 64, effect: "prism", air: 1, inf: 1.6, armor: .75 });
  add("special", "antitank", "反坦克炮", "高速穿甲弹优先打击战车，双倍装甲伤害", 225, 4.2, 280, 0, 410, 80, 1.95, 68,
    { muzzle: 25, offset: .5, priority: "armor", armor: 2, inf: .4 });
  add("special", "jammer", "脉冲塔", "电磁脉冲使周围敌方战车及飞机停火 1.4 秒", 210, 4.2, 280, 0, 304, 31, 3.2, 64,
    { muzzle: 54, offset: 0, effect: "psychic", air: 1, priority: "armor", splash: 79, inf: .3 });
  add("special", "harpoon", "捕网塔", "仅对空，网弹减速机群 55% 并降低攻速", 175, 3.3, 235, 0, 386, 48, 1.6, 64,
    { muzzle: 52, offset: 25 / 64, effect: "net", air: 1, zeppelinBonus:1.5, airOnly: true, splash: 84, homing: true });
  add("turret", "battery", "火箭阵列", "五枚火箭远程齐射，封锁地面进攻路线", 275, 5.1, 235, 0, 410, 41, 3.55, 68,
    { muzzle: 51, offset: 19 / 68, effect: "volley", missile: true, blast: true, splash: 69, arc: 120, armor: .85 });
  add("turret", "frost", "冰霜塔", "范围减速 55%，降低地面部队攻速", 180, 3.8, 245, 0, 321, 20, 1.7, 64,
    { muzzle: 60, offset: .05, effect: "frost", splash: 102 });
  add("turret", "sonic", "声波塔", "震退成群地面部队，重甲抗击退", 195, 4, 290, 0, 275, 32, 2.25, 64,
    { muzzle: 47, effect: "sonic", splash: 96, inf: 1.35 });
  add("turret", "acid", "腐蚀塔", "腐蚀地面集群，3 秒内所受伤害增加 35%", 180, 3.8, 250, 0, 306, 35, 2.3, 64,
    { muzzle: 41, offset: 25 / 64, effect: "acid", splash: 90, missile: true });

  add("inf", "engineer","烟幕工兵","驻守或接敌时每班每 10 秒布烟，双方地面部队直射减伤 30%，持续 5 秒",150,3.4,83,61,186,8,.6,32,
    {kind:"inf",muzzle:25,offset:.5,armor:.5});
  add("inf", "psychic", "心灵兵", "分散干扰敌人，每名士兵使一个地面单位停火 1.6 秒", 180, 3.4, 86, 54, 355, 24, 2.4, 34,
    { kind: "inf", muzzle: 27, offset: 11 / 34, effect: "psychic", priority: "armor", build: .25 });
  add("vehicle","listener","反炮兵侦测车","无主炮。停车 3 秒展开，标记附近落弹的来源区域 4 秒",165,4,240,65,470,0,0,68);
  add("vehicle","aegis","激光拦截车","无主炮。每 0.3 秒拦截一发抛射弹，连续 4 发后散热 3.6 秒。不拦直射、空袭或技能",300,5.5,270,30,210,0,.3,74,
    {blockBurst:4,vent:3.6});
  add("special", "interceptor","拦截炮塔","每 4 秒拦截一发抛射弹，不拦直射、飞机或技能",220,5,315,0,245,0,4,64);

  add("build", "landmine", "地雷", "布设 1 秒后生效，敌地面部队进入 38 内触发一次，爆炸半径 88。可被范围伤害清除", 90, 2, 35, 0, 38, 0, 0, 54,
    { trapPower:165, blast:true, splash:88, build:.2, muzzle:6 });
  add("build", "scrambler", "信号干扰器", "半径 300 内敌军与防御塔开火伤害降低 18%，同类不叠加，电磁瘫痪时失效", 230, 4, 225, 0, 300, 0, 0, 60,
    { suppression:.18, muzzle:48 });

  const counters = {
    landmine:"榴弹炮、轰炸机", scrambler:"火箭炮车、轰炸机",
    maus:"反坦克枪兵、磁轨炮", veil:"战斗机、防空车", engineer:"迫击炮、喷火塔", listener:"侦察车、直升机", aegis:"主战坦克、轰炸机", interceptor:"主战坦克、轰炸机",
    sapper: "机枪塔、喷火塔、光棱坦克", ram: "反坦克炮、反坦克枪兵、急冻战车",
    mortarCrew: "狙击手、直升机、火箭炮车",
    rifle: "喷火战车、光棱坦克", smg: "喷火塔、烈焰兵", sniper: "侦察车、直升机",
    rocket: "狙击手、光棱塔", medic: "狙击手、电弧塔", heavy: "重坦克、光棱坦克",
    scout: "火箭兵、重炮塔", apc: "导弹战车、榴弹炮", tank: "火箭兵、直升机",
    flak: "主战坦克、坦克杀手", howitzer: "战斗机、直升机", behemoth: "导弹战车、激光塔",
    drone: "机枪塔、防空车", heli: "防空塔、战斗机", fighter: "高射炮、防空车", kamikaze: "防空塔、高射炮、战斗机",
    bomber: "战斗机、防空塔", gunship: "防空车、高射炮", airship: "防空塔、激光塔",
    mine: "轰炸机、榴弹炮", factory: "火箭炮车、轰炸机", bunker: "榴弹炮、直升机",
    wall: "火箭炮车、轰炸机", radar: "火箭炮车、轰炸机",
    tower: "榴弹炮、火箭炮车", flame: "狙击手、直升机", cannon: "炮艇机、榴弹炮",
    mortar: "轰炸机、直升机", missile: "榴弹炮、火箭炮车", sam: "主战坦克、火箭炮车",
    tesla: "重坦克、榴弹炮", frost: "轰炸机、榴弹炮", laser: "火箭炮车、榴弹炮",
    rail: "轰炸机、直升机", sonic: "炮艇机、榴弹炮", flakTower: "主战坦克、火箭炮车",
    inferno: "主战坦克、直升机", coil: "火箭兵、坦克杀手", lancer: "狙击手、机枪兵",
    breaker: "直升机、炮艇机", cryo: "导弹战车、直升机", volley: "直升机、战斗机",
    fortress: "防空塔、激光塔", zeppelin: "防空塔、防空巡舰", carrier: "防空塔、防空巡舰",
    storm: "高射炮、战斗机", support: "防空巡舰、战斗机", bastion: "防空车、防空塔",
    psychic: "狙击手、磁暴坦克", pyro: "重坦克、直升机", grenadier: "狙击手、突击兵",
    hunter: "狙击手、无人机", prismTank: "导弹战车、直升机", apocalypse: "反坦克炮、反坦克枪兵、直升机",
    prism: "榴弹炮、火箭炮车", antitank: "直升机、炮艇机", acid: "轰炸机、榴弹炮",
    jammer: "榴弹炮、光棱坦克", harpoon: "榴弹炮、主战坦克", battery: "轰炸机、炮艇机",
  };
  // Horizontal sensor radii are independent of weapon reach. A spotter can
  // guide several batteries, but a lone gun must approach until it sees a target.
  const sensors = {
    maus:246,veil:510,engineer:285,listener:310,aegis:345,interceptor:260,
    sapper:272, ram:286,
    rifle:222, smg:188, sniper:400, rocket:265, medic:185, heavy:210, mortarCrew:190,
    scout:460, apc:260, tank:255, flak:370, howitzer:225, behemoth:240,
    drone:410, heli:320, fighter:425, bomber:510, gunship:285, airship:345, kamikaze:425,
    landmine:42, scrambler:300, mine:110, factory:145, bunker:245, wall:90, radar:590,
    tower:310, flame:260, cannon:275, mortar:230, missile:420, sam:435,
    tesla:280, frost:270, laser:315, rail:255, sonic:260, flakTower:370,
    inferno:220, coil:260, lancer:295, breaker:310, cryo:245, volley:200,
    fortress:325, zeppelin:210, carrier:520, storm:285, support:260, bastion:400,
    psychic:331, pyro:175, grenadier:218, hunter:294, prismTank:270, apocalypse:265,
    prism:305, antitank:290, acid:265, jammer:325, harpoon:395, battery:235,
  };
  for (const card of Object.values(catalog)) {
    card.counter = counters[card.id];
    card.sight = sensors[card.id];
    if (card.kind !== "inf") continue;
    // Line infantry gain bodies, while specialist guns, control and charges
    // keep their smaller crews and individual weapon clocks.
    card.squad = ({ rifle: 5, smg: 5, heavy: 4, rocket: 4 })[card.id] || 3;
  }

  const base = { id: "base", group: "build", hp: 7600, sight: 390, range: 309, damage: 18,
    reload: .8, air: 1, width: 172, muzzle: 47 };
  const def = u => u.id === "base" ? base : catalog[u.id];
  const mirror = (side, x) => side === 0 ? x : WIDTH - x;
  const economy = id => !!catalog[id].income;
  const targetClass = u => u.parachute ? "air" : u.id === "base" ? "build" : def(u).kind;
  // Depth is a ground formation slot, never a flight altitude. Keep
  // demolition vehicles on their separate escort/charge orders.
  const armored = d => d.kind==="armor" && d.speed && !d.altitude && !d.suicide;
  const visualFile=u=>u.file || (u.uid && u.id && def(u)?.kind==="inf" && !u.parachute ? u.uid%3 : 0);
  const rankLane = (u,height) => u.file ? -u.file : Math.round(u.y/height);
  const escortTank = u => u.id === "maus" || u.id === "tank" || u.id === "apocalypse" || u.id === "behemoth";

  // The commander changes its decisions, never the team's production or combat rules.
  const difficulties = [
    { name: "简单", hint: "步坦分批推进，受阻后增派炮兵", first: 1, wave: 38, interval: 23, think: 1.3 },
    { name: "中等", hint: "侦察后换兵，遇袭留守，解围后反攻", first: 1, wave: 30, interval: 16, think: 1 },
    { name: "困难", hint: "识别敌军主力，集火拆塔，修筑前哨", first: .8, wave: 28, interval: 14, think: .8 },
    { name: "精英", hint: "按战损调整编队，补强产能，掩护反攻", first: .6, wave: 29, interval: 12, think: .6 },
    { name: "噩梦", hint: "对比经济与战损，九成决策选择当前评分最高的战术", first: .5, wave: 30, interval: 11, think: .5 },
  ];

  const RELAY = {edge:4*SCREEN, center:WIDTH/2, radius:140, connect:4, goal:120, seconds:480, extra:60};
  function relayInfo(r,time=0,side=0){
    if(!r)return {};
    const overtime=time>=RELAY.seconds && r.sudden;
    return {role:"relay",remaining:Math.max(0,Math.ceil(RELAY.seconds+(overtime?RELAY.extra:0)-time)),
      ...RELAY,score:[r.score[side],r.score[1-side]],owner:r.owner===null?null:r.owner===side?'you':'enemy',progress:Math.min(RELAY.connect,r.progress/FPS),contested:r.contested,sudden:!!r.sudden};
  }
  function validRelay(r){
    return !!r && [null,0,1].includes(r.owner) && typeof r.contested==="boolean" && typeof r.sudden==="boolean" &&
      Array.isArray(r.score) && r.score.length===2 && r.score.every(n=>Number.isInteger(n)&&n>=0&&n<=RELAY.goal) &&
      Number.isInteger(r.progress) && r.progress>=0 && r.progress<(RELAY.connect+1)*FPS;
  }
  function newRelay(){
    return {score:[0,0],owner:null,progress:0,contested:false,sudden:false};
  }
  function relayTick(s){
    const r=s.relay;
    let present=0,foot=0;
    for(const u of s.units){
      if(u.hp<=0 || u.y || u.parachute || u.returning || Math.abs(u.x-RELAY.center)>RELAY.radius)continue;
      const d=def(u);
      if(!d.speed || d.suicide)continue;
      present|=1<<u.side;
      if(d.kind==="inf")foot|=1<<u.side;
    }
    const owner=present===foot && (foot===1 || foot===2)?foot-1:null;
    r.contested=present===3;
    if(owner!==r.owner){r.owner=owner;r.progress=0;}
    if(owner!==null){
      if(++r.progress===RELAY.connect*FPS)milestone(s,owner,"中继站接通");
      if(r.progress===(RELAY.connect+1)*FPS){
        r.progress-=FPS;
        if(++r.score[owner]%10===0)milestone(s,owner,"中继站 "+r.score[0]+" : "+r.score[1]);
      }
    }
    if(s.tick===RELAY.seconds*FPS && r.score[0]===r.score[1] && s.teams[0].hp===s.teams[1].hp){
      r.sudden=true;
      milestone(s,2,"中继站加时");
    }
  }

  // The range uses normal weapons, squads, fog and aircraft turns. Only
  // the spectator sees both sides. No production, bases or tactical orders.
  function rangeCost(rows){
    let cost=0,slots=0;
    for(const {id,count,x} of rows){
      const d=catalog[id];
      if(typeof id!=="string" || !Object.hasOwn(catalog,id) || d.income || !Number.isInteger(count) || count<1 ||
         !Number.isInteger(x) || x<0 || x>1200)throw Error("Invalid formation");
      slots+=count*(d.slots||1);cost+=count*d.cost;
    }
    return {cost,slots};
  }
  function training(formations,seconds=90){
    if(!Array.isArray(formations)||formations.length!==2||!formations.every(Array.isArray)||![30,60,90,180].includes(seconds))throw Error("Invalid exercise");
    const s=create({ai:false,sandbox:true,seed:4321});
    s.units=[];s.history=[];s.range={seconds,bursts:[0,1].map(()=>({contact:0,shot:0,damage:0,targets:0}))};
    for(const side of [0,1]){
      const t=s.teams[side],rows=formations[side], {slots,cost}=rangeCost(rows);
      if(!slots || slots>MAX_ARMY)throw Error("Invalid army size");
      t.entry=true;t.buildEdge=WIDTH/2-100;t.stats.spent=cost;t.stats.peakArmy=slots;
      for(const {id,x,count} of rows){
        const d=catalog[id],size=d.squad||1;
        for(let i=0;i<count;i++){
          const squadId=s.nextUid;
          for(let j=0;j<size;j++){
            const spacing=Math.min(size>1?size*22:18,1150/Math.max(1,count-1));
            const pos=WIDTH/2-x-i*spacing-j*22;
            const u=spawn(s,side,id,pos,false);
            if(size>1){u.squadId=squadId;u.cooldown+=j*.1;}
            if(d.rammer)u.ramming=true;
            if(d.flyby)u.strip=Math.min(pos,WIDTH/2-1300);
            if(armored(d)){
              u.file=s.units.filter(v=>v!==u && v.side===side && armored(def(v))).length%3;
            }
          }
        }
      }
    }
    updateVision(s);
    return s;
  }
  // Ground troops cannot capture an HQ in the range. Without a ground
  // target, hold position unless an approaching aircraft can be engaged.
  function rangePursuit(s) {
    const ground = [false,false], incoming = [-Infinity,-Infinity];
    for (const u of s.units) {
      if (u.hp <= 0 || u.returning) continue;
      if (!u.y) ground[u.side] = true;
      else incoming[u.side] = Math.max(incoming[u.side], mirror(1-u.side,u.x));
    }
    for (const u of s.units) {
      if (u.y || !mobile(u.id) || ground[1-u.side]) continue;
      if (!def(u).air || mirror(u.side,u.x) >= incoming[1-u.side]) u.moving = false;
    }
  }

  function rangeEntry(s,u) {
    let entry = u.strip;
    for (const enemy of s.units) {
      if (enemy.side !== u.side && enemy.hp > 0 && !enemy.returning && !def(enemy).flyby)
        entry = Math.min(entry,mirror(u.side,enemy.x)-550);
    }
    return entry;
  }

  function finishTraining(s){
    const r=s.range;
    const alive=[false,false];
    for(const u of s.units)if(u.hp>0 && !u.motherUid)alive[u.side]=true;
    if(alive.every(Boolean))delete r.endAt;
    else r.endAt??=s.tick+FPS;
    if((r.endAt<=s.tick && !s.shots.length) || s.time>=r.seconds){
      s.winner=alive[0]===alive[1]?2:alive[0]?0:1;
      r.timeout=alive.every(Boolean);
    }
  }
  const SWAP_START=10*SCREEN;
  const SWAP_TOWER_HP=2350;
  const SWAP_GUNS=FORTS[2].guns.filter(([id])=>id==="rail" || id==="sam");
  // Keep a shared world grid for LAN and replay coordinates. Each leg uses
  // two deployment screens on each side and one neutral screen.
  const mapStart=(s,side)=>s?.variant==="swap" && s.attacker===side?SWAP_START:s?.relay?RELAY.edge:0;
  const mapEnd=(s,side)=>WIDTH-mapStart(s,1-side);
  const variants={swap:0,escort:1,pursuit:0,trial:1};
  const convoyMode=s=>s.variant==="escort" || s.variant==="pursuit";
  const duration=s=>s.variant==="swap"?480:s.variant==="trial"?180:convoyMode(s)?240:SIEGE.seconds;
  const elapsed=s=>s.time+(s.first?.seconds||0);
  const trialWaves=[
    ["tank","tank","heavy","rocket"],
    ["behemoth","apc","sapper"],
    ["behemoth","behemoth","howitzer","ram"],
    ["apocalypse","tank","prismTank","ram"],
    ["apocalypse","apocalypse","apocalypse","prismTank","howitzer","volley","ram"]
  ];
  function scenario(choice){
    if(Object.hasOwn(variants,choice))return {variant:choice,attacker:variants[choice],
      ...(choice==="trial"?{seed:11101,difficulty:2}:{})};
    return choice==="relay"?{relay:true}:{attacker:choice};
  }
  function matchesScenario(s,choice){
    if(s.variant!==scenario(choice).variant)return false;
    if(s.variant){
      if((choice==='swap' && s.shortMap!==true) || s.relay || s.attacker!==(choice==="swap" && s.first?1:variants[choice]))return false;
      if(convoyMode(s))return [s.rescued,s.lost,s.sent].every(n=>Number.isInteger(n)&&n>=0&&n<=3) && s.rescued+s.lost<=s.sent;
      return true;
    }
    return choice==="relay"?s.attacker===undefined && validRelay(s.relay):s.relay===undefined && s.attacker===choice;
  }
  function objectives(s){
    if(!s.variant)return {};
    const info={variant:s.variant,remaining:Math.ceil(Math.max(0,duration(s)-s.time))};
    if(convoyMode(s))return {...info,rescued:s.rescued,lost:s.lost,sent:s.sent};
    if(s.variant==="trial")return {...info,wave:s.wave,seedId:11101,trialVersion:111};
    return {...info,shortMap:true,first:s.first,second:s.second};
  }
  function scoreRound(s){
    const defTeam=s.teams[1-s.attacker];
    const hp=s.units.reduce((sum,u)=>u.line===3?sum+Math.max(0,u.hp):sum,0);
    return {seconds:s.time,breach:defTeam.hp<=0,lines:hp>0?0:1,
      damage:1-hp/(SWAP_TOWER_HP*SWAP_GUNS.length),base:1-Math.max(0,defTeam.hp)/defTeam.maxHp};
  }
  function compareRounds(a,b){
    const diff=Number(a.breach)-Number(b.breach) || (a.breach?b.seconds-a.seconds:
      a.lines-b.lines || a.damage-b.damage || a.base-b.base);
    return diff>0?0:diff<0?1:2;
  }
  function switchSides(s){
    const first=scoreRound(s);
    milestone(s,2,"攻守换边");
    const next=create({ai:!!s.ai,attacker:1,variant:"swap",difficulty:s.difficulty,seed:s.initialSeed,uid:s.nextUid});
    for(const t of next.teams){
      t.stats=s.teams[t.side].stats;
      t.kills=s.teams[t.side].kills;
    }
    Object.assign(next,{first,history:s.history,milestones:s.milestones,fraction:s.fraction,seq:s.seq,
      modifiers:s.modifiers,usedModifiers:s.usedModifiers});
    for(const k of Object.keys(s))delete s[k];
    Object.assign(s,next);
    sample(s);
  }
  function missionTick(s){
    if(s.variant==="trial"){
      if(s.wave>=trialWaves.length || s.time<10+s.wave*33)return;
      let x=2300;
      for(const id of trialWaves[s.wave++]){
        const key=s.nextUid;
        for(let i=0;i<(catalog[id].squad||1);i++){
          const u=spawn(s,1,id,WIDTH-x,false);
          u.squadId=key;
          x+=45;
        }
      }
      milestone(s,1,"挑战波次 "+s.wave);
    }else if(convoyMode(s)){
      const side=1-s.attacker;
      if(s.sent<3 && s.time>=28+s.sent*60){
        s.sent++;
        const truck=spawn(s,side,"apc",7050,false);
        truck.convoy=truck.empty=true;
        truck.hp=truck.maxHp=510;
        milestone(s,side,"撤离车出发");
      }
      for(const u of s.units)if(u.convoy){
        u.moving=!(u.empUntil>s.time);
        if(u.moving)u.x=mirror(side,mirror(side,u.x)-(u.slowUntil>s.time?39:78)/FPS);
        if(mirror(side,u.x)<=150){
          s.rescued++;
          milestone(s,side,"撤离车抵达");
          s.units=s.units.filter(v=>v!==u);
        }
      }
    }
  }
  function create({ ai = true, difficulty = 1, seed = Date.now(), sandbox = false, relay = false, variant, uid=1, attacker = null } = {}) {
    const level = Number.isInteger(difficulty) && difficulties[difficulty] ? difficulty : 1;
    const config = difficulties[level];
    const s = {
      time: 0, tick: 0, fraction: 0, winner: null, seed: seed >>> 0, lastCombat: 0,
      difficulty: level, ai: ai ? { buyAt: config.first, waveAt: config.wave } : null,
      teams: [], units: [], wings: [], shots: [], events: [], nextUid: uid, seq: 0,
      sandbox, history: [], milestones: [], control:Array(SECTORS).fill(0),
    };
    if(!sandbox && variant){
      s.variant=variant;
      if(variant==="swap"){s.shortMap=true;s.initialSeed=s.seed;}
      if(variant==="trial")s.wave=0;
      if(convoyMode(s))s.rescued=s.lost=s.sent=0;
    }
    if(!sandbox && relay)s.relay=newRelay();
    else if(!sandbox && (attacker===0 || attacker===1))s.attacker=attacker;
    for (const side of [0, 1]) {
      s.teams.push({
        uid: -1 - side, id: "base", side, x: mirror(side, 95), y: 0, vision: 0, sightBands: [],
        hp: base.hp, maxHp: base.hp, cooldown: 0, gold: 500, income: 12, buildEdge: sandbox ? 890 : BUILD_MAX,
        line: sandbox ? 4 : 1, outposts:{}, forward:0, paved:{}, scouting:[0,0], scoutReach:[0,0], stats: newStats(),
        towerCounts:Array(SECTORS).fill(0), garrisons:{}, stand:0,
        kills: 0, queue: [], buyReady: {}, energy: 0, strikeReadyAt: 0, strike: null,
      });
      if(s.relay){
        const t=s.teams[side];
        t.x=mirror(side,RELAY.edge+95);
        t.buildEdge=RELAY.center-SCREEN/2-12;
        t.scouting=GAPS.map(g=>g.ticks);
        t.scoutReach=GAPS.map(g=>g.required);
      }
      if(side===s.attacker){
        // The attacker's team record holds production and orders only.
        // Its entry point is neither a combat unit nor a destructible HQ.
        const t=s.teams[side];
        t.entry=true;
        t.buildEdge=6*SCREEN;
        if(variant==="swap"){
          t.gold+=600;
          t.x=mirror(side,SWAP_START+95);
          t.buildEdge=SWAP_START+2*SCREEN;
          t.rally=t.buildEdge-340;
          t.scouting=GAPS.map(g=>g.ticks);
          t.scoutReach=GAPS.map(g=>g.required);
        }
        t.line=4;
        t.stats.peakArmy=0;
        refreshEconomy(s,side);
        continue;
      }
      if(variant==="swap"){
        const t=s.teams[side];
        t.line=3;
        t.buildEdge=LINES[2]+190;
      }
      if (!sandbox) {
        fortify(s, side);
      }
      for (const id of ["tank", "rifle", "rifle"]) spawn(s, side, id);
    }
    if(s.attacker!==undefined){
      const guard=s.teams[1-s.attacker];
      guard.scouting=GAPS.map(g=>g.ticks);
      guard.scoutReach=GAPS.map(g=>g.required);
      milestone(s,s.attacker,"限时进攻");
    }
    if(convoyMode(s)){
      s.teams[s.attacker].scouting=GAPS.map(g=>g.ticks);
      s.teams[s.attacker].scoutReach=GAPS.map(g=>g.required);
      s.units=s.units.filter(u=>u.line!==1);
      s.teams[1-s.attacker].line=2;
      for(const id of ["tank","hunter","apc","scout"])spawn(s,s.attacker,id,8300,false);
    }
    if(variant==="trial"){
      s.units=[];
      s.teams[0].line=4;
      s.teams[0].buildEdge=2100;
      s.teams[1].scouting=GAPS.map(g=>g.ticks);
      s.teams[1].scoutReach=GAPS.map(g=>g.required);
      for(const t of s.teams){t.gold=t.side?0:2400;t.income=t.stats.peakIncome=0;}
    }
    Tactics.init(s);
    if (!sandbox) advanceLines(s);
    // The rear industry plots belong to the HQ even after the last gun falls.
    for(const team of s.teams)if(keepEdge(s,team.side))
      team.keepSight=LINES[2]-mirror(team.side,team.x);
    updateVision(s);
    sample(s);
    return s;
  }

  function fortify(s, side) {
    for (const [index, row] of FORTS.entries()) {
      if(s.variant==="swap" && index<2)continue;
      if(s.relay && index>0)break;
      (s.shortMap?SWAP_GUNS:row.guns).forEach(([id, ground, air, openingRange], i) => {
        const u = spawn(s, side, id, LINES[index] - i * FORT_SPACING, false);
        u.line = index + 1;
        u.hp = u.maxHp = s.shortMap?SWAP_TOWER_HP:row.hp;
        u.range = air || ground;
        if(openingRange)u.openingRange=openingRange;
        u.power = ground ? row.ground : row.air;
        if (ground && air) {
          u.groundRange = ground;
          u.airPower = row.air;
        }
        u.reload = 1 - .08 * index;
      });
    }
  }

  function newStats() {
    return { earned:0, spent:0, losses:0, damage:0, trained:0, built:0, repairs:0, absorbed:0, supplies:0,
      peakArmy:3, peakIncome:12, merged:0, dealtEnergy:0, hurtEnergy:0, skills:{}, orders:{}, byUnit:{},
      killsByUnit:{}, lossesByUnit:{}, dealtValueByUnit:{}, lostValueByUnit:{}, repairsByUnit:{} };
  }
  function credit(map,id,amount=1) {
    if (amount>0) map[id]=(map[id]||0)+amount;
  }
  function recordRepair(s,side,id,amount) {
    const stats=s.teams[side].stats;
    stats.repairs+=amount;
    credit(stats.repairsByUnit,id,amount);
  }
  function milestone(s, side, text) {
    // Keep the opening, first purchases and all breaches in a long match.
    // Repeated waves and casts can be sampled more sparsely as the log fills.
    if (s.milestones.length >= 600) {
      let repeat = 0;
      s.milestones = s.milestones.filter((e,i) => i<12 || i>=520 ||
        /^(首次|攻破|决战)/.test(e.text) || ++repeat % 2);
    }
    s.milestones.push({ time:Math.round(elapsed(s)), side, text });
  }
  function economySnapshot(s) {
    if (s.economy) return s.economy;
    return s.teams.map(t => ({ gold:t.gold, income:t.income, earned:t.stats.earned,
      rate:Math.round(productionRate(s,t.side)*100)/100 }));
  }
  function snapshot(s) {
    const economy = economySnapshot(s);
    return { time:elapsed(s), teams:s.teams.map((t,i) => {
      const { spent, losses, damage } = t.stats;
      return { ...economy[i], spent, losses, damage, hp:t.entry?0:t.hp, kills:t.kills,
        army:armyCount(s,i), edge:t.buildEdge, line:t.line };
    }) };
  }
  function sample(s) {
    // Keep long matches bounded, retaining the complete time span.
    if (s.history.length >= 480) {
      s.history = s.history.filter((_,i) => i % 2 === 0);
      s.sampleInterval = (s.sampleInterval || 5) * 2;
    }
    s.history.push(snapshot(s));
  }
  function report(s) {
    if (s.report) return s.report;
    const last = snapshot(s);
    const history = s.history.slice();
    if (history[history.length-1]?.time === last.time) history.pop();
    history.push(last);
    const result = { history, events:s.milestones.slice(), teams:s.teams.map((t,i) => ({
      ...t.stats, ...last.teams[i], skills:{...t.stats.skills}, orders:{...t.stats.orders}, byUnit:{...t.stats.byUnit},
      killsByUnit:{...t.stats.killsByUnit}, lossesByUnit:{...t.stats.lossesByUnit},
      dealtValueByUnit:{...t.stats.dealtValueByUnit}, lostValueByUnit:{...t.stats.lostValueByUnit},
      repairsByUnit:{...t.stats.repairsByUnit}
    })) };
    if(s.variant)Object.assign(result,objectives(s));
    if(s.relay)result.relay=s.relay.score.slice();
    if(s.attacker!==undefined)result.attacker=s.attacker;
    if (s.usedModifiers) result.modifiers = {...s.usedModifiers};
    return result;
  }

  // Positive identifiers are the original batteries. Negative identifiers
  // distinguish field fortifications without changing fixed-line objectives.
  const activeLine = t => t.forward ? -t.forward : t.line;
  const defensePoint = t => t.forward ? t.outposts[t.forward] : t.entry ? Math.min(t.buildEdge-160,t.rally??LINES[0]) : LINES[t.line-1];
  const protectedTarget = (s,u) => (u.id==="base" && (s.range || s.attacker===u.side)) || (u.id === "base" ? 4 : u.line || 0) >
    (s.teams[u.side].forward ? 0 : s.teams[u.side].line);

  function recharge(team, points) {
    const gained = Math.min(100 - team.energy, points);
    team.energy += gained;
    if (team.energy >= 100) team.dealtRemainder = team.hurtRemainder = 0;
    return gained;
  }

  function combatEnergy(s, attacker, defender, amount) {
    // One budget per direction per game second. Overkill, shields and
    // projectile count cannot inflate the charge from a single engagement.
    const second = Math.floor(s.time);
    if (attacker.creditSecond !== second) {
      attacker.creditSecond = second;
      attacker.creditedDamage = 0;
    }
    const credit = Math.min(amount, 400 - attacker.creditedDamage);
    if (credit <= 0) return;
    attacker.creditedDamage += credit;
    const dealt = (attacker.dealtRemainder || 0) + credit;
    const hurt = (defender.hurtRemainder || 0) + credit;
    attacker.dealtRemainder = dealt % 100;
    defender.hurtRemainder = hurt % 200;
    attacker.stats.dealtEnergy += recharge(attacker, Math.floor(dealt / 100));
    defender.stats.hurtEnergy += recharge(defender, Math.floor(hurt / 200));
  }

  function deal(s, shot, u, damage) {
    if (protectedTarget(s,u) || u.returning || damage <= 0 || u.hp <= 0) return 0;
    if(!u.y && s.smoke?.length){
      const d=catalog[shot.id];
      const direct=u.id!=="base" && def(u).kind!=="build" && shot.power!=null && !d?.altitude &&
        !d?.arc && !d?.suicide && d?.effect!=="flame";
      if(s.smoke.some(p=>p.until>s.time && !(p.start>s.time) && Math.abs(p.x-u.x)<=100 &&
          (p.airdrop?p.side===u.side:direct)))damage=Math.round(damage*.7);
    }
    startPass(u);
    if(s.attacker!==undefined && shot.side===s.attacker && catalog[shot.id]?.speed)damage=Math.round(damage*SIEGE.damage);
    if (u.id!=="base" && shot.id!=="base" && shot.id!=="strike" && shot.id!=="cruise" && shot.side!==u.side) {
      const source=s.teams[shot.side], target=s.teams[u.side];
      if(source.combatSupply)damage=Tactics.combatModifier(s,source,"assault",shot.fixedTower,damage);
      if(target.combatSupply && (mobile(u.id) || def(u).damage))
        damage=Tactics.combatModifier(s,target,"guard",u.line,damage);
      if(!damage)return 0;
    }
    if (u.line && u.id !== "base") {
      // Fortified bunkers shrug off strafing. Guns, infantry and artillery
      // can still take them without any time lock.
      const siege = Math.max(0,Math.min(1,(s.time-OVERTIME)/70));
      const weapon = catalog[shot.id];
      let multiplier = .8 + siege;
      if (weapon?.altitude) {
        // Keep the incentive to bring a ground spotter even in overtime.
        const guided = (!weapon.flyby && !weapon.rammer) || s.units.some(v => v.side === shot.side && !v.y &&
          v.hp > 0 && mobile(v.id) && Math.abs(v.x - u.x) <= SCREEN);
        multiplier = (guided ? .35 : .12) * (1 + siege);
      } else if (weapon?.speed && !weapon.suicide) multiplier = 1 + .8 * siege;
      else if (weapon?.suicide && shot.burst?.charge === "contact" && Math.abs(shot.x-u.x) <= weapon.range+1e-8) {
        // Only the tower physically reached by a charge loses both layers
        // of structure resistance. Nearby towers take normal splash damage.
        multiplier = (1 + .8 * siege) / weapon.build;
      }
      damage = Math.max(1, Math.round(damage * multiplier));
    }
    // A committed ground push gets a growing escort during the final assault.
    // Only units that actually cross midfield benefit, on either side. No
    // damage is applied to stationary objectives without a successful attack.
    if (s.time > OVERTIME && !u.y && u.id !== "base" && mobile(u.id) &&
        !u.holding && mirror(u.side,u.x) > WIDTH/2) {
      const cover = Math.min(.72,(s.time-OVERTIME)/150);
      damage = Math.max(1,Math.round(damage*(1-cover)));
    }
    if (u.shieldHp && u.shieldUntil > s.time) damage = Tactics.absorb(s,u,damage);
    const amount = Math.min(u.hp, damage);
    u.hp -= amount;
    if (!u.hp && def(u).suicide) detonate(s, u, "shot");
    if (amount > 0 && shot.side !== u.side) {
      if (!u.hp) u.defeatedBy = shot.id;
      combatEnergy(s,s.teams[shot.side],s.teams[u.side],amount);
      const stats = s.teams[shot.side].stats;
      stats.damage += amount;
      stats.byUnit[shot.id] = (stats.byUnit[shot.id] || 0) + amount;
    }
    return amount;
  }

  function emit(s, type, u, x, y, extra) {
    const stats = s.teams[u.side].stats;
    if (type === "supply") {
      stats.supplies++;
      if (extra.kind === "gold") stats.earned += extra.amount;
      milestone(s,u.side,"夺取" + Tactics.supplies[extra.kind].name);
    } else if (type === "spawn") {
      if (mobile(u.id)) stats.trained++;
      else stats.built++;
    }
    s.events.push({ seq: ++s.seq, time: s.time, type, side: u.side, id: u.id, uid: u.uid, x, y, ...extra });
  }

  function count(s, side, filter) {
    let total = 0;
    for (const u of s.units) if (u.side === side && filter(u.id)) total++;
    for (const q of s.teams[side].queue) if (filter(q.id)) total++;
    for (const u of s.teams[side].drop?.units || []) if (filter(u.id)) total++;
    return total;
  }

  const mobile = id => catalog[id].speed > 0;
  const defense = id => !mobile(id) && !economy(id);
  const isTower = id => defense(id) && (catalog[id].damage > 0 || id==="interceptor");
  function outpostCount(s,side,sector) {
    return s.teams[side].towerCounts[sector] || 0;
  }
  // Control is public at sector resolution only. World slots use the low
  // two bits for presence and a third bit for a qualifying field battery.
  const FIELD = 4;
  function fixedLine(s,world) {
    const rank=Math.min(world,mapSector(1,world));
    if(s.relay && rank!==5)return 0;
    const line=ORIGINAL_LINE[rank];
    return line && line>=s.teams[world===rank?0:1].line ? line : 0;
  }
  function canFortify(s,side,i) {
    return !s.sandbox && (s.variant!=='swap' || (i>mapStart(s,side)/SCREEN && i<mapEnd(s,side)/SCREEN-1)) && (!s.relay || (i>4 && i<7)) && i>0 && i<SECTORS-1 && !fixedLine(s,mapSector(side,i));
  }
  function sectorStatus(s,side,i) {
    const world=mapSector(side,i), towers=outpostCount(s,side,i);
    const line=fixedLine(s,world);
    if(s.variant==='swap' && (i<mapStart(s,side)/SCREEN || i>=mapEnd(s,side)/SCREEN))return {kind:'empty',owner:null,line:0,towers};
    if(s.attacker!==undefined && world===mapSector(s.attacker,mapStart(s,s.attacker)/SCREEN))
      return {kind:"entry",owner:s.attacker,line:0,towers};
    if(s.relay && (i===4 || i===10))return {kind:"base",owner:i===4?side:1-side,line:0,towers};
    if(s.relay && (i<4 || i>10))return {kind:"empty",owner:null,line:0,towers};
    if (!world || world===SECTORS-1 || line)
      return {kind:line?"fixed":"base",owner:world<SECTORS/2?0:1,line,towers};
    const control=s.control[world];
    if (!control || control===3) return {kind:control?"contested":"empty",owner:null,line:0,towers};
    return {kind:control&FIELD?"outpost":"occupied",owner:control&1?0:1,line:0,towers};
  }
  const unitKey = u => u.squadId ?? u.uid;
  const travelGoal = u => u.convoy?mirror(u.side,150):u.destination ?? u.intercept ?? u.returnX ?? u.post ?? u.followX;

  function armyCount(s, side) {
    const team = s.teams[side];
    const deployed = new Set();
    let total=0;
    function addGroup(u) {
      if(deployed.has(unitKey(u)))return;
      deployed.add(unitKey(u));
      total+=def(u).slots || 1;
    }
    for(const u of s.units)if(!u.convoy && u.side===side && !u.motherUid && mobile(u.id))addGroup(u);
    for(const u of team.drop?.units || [])if(u.hp>0)addGroup(u);
    for(const q of team.queue)if(mobile(q.id))total+=catalog[q.id].slots || 1;
    return total;
  }

  // A parked reserve keeps its holding flag while travelling back to HQ.
  // A raid may launch it only after arrival, never by cancelling a recall.
  function raidReady(s, side) {
    return s.units.filter(u => u.side === side && u.hp > 0 && u.holding && def(u).flyby &&
      !u.raidWait && !u.retreating && !u.returning && !(u.empUntil > s.time) && !(u.disabledUntil > s.time));
  }

  // The HQ hangar and the forward strip each span at most 700 units.
  // Only fighters ordered in this wave can escort a nearby bomber.
  function waitForEscort(s, bomber, fighters) {
    let closest, distance = 700;
    for (const jet of fighters) {
      const gap = Math.abs(jet.x - bomber.x);
      if (gap <= distance) {
        closest = jet;
        distance = gap;
      }
    }
    if (!closest) return false;
    bomber.raidWait = {escort:closest.uid, until:s.tick + 4*FPS};
    return true;
  }

  function deploy(u) {
    const fresh = u.holding && !u.spentSortie;
    u.holding = false;
    delete u.spentSortie;
    return fresh;
  }

  // Only release reserves. A squad travelling to a manual waypoint keeps
  // that order until its last surviving member reaches the assigned post.
  function chargeGroups(s, side) {
    const ready = new Map(), moving = new Set();
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0 || !def(u).suicide) continue;
      const key = unitKey(u);
      if (u.retreating || ((u.holding || u.guard) && u.destination === undefined)) ready.set(key,u.uid);
      else moving.add(key);
    }
    for (const key of moving) ready.delete(key);
    return ready;
  }

  const chargeCount = (s,side) => chargeGroups(s,side).size;

  function chargeStatus(s,side,ready=chargeGroups(s,side)) {
    if (!ready.size) return {count:0,following:0,canJoin:false};
    let following = 0, tank = false, joinable = false;
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (escortTank(u)) tank = true;
      if (ready.get(unitKey(u)) !== u.uid || def(u).rammer) continue;
      if (u.followUid) following++;
      else joinable=true;
    }
    return {count:ready.size,following,canJoin:tank && joinable};
  }

  // Following is a moving reserve, not a deployment. Only a charge or
  // an explicit selection releases a squad and consumes its energy credit.
  function formColumn(s, side, recruits) {
    let leader;
    const column = [];
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (u.followUid || (recruits && recruits.has(unitKey(u)) && !def(u).rammer)) column.push(u);
      if (!escortTank(u) || u.holding || u.guard || u.retreating || u.destination !== undefined) continue;
      if (!leader || mirror(side,u.x)>mirror(side,leader.x)) leader=u;
    }
    if (!column.length) return;
    if (!leader) {
      for (const u of column) {
        delete u.followUid;
        delete u.followX;
        u.moving=false;
      }
      return;
    }
    // Keep the head outside the 192-unit sonic pulse and prism forks.
    // Avoid piling a very large column into one point behind the tank.
    const span = column.reduce((n,u)=>n+def(u).width+6,0);
    const scale = Math.max(.2, Math.min(1,46/span));
    let offset=SONIC_INTERCEPT.radius+10;
    for (const u of column) {
      if (!u.followUid) {
        clearOrders(u);
        if (!u.holding) u.guard=true;
      }
      const width=(def(u).width+6)*scale;
      u.followUid=leader.uid;
      u.followX=mirror(side,Math.max(95,mirror(side,leader.x)-offset-width/2));
      offset+=width;
    }
  }

  function groupIds(s, side, ids) {
    const selected = new Set(ids);
    const squads = new Set(s.units.filter(u => u.side === side && !u.convoy && selected.has(u.uid)).map(unitKey));
    return s.units.filter(u => u.side === side && squads.has(unitKey(u))).map(u => u.uid);
  }

  // Adjacent friendly structures can share about a third of their silhouettes.
  // Preserve the clearance for troops and the neutral strip between opponents.
  const siteDistance = widthSum => Math.ceil(widthSum * .325);
  const spacing = (a, b) => siteDistance(catalog[a].width + catalog[b].width);
  const troopClearance = (a, b) => (catalog[a].width + catalog[b].width) / 2 + 6;
  const widths = Object.values(catalog).filter(d => !d.speed).map(d => d.width);
  const borderGap = Math.max(...widths) + 22;
  // Only a wire-format sanity bound. Construction is governed by the actual free ground.
  const MAX_VIEW_UNITS = 2 * MAX_ARMY * Math.max(...Object.values(catalog).map(d => d.squad || 1)) +
    1 + Math.floor((WIDTH - 2 * BUILD_MIN) / siteDistance(2 * Math.min(...widths)));
  const MAX_VIEW_EVENTS = 1200;

  // Measure both armies from their own end and resolve both advances simultaneously.
  // Ground stays captured until retaken. A flanking move cannot claim land behind
  // a defender, and a paid site anchors the line even before construction finishes.
  function updateTerritory(s) {
    if(s.range)return;
    if(s.relay){
      const edges=[RELAY.center-SCREEN/2-12,RELAY.center-SCREEN/2-12];
      for(const u of s.units)if(!u.y && !u.returning && u.hp>0){
        const enemy=1-u.side;
        edges[enemy]=Math.min(edges[enemy],mirror(enemy,u.x)-borderGap);
      }
      for(const team of s.teams)team.buildEdge=Math.max(RELAY.edge+SCREEN,edges[team.side]);
      return;
    }
    const column = [0, 0], occupied = [0, 0];
    for (const u of s.units) {
      if (u.convoy || u.y || u.returning || u.hp <= 0) continue;
      const x = mirror(u.side, u.x);
      occupied[u.side] = Math.max(occupied[u.side], x);
      if (!u.holding && mobile(u.id)) column[u.side] = Math.max(column[u.side], x);
    }
    for (const team of s.teams) {
      for (const q of team.queue) {
        if (!mobile(q.id)) occupied[team.side] = Math.max(occupied[team.side], q.position);
      }
    }
    // An attacker cannot lose the deployment strip. Reserve a border
    // between the strip and the furthest possible defender construction.
    if(s.attacker!==undefined)occupied[s.attacker]=Math.max(occupied[s.attacker],mapStart(s,s.attacker)+SCREEN);
    const reach = column.map((x, side) => Math.max(0, Math.min(Math.floor(x),
      Math.floor(WIDTH - borderGap - Math.max(BUILD_MIN, occupied[1 - side])))));
    for (const t of s.teams) {
      t.buildEdge = Math.min(Math.max(t.buildEdge, reach[t.side]), WIDTH - borderGap - reach[1 - t.side]);
    }
  }

  // Building orders always use distance from the owner's end, including on the guest phone.
  function sites(s, side) {
    const taken = s.teams[side].queue.filter(q => !mobile(q.id));
    for (const u of s.units) {
      if (u.side === side && !mobile(u.id)) taken.push({ id: u.id, position: u.slot });
    }
    if(mapStart(s,side))taken.min=mapStart(s,side)+BUILD_MIN;
    return taken;
  }

  function validSite(taken, id, x, edge) {
    return x >= (taken.min||BUILD_MIN) && x <= edge &&
      taken.every(other => Math.abs(other.position - x) + 1e-8 >= spacing(id, other.id));
  }

  // Every free interval starts or ends at a border or at the edge of a reserved site.
  function autoSite(taken, id, edge, preferred, snap = false) {
    if (preferred === undefined) {
      const setback = { radar: 280, wall: 0, landmine:0, scrambler:94, flame: 94, bunker: 94, sonic: 94, mortar: 280 }[id] ?? 187;
      preferred = economy(id) ? BUILD_MIN : Math.max(BUILD_MIN, edge - setback);
    }
    const candidates = [taken.min||BUILD_MIN, edge];
    for (const site of taken) {
      const distance = spacing(id, site.id);
      candidates.push(site.position - distance, site.position + distance);
    }
    const allowed = x => validSite(taken, id, x, edge);
    if (!snap && allowed(preferred)) return preferred;
    const nearest = candidates.sort((a,b) => Math.abs(a - preferred) - Math.abs(b - preferred)).find(allowed);
    if (snap && allowed(preferred) && (nearest === undefined || Math.abs(nearest - preferred) > 8)) return preferred;
    return nearest;
  }

  // Local practice options are never commands. Resource balances and actual
  // deadlines keep running so switching off the bypass restores them.
  const practice = s => !!s.ai && !s.sandbox && s.winner === null;
  const enabled = (s, side, key) => side === 0 && practice(s) && s.modifiers?.[key] === true;
  function setModifiers(s, options) {
    if (!practice(s) || typeof options?.gold !== "boolean" || typeof options?.cooldown !== "boolean") return false;
    const { gold, cooldown, instant = false, skills = false, army = false } = options;
    if (typeof instant !== "boolean" || typeof skills !== "boolean" || typeof army !== "boolean") return false;
    if (!gold && !cooldown && !instant && !skills && !army && !s.usedModifiers) return true;
    s.modifiers = {gold, cooldown, instant, skills, army};
    const used = s.usedModifiers ??= {};
    for (const [key,active] of Object.entries(s.modifiers)) used[key] ||= active;
    if (instant) finishQueue(s, s.teams[0]);
    return true;
  }
  const freeGold = (s, side) => enabled(s, side, "gold");
  const freeSkills = (s, side) => enabled(s, side, "skills");
  const unlimitedArmy = (s, side) => enabled(s, side, "army");
  const costBasis = u => u.costBasis ?? def(u).cost * (u.stacks || 1);
  const refund = u => u.line || u.id === "base" || mobile(u.id) ? 0 : Math.floor(costBasis(u) / 2);

  // Independent per-card deadlines start when payment succeeds, not when the queue drains.
  function buyCooldown(s, side, id) {
    if (typeof id !== "string" || !catalog[id] || (side !== 0 && side !== 1)) return 0;
    if (enabled(s, side, "cooldown")) return 0;
    const seconds = (s.teams[side].buyReady?.[id] || 0) - s.time;
    return Math.max(0, Math.round(seconds * FPS) / FPS);
  }

  // The same checks drive the buy panel, AI and commands sent by a remote player.
  function makeOrder(s, side, id, position) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (typeof id !== "string" || !catalog[id]) return "单位无效";
    if(s.variant==="trial" && (catalog[id].altitude || economy(id)))return "同题挑战禁用空军和经济建筑";
    const remaining = buyCooldown(s, side, id);
    if (remaining > 0) return "生产冷却中，还需 " + Math.ceil(remaining) + " 秒";
    if (mobile(id) && !unlimitedArmy(s,side) && armyCount(s, side)+(catalog[id].slots || 1)>MAX_ARMY)
      return catalog[id].slots ? "无人母舰需要 3 个空余兵力名额" : "兵力已达上限";
    const team = s.teams[side];
    if (team.queue.length >= MAX_QUEUE) return "生产队列已满";
    if (team.gold < catalog[id].cost && !freeGold(s, side)) return "金币不足";
    const time = catalog[id].time;
    const order = { id, time, left: time };
    if (!mobile(id)) {
      const taken = sites(s, side);
      if (position === undefined) {
        position = autoSite(taken, id, team.buildEdge);
        if (position === undefined) return "建造区已满，推进占地或拆除建筑";
      }
      if (!Number.isFinite(position) || position < (taken.min||BUILD_MIN)) return "请在己方建造区内放置";
      if (position > team.buildEdge) return "地面部队占领后可建造";
      if (!validSite(taken, id, position, team.buildEdge)) return "离其他建筑太近";
      order.position = position;
    }
    return order;
  }

  function reason(s, side, id, position) {
    const order = makeOrder(s, side, id, position);
    return typeof order === "string" ? order : "";
  }

  function previewSite(s, side, id, preferred, snap = false) {
    return autoSite(sites(s, side), id, s.teams[side].buildEdge, preferred, snap) ?? null;
  }

  // Measure progress from each player's own edge. Aircraft and camera positions
  // never advance the strike line. The returned interval is always in world space.
  function front(s, side) {
    let front = 0;
    let fallback = side===s.attacker ? defensePoint(s.teams[side]) : mirror(side, s.teams[side].x);
    for (const u of s.units) {
      if (u.convoy || u.side !== side || u.y || u.hp <= 0) continue;
      const x = mirror(side, u.x);
      if (mobile(u.id) && !u.holding) front = Math.max(front, x);
      else if (u.holding || defense(u.id)) fallback = Math.max(fallback, x);
    }
    return mirror(side, front || fallback);
  }

  function strikeZone(s, side) {
    const center = mirror(side, front(s, side)) + 160;
    const start = Math.max(mapStart(s,side), Math.min(mapEnd(s,side) - STRIKE_WIDTH, center - STRIKE_WIDTH / 2));
    const left = side ? WIDTH - start - STRIKE_WIDTH : start;
    return { left, right: left + STRIKE_WIDTH };
  }

  const strikeTarget = (u, side, zone) => u.side !== side && !u.y && u.hp > 0 &&
    u.id !== "base" && u.x >= zone.left && u.x <= zone.right;

  function strikeReason(s, side) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    const team = s.teams[side];
    if (!freeSkills(s, side)) {
      if (s.time < team.strikeReadyAt) return "空袭冷却中";
      if (team.energy < 100) return "空袭能量不足";
    }
    const zone = strikeZone(s, side);
    return s.units.some(u => visible(s, side, u) && strikeTarget(u, side, zone)) ? "" : "前线没有已发现的地面目标";
  }

  // Each pass owns its hit list. Overlapping casts, including several in
  // one frame, must hit independently without double-hitting a moving unit.
  function resolveCruises(s) {
    const {radius,limit}=Tactics.skills.cruise;
    s.cruises=s.cruises.filter(m=>{
      if(s.time<m.due)return true;
      const shot={side:m.side,id:"cruise"};
      const distance=u=>Math.abs(u.x-m.x);
      const victims=s.units.filter(u=>u.side!==m.side && u.hp>0 && !u.y && !u.parachute &&
        !u.convoy && !u.returning && u.x>=m.left && u.x<=m.right && !protectedTarget(s,u));
      victims.sort((a,b)=>distance(a)-distance(b)||a.uid-b.uid);
      for(const [i,u] of victims.slice(0,limit).entries()){
        deal(s,shot,u,Tactics.cruisePower(distance(u),i,!mobile(u.id)));
      }
      if(victims.length)s.lastCombat=s.time;
      emit(s,"hit",shot,m.x,0,{radius});
      return false;
    });
    if(!s.cruises.length)delete s.cruises;
  }

  function sweep(s, team) {
    if (!team.strike) return;
    if (team.earlierStrikes) {
      team.earlierStrikes = team.earlierStrikes.filter(zone => sweepPass(s, team, zone));
      if (!team.earlierStrikes.length) delete team.earlierStrikes;
    }
    if (!sweepPass(s, team, team.strike)) team.strike = null;
  }

  // Exactly one strip lands every four ticks, from 1.4 s through 3.0 s.
  function sweepPass(s, team, zone) {
    const age = Math.round((s.time - zone.start) * FPS);
    if (age >= 3.8 * FPS) return false;
    const index = (age - 1.4 * FPS) / 4;
    if (!Number.isInteger(index) || index < 0 || index >= STRIKE_BOMBS) return true;
    for (const u of s.units) {
      if (!strikeTarget(u, team.side, zone) || zone.hits?.[u.uid]) continue;
      const offset = team.side ? zone.right - u.x : u.x - zone.left;
      const strip = Math.floor((offset + 1e-8) / (STRIKE_WIDTH / STRIKE_BOMBS));
      if (Math.min(strip, STRIKE_BOMBS - 1) !== index) continue;
      deal(s,{id:"strike",side:team.side},u,Math.min(u.hp-1,70, Math.round(u.maxHp * .16)));
      (zone.hits ??= {})[u.uid] = true;
      s.lastCombat = s.time;
    }
    return true;
  }

  function command(s, side, action) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (action?.modifiers !== undefined || action?.gold !== undefined || action?.cooldown !== undefined ||
        action?.army !== undefined || action?.unlimitedArmy !== undefined ||
        action?.instant !== undefined || action?.skills !== undefined || action?.freeSkills !== undefined ||
        action?.freeGold !== undefined || action?.costBasis !== undefined || action?.usedModifiers !== undefined) return "指令无效";
    if (action?.wave !== undefined && (action.type !== "attack" ||
        (action.wave !== "main" && action.wave !== "raid") || action.ids !== undefined ||
        action.target !== undefined || action.position !== undefined || action.id !== undefined)) return "指令无效";
    if (action?.type === "skill") {
      const result = Tactics.command(s, side, action);
      if (!result && action.id !== "strike") {
        const totals = s.teams[side].stats.skills;
        totals[action.id] = (totals[action.id] || 0) + 1;
        milestone(s,side,"发动" + Tactics.skills[action.id].name);
      }
      return result;
    }
    if (action && action.type === "strike") {
      const error = strikeReason(s, side);
      if (error) return error;
      const team = s.teams[side];
      if (!freeSkills(s, side)) team.energy = 0;
      team.strikeReadyAt = (s.tick + cooldownFor(s,side,40)*FPS) / FPS;
      if (team.strike) (team.earlierStrikes ??= []).push(team.strike);
      team.strike = { start: s.time, ...strikeZone(s, side) };
      team.stats.skills.strike = (team.stats.skills.strike || 0) + 1;
      milestone(s,side,"发动空袭");
      s.lastCombat = s.time;
      return "";
    }
    if (action && action.type === "buy") {
      const id = action.id;
      const order = makeOrder(s, side, id, action.position);
      if (typeof order === "string") return order;
      const team = s.teams[side];
      const paid = freeGold(s, side) ? 0 : catalog[id].cost;
      if (!paid && !mobile(id)) order.costBasis = 0;
      team.gold -= paid;
      const stats = team.stats;
      stats.spent += paid;
      stats.orders[id] = (stats.orders[id] || 0) + 1;
      if (stats.orders[id] === 1) milestone(s,side,"首次生产" + catalog[id].name);
      team.buyReady[id] = (s.tick + cooldownFor(s,side,catalog[id].cooldown) * FPS) / FPS;
      team.queue.push(order);
      if (mobile(id)) stats.peakArmy = Math.max(stats.peakArmy,armyCount(s,side));
      if (!mobile(id)) clearSite(s, side, order);
      if (enabled(s, side, "instant")) finishQueue(s, team);
      return "";
    }
    if (action?.type === "retreat") {
      if (action.ids !== undefined || action.target !== undefined || action.position !== undefined ||
          action.id !== undefined) return "全军撤退无需指定目标";
      const team = s.teams[side];
      // Squads arrive in creation order. The last ID includes every wave
      // airborne at this command, but excludes subsequent reinforcements.
      const dropId = team.drop?.units.at(-1)?.squadId;
      const troops = s.units.filter(u => u.side === side && !u.convoy && u.hp > 0 && mobile(u.id));
      if (!troops.length && dropId == null) return "没有可撤退的部队";
      if (troops.some(u => u.retreatLine !== activeLine(team) || u.counterUid) || dropId > (team.retreatDropId ?? -1)) {
        if (dropId != null) team.retreatDropId = dropId;
        withdraw(s,side,troops);
        const line = team.line;
        milestone(s,side,team.forward ? "全军撤回前哨防线" : team.entry ? "全军撤回集结点" : line > 3 ? "全军撤回基地" : s.shortMap?"全军撤回末线":"全军撤回第 " + line + " 道防线");
      }
      return "";
    }
    if (action?.type === "charge") {
      if (action.ids !== undefined || action.target !== undefined || action.position !== undefined) return "冲锋无需指定目标";
      const groups = chargeGroups(s,side);
      if (!groups.size) return "没有待命的自爆部队";
      const error = orderTroops(s,side,{type:"charge",ids:[...groups.values()]});
      if (!error) milestone(s,side,"自爆冲锋 · " + groups.size + " 队");
      return error;
    }
    if(action?.type==="unload" || action?.type==="delay"){
      const ids=action.ids;
      if(!Array.isArray(ids) || !ids.length || ids.length>(unlimitedArmy(s,side)?s.units.length:MAX_ARMY) ||
          !ids.every(Number.isSafeInteger))return "请选择己方部队";
      const chosen=new Set(groupIds(s,side,ids));
      let done=false;
      for(const u of s.units){
        if(!chosen.has(u.uid) || u.hp<=0 || u.convoy || !mobile(u.id))continue;
        if(action.type==="unload"){
          if(u.id==="apc" && !u.empty && (unlimitedArmy(s,side) || armyCount(s,side)+2<=MAX_ARMY)){
            unload(s,u);
            done=true;
          }
        }else if(!def(u).flyby && !def(u).rammer){
          clearOrders(u);
          u.guard=true;
          u.depart=s.tick+2*FPS;
          done=true;
        }
      }
      return done?"":action.type==="delay"?"没有可指挥的部队":"需要载员运兵车和两个兵力空位";
    }
    if (action?.type === "attack" || action?.type === "move") return orderTroops(s, side, action);
    if (action && action.type === "sell") {
      const index = s.units.findIndex(u => u.uid === action.uid && u.side === side && !mobile(u.id));
      if (index < 0) return "仅可拆除己方已建建筑";
      if (s.units[index].line) return "初始防线不可拆除";
      const [u] = s.units.splice(index, 1);
      if (!s.sandbox && isTower(u.id)) advanceLines(s);
      const amount = refund(u);
      s.teams[side].gold += amount;
      if (economy(u.id)) refreshEconomy(s,side);
      emit(s, "sell", u, u.x, u.y, { amount });
      return "";
    }
    return "指令无效";
  }

  function clearOrders(u) {
    delete u.depart;
    if (def(u).rammer) {
      delete u.ramming;
      delete u.ramUid;
      u.diveAngle=0;
    }
    delete u.raidWait;
    delete u.followUid;
    delete u.followX;
    delete u.station;
    delete u.pace;
    delete u.post;
    delete u.counterUid;
    delete u.onGuardSince;
    delete u.returnX;
    delete u.intercept;
    delete u.guard;
    delete u.destination;
    delete u.focusUid;
    delete u.retreating;
    delete u.retreatLine;
  }

  const hqOnly = (s,team) => !s.sandbox && defensePoint(team) === undefined;

  // Recalled jets leave the combat lane at the friendly strip, then land
  // beside HQ. Normal, uninterrupted sorties still cycle from the front.
  function hangar(s,u) {
    if(mapStart(s,u.side))return mirror(u.side,mapStart(s,u.side)+190+100*(u.uid%8));
    if (hqOnly(s,s.teams[u.side])) return reservePosition(s,u,190);
    const bays=Array(8).fill(0);
    for(const other of s.units) {
      if(other===u || !other.holding || other.side!==u.side || !def(other).flyby)continue;
      const x=mirror(u.side,other.destination ?? other.x);
      const bay=Math.round((x-190)/100);
      if(bay>=0 && bay<bays.length)bays[bay]++;
    }
    return mirror(u.side,190+100*bays.indexOf(Math.min(...bays)));
  }

  // Retreat follows the surviving defensive line, not the foremost plot of
  // captured land. Preserve a fresh reserve's first deployment bonus. The
  // line marker stays on sentries after arrival until explicitly reassigned.
  function withdraw(s,side,troops) {
    const line = activeLine(s.teams[side]);
    const front = (defensePoint(s.teams[side]) ?? (s.relay?RELAY.edge+345:345)) - 40;
    const ranks = new Map();
    for (const u of troops) {
      clearOrders(u);
      u.retreatLine = line;
      u.retreating = true;
      if (def(u).flyby) {
        // Aircraft already in turnaround keep their original return clock.
        if (u.holding) u.destination=hangar(s,u);
        else if (!u.returning) u.destination=mirror(side,Math.min(mirror(side,u.x),staging(s,side)+210));
        continue;
      }
      const lane = rankLane(u,60);
      if (!ranks.has(lane)) ranks.set(lane,[]);
      ranks.get(lane).push(u);
    }
    for (const rank of ranks.values()) {
      rank.sort((a,b) => Number(!!def(b).suicide) - Number(!!def(a).suicide) ||
        mirror(side,a.x)-mirror(side,b.x));
      const span = rank.reduce((n,u) => n+def(u).width+6,0);
      const scale = Math.min(1,(front-130-mapStart(s,side))/span,720/span);
      let x = front-span*scale-Math.min((rank[0].file||0)*18,Math.max(0,front-span*scale-95));
      for (const u of rank) {
        const width = (def(u).width+6)*scale;
        u.destination = mirror(side,x+width/2);
        x += width;
      }
    }
  }

  // Coordinates in orders are always measured from the player's left edge.
  // A unit receives deployment energy only when it leaves the original reserve.
  function orderTroops(s, side, action) {
    const moving = action.type === "move";
    const raid = action.wave === "raid";
    const skipFlybys = moving || action.wave === "main";
    if (moving && (!Number.isFinite(action.position) || action.position < mapStart(s,side) || action.position > mapEnd(s,side))) return "请选择地图内的目的地";
    const ids = action.ids;
    // After the modifier is switched off, every existing squad still accepts
    // orders. Keep the original packet bound for both sides in LAN matches.
    const selectionLimit = side === 0 && practice(s) && s.usedModifiers?.army ? s.units.length : MAX_ARMY;
    if ((moving || ids !== undefined) && (!Array.isArray(ids) || !ids.length ||
        ids.length > selectionLimit || !ids.every(Number.isSafeInteger))) return "请选择己方部队";
    const selected = ids && new Set(groupIds(s, side, ids));
    let group = raid ? raidReady(s,side) : s.units.filter(u => u.side === side && !u.convoy && u.hp > 0 && mobile(u.id) && !u.returning && !u.raidWait &&
      (selected ? selected.has(u.uid) : !def(u).suicide) &&
      (!skipFlybys || !def(u).flyby));
    if (raid && !group.length) return "没有待命的掠袭机";
    const allOut = action.type === "attack" && !raid && !ids && action.target === undefined;
    const releaseDrop = allOut && s.teams[side].retreatDropId != null;
    if (!group.length && !releaseDrop) return moving ? "高速飞机只能出击" : "没有可指挥的部队";
    const target = action.target;
    if (target !== undefined) {
      const victim=!moving && s.units.find(u => u.side !== side && u.uid === target &&
        !u.returning && visible(s, side, u));
      if (!victim) return "目标已失去视野";
      // A mixed selection may still focus its regular AA on a passing jet.
      // Leave the rammers on their existing orders, including reserve duty.
      if (def(victim).flyby) {
        group=group.filter(u=>!def(u).rammer);
        if (!group.length) return "神风突击机无法锁定掠袭机";
      }
    }
    const recruits = allOut && group.some(escortTank) ? chargeGroups(s,side) : null;
    if (allOut && !releaseDrop && !(recruits && chargeStatus(s,side,recruits).canJoin) &&
        !group.some(u => u.holding || u.guard || u.destination !== undefined || u.focusUid || u.counterUid)) {
      return "全军已在进攻";
    }
    if (releaseDrop) delete s.teams[side].retreatDropId;
    // Keep the march order within each altitude and leave room for long hulls.
    const ranks = new Map();
    const sent = new Set();
    const fighters = raid && group.filter(u => u.id === "fighter");
    for (const u of group) {
      clearOrders(u);
      if (s.counterFire) delete s.counterFire[-u.uid];
      if (raid && def(u).bombCount && waitForEscort(s,u,fighters)) continue;
      if (deploy(u)) sent.add(unitKey(u));
      if (!moving && def(u).rammer) u.ramming=true;
      if (target !== undefined) u.focusUid = target;
      if (moving) {
        const lane = rankLane(u,60);
        if (!ranks.has(lane)) ranks.set(lane, []);
        ranks.get(lane).push(u);
      }
    }
    if (recruits?.size) formColumn(s,side,recruits);
    recharge(s.teams[side],7 * sent.size);
    if (action.type === "attack" && sent.size >= 3) milestone(s,side,"派出 " + sent.size + " 队增援");
    for (const rank of ranks.values()) {
      rank.sort((a,b) => mirror(side, a.x) - mirror(side, b.x));
      const widths = rank.map(u => def(u).width + 5);
      const span = widths.reduce((a,b) => a+b, 0);
      const scale = Math.min(1, 620 / span);
      let pos = Math.max(mapStart(s,side)+90, Math.min(mapEnd(s,side) - 90 - span * scale, action.position - (ranks.size > 1 ? (rank[0].file||0)*18 : 0) - span * scale / 2));
      rank.forEach((u,i) => {
        u.destination = mirror(side, pos + widths[i] * scale / 2);
        pos += widths[i] * scale;
      });
    }
    return "";
  }

  // Find a nearby gap for one reserve. Only affected units move when a new site is marked.
  // Large armies can compress their formation, but never use the far side as a staging area.
  function reservePosition(s, u, preferred, padding = 0) {
    const obstacles = [];
    if (!u.y) {
      for (const site of sites(s, u.side)) {
        obstacles.push({ x: site.position, radius: troopClearance(u.id, site.id), weight: 10000 });
      }
    }
    for (const ally of s.units) {
      if (ally === u || ally.returning || ally.side !== u.side || !mobile(ally.id)) continue;
      if ((ally.file||0)!==(u.file||0))continue;
      if (Math.abs(ally.y - u.y) >= (def(ally).group === "fleet" || def(u).group === "fleet" ? 54 : 32)) continue;
      obstacles.push({ x: mirror(u.side, ally.station ?? ally.x),
        radius: (def(u).width + def(ally).width) / 2 + 8, weight: 100 });
    }
    let best = Infinity;
    let position;
    const team = s.teams[u.side];
    const atHQ = hqOnly(s,team);
    const anchor = staging(s,u.side);
    const rear = def(u).suicide;
    // Keep new defenders inside the last foothold. A full squad or a large
    // aircraft may have to share space when the enemy reaches the HQ.
    const start = atHQ ? mirror(u.side,team.x) : rear ? Math.max(mapStart(s,u.side)+122,anchor - 300) : anchor + 190;
    const limit = atHQ ? Math.min(team.buildEdge,(s.relay?RELAY.edge:0)+345) : rear ? anchor + 320 :
      team.forward ? Math.min(team.buildEdge,anchor+890) : anchor + 890;
    const end=team.entry?Math.min(team.buildEdge,limit):limit;
    const extent = Math.min(def(u).width / 2 + padding, (end - start) / 2);
    for (let x = start + extent; x <= end - extent; x += 3) {
      let score = Math.abs(x - preferred);
      for (const o of obstacles) {
        const overlap = o.radius + padding - Math.abs(x - o.x);
        if (overlap > 0) score += overlap * overlap * o.weight;
      }
      if (score < best) {
        best = score;
        position = x;
      }
    }
    return mirror(u.side, position);
  }

  function clearSite(s, side, order) {
    for (const u of s.units) {
      if (u.side !== side || !u.holding || u.y || u.post !== undefined || u.retreating || u.followUid) continue;
      const local = mirror(side, u.station ?? u.x);
      if (Math.abs(local - order.position) >= troopClearance(u.id, order.id)) continue;
      u.station = reservePosition(s, u, local);
      if (u.returnX !== undefined) u.returnX = u.station;
      u.pace = Math.max(def(u).speed, Math.abs(u.station - u.x) / (order.time * .6));
    }
  }

  const staging = (s,side) => Math.max(mapStart(s,side), (defensePoint(s.teams[side]) ?? 700) - 700);

  // Four mines and two workshops operate at their nominal yield. Later
  // purchases still help but a factory chain cannot multiply output indefinitely.
  // The final band is linear too. A late site is always worth building,
  // even if both players already have large consolidated facilities.
  const mineYield = n => 3*n + 3*Math.min(n,12) + 4*Math.min(n,4);
  const factoryYield = n => 2*n + Math.min(n,6) + Math.min(n,2);
  const incomeFor = (mines,factories) => 12 + mineYield(mines) + factoryYield(factories);
  const rateFor = n => 1 + catalog.factory.productionBonus * Math.min(n,2) +
    .26 * Math.max(0,Math.min(n,6)-2) + .1 * Math.max(0,n-6);

  function refreshEconomy(s,side) {
    const team = s.teams[side];
    const buildings = s.units.filter(u => u.side === side && economy(u.id));
    buildings.sort((a,b) => a.slot-b.slot);
    let mines=0, factories=0;
    for (const u of buildings) {
      if (u.hp <= 0 || u.empUntil > s.time) {
        u.income=0;
        if (u.id==="factory") u.rateBonus=0;
        continue;
      }
      const old = incomeOf(s,side,mines,factories);
      if (u.id === "mine") mines += u.stacks || 1;
      else {
        const prior=rateFor(factories);
        factories += u.stacks || 1;
        u.rateBonus=(rateFor(factories)-prior)*(side===s.attacker?SIEGE.production:1);
      }
      u.income = incomeOf(s,side,mines,factories) - old;
    }
    team.income = s.variant==="trial"?0:incomeOf(s,side,mines,factories);
    team.stats.peakIncome = Math.max(team.stats.peakIncome,team.income);
  }

  function consolidate(s,u) {
    const team = s.teams[u.side];
    // Each group of eight keeps its own site. Later purchases start a new
    // group, but all groups still share the same marginal income curve.
    while (!s.sandbox && u.level < MAX_INDUSTRY_LEVEL) {
      const i = s.units.findIndex(v => v !== u && u.side === v.side && v.hp > 0 &&
        v.id === u.id && v.level === u.level);
      if (i < 0) break;
      const other = s.units[i];
      // The rear building keeps its identity. Carry actual damage, EMP and
      // ongoing burns through every step of a chain of merges.
      const keep = u.slot < other.slot ? u : other;
      const removed = keep === u ? other : u;
      s.units.splice(s.units.indexOf(removed),1);
      // Combine actual payments before increasing the stack count. Ordinary
      // buildings without a free component keep their original object shape.
      if (keep.costBasis !== undefined || removed.costBasis !== undefined)
        keep.costBasis = costBasis(keep) + costBasis(removed);
      keep.stacks += removed.stacks;
      keep.level++;
      keep.maxHp += removed.maxHp;
      keep.hp += removed.hp;
      for (const effect of ["empUntil","disabledUntil","burnUntil"]) {
        if (removed[effect] > (keep[effect] || 0)) {
          keep[effect] = removed[effect];
          if (effect==="burnUntil") keep.burnSource=removed.burnSource;
        }
      }
      const taken = sites(s,u.side).filter(site => site.position !== keep.slot);
      taken.min=mapStart(s,u.side)+BUILD_MIN;
      const slot = autoSite(taken,u.id,team.buildEdge,BUILD_MIN);
      if (slot != null && slot < keep.slot) {
        keep.slot = slot;
        keep.x = mirror(keep.side,slot);
      }
      team.stats.merged++;
      emit(s,"merge",keep,keep.x,0,{level:keep.level});
      if (keep.level === MAX_INDUSTRY_LEVEL) milestone(s,u.side,def(keep).name + "合并至 " + keep.level + " 级");
      u = keep;
    }
    refreshEconomy(s,u.side);
    return u;
  }

  function spawn(s, side, id, position, holding = mobile(id), paid) {
    const d = catalog[id];
    // An instant purchase can occur on the opening frame, before tick one.
    const reinforcement = s.tick > 0 || enabled(s, side, "instant");
    const u = {
      uid: s.nextUid++, side, id, x: 0, y: d.altitude, hp: d.hp, maxHp: d.hp,
      cooldown: .25, holding, moving: false,
    };
    if(d.trapPower)u.armedAt=s.time+1;
    if(d.chargeSeconds)u.capacitor=0;
    if(armored(d)){
      const sizes=[0,0,0];
      for(const v of s.units)if(v.side===side && v.hp>0 && armored(def(v)) &&
          !!def(v).arc===!!d.arc && (v.holding || Math.abs(mirror(side,v.x)-s.teams[side].buildEdge)<400))
        sizes[v.file||0]+=v.id===id?4:1;
      const file=sizes.indexOf(Math.min(...sizes));
      if(file)u.file=file;
    }
    if(d.droneCap)Object.assign(u,{drones:d.droneCap,inFlight:0,rebuild:0});
    if (!mobile(id)) {
      if (paid !== undefined) u.costBasis = paid;
      u.slot = position;
      u.x = mirror(side, position);
      if (economy(id)) { u.level=0; u.stacks=1; }
    } else if (holding) {
      u.x = reservePosition(s, u, position ?? (staging(s,side) + (d.flyby ? 240 : targetClass(u) === "inf" ? 488 : 400) - (u.file||0)*18));
      // Opening garrisons stay at home. Reinforcements defend automatically
      // without spending their first player-directed deployment bonus.
      if (reinforcement && !d.flyby && !d.suicide) u.post = u.x;
    } else {
      u.x = mirror(side, position);
    }
    s.units.push(u);
    if (reinforcement) emit(s, "spawn", u, u.x, u.y);
    if (economy(id)) return consolidate(s,u);
    return u;
  }

  // Posts follow captured land, never an aircraft or the defenders themselves.
  // Assign the same order on both sides, keeping members of a squad together.
  function setPosts(s, team) {
    const lines = new Map();
    for (const u of s.units) {
      if (u.side !== team.side || u.post === undefined) continue;
      const lane = rankLane(u,64);
      if (!lines.has(lane)) lines.set(lane, []);
      lines.get(lane).push(u);
    }
    if (!lines.size) return;
    const edge = team.rallyUntil > s.time ? Math.min(team.buildEdge,team.rallyEdge) : team.buildEdge;
    const ground = sites(s, team.side).sort((a, b) => b.position - a.position);
    const depth = d => d.droneCap ? 240 : d.heal ? 105 : d.arc || d.range >= 300 ? 125 : d.kind === "inf" && d.range > 140 ? 32 : 0;
    for (const [lane, units] of lines) {
      units.sort((a,b) => depth(def(a)) - depth(def(b)) || unitKey(a) - unitKey(b) || b.uid - a.uid);
      const front=edge+Math.min(0,lane)*18;
      let rear = front;
      for (const u of units) {
        const d = def(u);
        let x = Math.min(rear, front - depth(d)) - d.width / 2;
        if (lane<=0) {
          for (const site of ground) {
            const distance = (catalog[site.id].width + d.width) / 2 + 5;
            if (Math.abs(x - site.position) < distance) x = site.position - distance;
          }
        }
        u.post = mirror(team.side, x);
        rear = armored(d)?x-d.width*.13:x-d.width/2-6;
      }
      // A dense line may share ground with fortifications. Compress the
      // formation instead of sending its rear ranks off the map.
      const space = Math.min(s.sandbox ? 590 : 880, edge - 165);
      if (edge - rear > space) {
        const scale = space / units.reduce((sum, u) => sum + def(u).width + 6, 0);
        rear = front;
        for (const u of units) {
          const width = (def(u).width + 6) * Math.min(1, scale);
          u.post = mirror(team.side, rear - width / 2);
          rear -= width;
        }
      }
    }
  }

  function productionRate(s, side) {
    let factories = 0;
    for (const u of s.units) {
      if (u.side === side && u.hp > 0 && u.id === "factory" && !(u.empUntil > s.time)) factories += u.stacks || 1;
    }
    return (swapSupport(s,side)?0.5:0)+rateFor(factories)*(s.attacker===side?SIEGE.production:1);
  }

  function production(s, team) {
    if (s.tick % FPS === 0) {
      team.gold += team.income;
      team.stats.earned += team.income;
      recharge(team,1);
      for (const u of s.units) {
        if (u.side === team.side && u.income) emit(s, "income", u, u.x, u.y, { amount: u.income });
      }
    }
    const order = team.queue[0];
    if (!order) return;
    order.left -= productionRate(s, team.side) / FPS;
    if (order.left < 1e-8) finishOrder(s, team);
  }

  // Complete paid orders in order, leaving later building sites reserved
  // until their turn. Do not advance time, collect income or tick the AI.
  function finishQueue(s, team) {
    if (!team.queue.length) return;
    while (team.queue.length) finishOrder(s, team);
    advanceLines(s);
    setPosts(s, team);
    updateVision(s);
  }

  function finishOrder(s, team) {
    const order = team.queue.shift();
    const d = catalog[order.id];
    if (d.squad) {
      const squadId = s.nextUid;
      // Find a contiguous gap first. When the home line fills up the
      // ordinary reserve solver can still place members individually.
      const spacing = d.width + 8;
      const half = (d.squad - 1) / 2;
      const center = mirror(team.side, reservePosition(s, {side:team.side, id:d.id, y:0}, staging(s,team.side)+490, half * spacing));
      for (let i = 0; i < d.squad; i++) {
        const member = spawn(s, team.side, order.id, center + (i - half) * spacing);
        member.squadId = squadId;
        member.cooldown += i * .1;
      }
    } else spawn(s, team.side, order.id, order.position, mobile(order.id), order.costBasis);
  }

  function fieldSupport(s,u){
    if(u.id==="listener"){
      u.setup=u.moving || u.disabledUntil>s.time ? 0 : Math.min(3,(u.setup||0)+1/FPS);
      return;
    }
    if(u.id!=="engineer" || u.smoked>s.time+1e-8 || u.disabledUntil>s.time || (u.holding && u.x!==u.post) || u.retreating)return;
    if(!u.guard && !(u.holding && u.post!==undefined) && !s.units.some(v=>v.side!==u.side && !v.y && Math.abs(u.x-v.x)<220 && visible(s,u.side,v)))return;
    s.smoke??=[];
    if(s.smoke.some(p=>!p.airdrop && p.until+5>s.time+1e-8 && Math.abs(p.x-u.x)<175))return;
    for(const v of s.units)if(unitKey(v)===unitKey(u))v.smoked=s.time+10;
    s.smoke.push({x:u.x,until:s.time+5});
    milestone(s,u.side,"施放烟幕");
  }

  function intercept(s,shot){
    if(shot.arcFrom===undefined)return false;
    let tower,laser;
    for(const u of s.units){
      if(u.side===shot.side || u.hp<=0 || u.disabledUntil>s.time)continue;
      if(u.id!=="listener" && u.id!=="interceptor" && u.id!=="aegis")continue;
      if(Math.abs(u.x-shot.x)>def(u).range)continue;
      if(u.id==="listener"){
        if(u.setup>=2.999 && !u.moving)s.teams[u.side].echo={x:Math.floor(shot.arcFrom/240)*240+120,until:s.time+4};
      }else if(u.id==="aegis"){
        if(!laser && u.cooldown<=1e-8 && !(u.stoppedUntil>s.time) && !(u.empUntil>s.time))laser=u;
      }else if(!tower && u.cooldown<=1e-8)tower=u;
    }
    // A single projectile consumes exactly one interception. Save mobile
    // heat capacity when a fixed battery can handle the round.
    const gun=tower||laser;
    if(!gun)return false;
    const d=def(gun);
    gun.cooldown=d.reload;
    if(d.blockBurst){
      gun.heat=(gun.heat||0)+1;
      if(gun.heat>=d.blockBurst)gun.cooldown=d.vent;
    }
    gun.blocks=(gun.blocks||0)+1;
    gun.blockX=shot.x;
    gun.blockAt=s.time;
    return true;
  }

  function target(s, u, d, range, collision=false) {
    let chosen = null;
    let best = Infinity;
    const priority = u.focusUid ?? u.counterUid ?? u.tankLock;
    // A missile tower can reach farther on the ground than in the air.
    const groundReach = u.groundRange ?? d.groundRange ?? range;
    for (const other of vicinity(u, Math.max(range,groundReach), d.droneCap)) {
      if ((other.id==="landmine" && !d.arc) || other.side === u.side || other.returning || (other.y && !d.air) || (!other.y && d.airOnly)) continue;
      if (u.counterUid && !mobile(other.id) && !def(other).damage) continue;
      if(other.motherUid && (d.droneCap || other.hp<=0))continue;
      if (other.line && protectedTarget(s,other)) continue;
      if (d.rammer && (other.hp<=0 || (collision && def(other).flyby))) continue;
      if ((d.flyby || d.rammer) && (other.x - u.x) * (u.side ? -1 : 1) < 0) {
        // A moving target can cross under the nose during the last tick.
        // Finish an ongoing dive within contact distance, never turn back.
        if (!collision || other.uid!==u.ramUid || Math.abs(other.x-u.x)>d.ramRange) continue;
      }
      // Home reserves do not trade fire across the opening neutral strip.
      if (!u.counterUid && (!def(u).speed || u.holding) && (other.holding || !mobile(other.id)) &&
          mirror(u.side, u.x) <= (s.sandbox ? 890 : BUILD_MAX) &&
          mirror(other.side, other.x) <= (s.sandbox ? 890 : BUILD_MAX)) continue;
      const distance = Math.abs(other.x - u.x);
      // Mirrored coordinates can differ by a few ulps at exact range.
      const reach = other.y ? range : groundReach;
      if (distance > reach + 1e-8) continue;
      // Fixed guns only use the extra reach against revealed shooters,
      // so they cannot take free opening volleys at advancing tanks.
      if (u.openingRange && distance>u.openingRange && !(other.firedUntil>s.time)) continue;
      if (!visible(s, u.side, other)) continue;
      // A squad should suppress several targets, not waste every pulse
      // disabling the same tank. An explicit focus order still takes priority.
      const covered = d.id==="psychic" && (other.disabledUntil>s.time+.2 ||
        s.shots.some(p=>p.id==="psychic" && p.side===u.side && p.uid===other.uid));
      // Guided dual-purpose weapons may bypass automatic retaliation, never manual focus.
      const score = other.uid === u.focusUid ? -Infinity :
        d.counterBattery && Tactics.fireSupport(other.id) && (other.firedUntil>s.time || distance<=groundReach*.75)
          ? distance - 4*groundReach :
        (covered ? 4*range : 0) + (other.uid===priority ? -2*range :
          distance - (other.convoy?range*.8:0) - (!u.counterUid && targetClass(other)===d.priority ? range : 0));
      if (score < best) {
        best = score;
        chosen = other;
      }
    }
    const hq = s.teams[1 - u.side];
    if (chosen && priority !== hq.uid) return chosen;
    if ((d.flyby || d.rammer) && (hq.x - u.x) * (u.side ? -1 : 1) < 0) return null;
    return !d.airOnly && !protectedTarget(s,hq) && Math.abs(hq.x - u.x) <= groundReach && visible(s,u.side,hq) ? hq : chosen;
  }

  // The second rank can fire from behind the first. Close-range troops can pass artillery.
  function rankAhead(s, u, d) {
    if (u.holding || !d.speed || d.kind==="inf") return null;
    let nearest = null;
    let closest = Infinity;
    for (const ally of vicinity(u, 160)) {
      if (ally.side !== u.side || ally.parachute || ally.motherUid || ally.holding || ally.guard || ally.destination !== undefined ||
          !mobile(ally.id) || def(ally).flyby || def(ally).rammer) continue;
      if (Math.abs(ally.y - u.y) >= (def(ally).group === "fleet" || d.group === "fleet" ? 54 : 32)) continue;
      if ((ally.file||0)!==(u.file||0))continue;
      if (def(ally).heal && ally.id !== u.id) continue;
      if (armored(d) && d.speed>def(ally).speed)continue;
      const gap = (ally.x - u.x) * (u.side ? -1 : 1);
      const packed = d.squad > 3 && u.squadId != null && u.squadId === ally.squadId;
      const spacing=armored(d) && armored(def(ally)) ? .23 : packed ? .3 : .45;
      if (gap <= 0 || gap >= closest || gap >= (d.width + def(ally).width)*spacing) continue;
      nearest = ally;
      closest = gap;
    }
    return nearest;
  }

  function aid(s, u, d) {
    let patient = null;
    let front = 0;
    for (const ally of s.units) {
      if (ally.convoy || ally === u || ally.hp <= 0 || ally.side !== u.side || ally.returning || ally.parachute || ally.motherUid || ally.id === u.id) continue;
      if (u.id === "support" && !ally.y) continue;
      if (mobile(ally.id) && !def(ally).flyby && !ally.holding) front = Math.max(front, mirror(u.side, ally.x));
      if (ally.hp >= ally.maxHp || Math.abs(ally.x - u.x) > d.range) continue;
      if (u.id === "medic" && targetClass(ally) !== "inf") continue;
      if (!patient || patient.hp - patient.maxHp > ally.hp - ally.maxHp) patient = ally;
    }
    if (patient && u.cooldown <= 0 && !(u.disabledUntil > s.time)) {
      const restored = Math.min(patient.maxHp-patient.hp,d.heal);
      patient.hp += restored;
      recordRepair(s,u.side,u.id,restored);
      emit(s, "heal", u, u.x + (u.side ? -1 : 1) * d.width * (d.offset || 0),
        u.y + d.muzzle, { tx: patient.x, ty: patient.y + 20 });
      u.cooldown = d.reload;
    }
    u.moving = !!d.speed && !u.holding && front - mirror(u.side, u.x) > 68 && !rankAhead(s, u, d);
  }

  const wingBomb={...catalog.carrier,blast:true,splash:catalog.carrier.wingRadius};
  const weapon = shot => shot.wingBomb ? wingBomb : shot.secondary ? def(shot).secondary : def(shot);
  function firepower(s, u, d, damage=d.damage) {
    let boost=1, reduction=0;
    for(const v of s.units){
      if(v.hp<=0 || v.empUntil>s.time)continue;
      if(v.side===u.side){
        if(v.id==="radar")boost=1.15;
      }else if(v.id==="scrambler" && u.id!=="base" && Math.abs(v.x-u.x)<=catalog.scrambler.range){
        reduction=catalog.scrambler.suppression;
      }
      if(boost>1 && reduction)break;
    }
    return damage*boost*(1-reduction);
  }

  // Freeze a single exposure window on the first exchange of each sortie.
  // A camera pan or another AA battery cannot extend the flight path.
  function startPass(u) {
    if (!u.y || u.holding || u.returning || u.passEnd != null || !catalog[u.id]?.flyby) return;
    u.passEnd = Math.min(WIDTH,mirror(u.side,u.x)+SCREEN);
  }
  function finishPass(s,u) {
    u.moving = false;
    u.returning = true;
    u.returnAt = s.time + def(u).turnaround;
    if (u.retreating) {
      delete u.destination;
      u.earlyReturn = true;
    }
  }

  // The first engagement starts a single screen of exposure. Consume actual
  // travel in either direction. Resuming an attack uses only the unused part.
  function turnBack(s,u,local,speed) {
    const remaining = u.passEnd == null ? Infinity : Math.max(0,u.passEnd-local);
    const dx = u.destination-u.x;
    const step = Math.min(Math.abs(dx),remaining,speed/FPS);
    u.x += Math.sign(dx)*step;
    u.moving = true;
    if (u.passEnd != null) u.passEnd = mirror(u.side,u.x)+(remaining-step);
    if (step >= remaining || step >= Math.abs(dx)) finishPass(s,u);
  }
  // Preview the beam at launch and trace it again at impact so moving
  // columns can enter or leave the path without a full-length flash.
  function groundRay(s, side, origin, end, penetration, hit) {
    const left=Math.min(origin,end), right=Math.max(origin,end);
    const targets=[...s.units,s.teams[1-side]].filter(u=>u.side!==side && u.hp>0 &&
      !u.y && u.x>=left && u.x<=right && !protectedTarget(s,u));
    if (penetration) targets.sort((a,b)=>Math.abs(a.x-origin)-Math.abs(b.x-origin) || a.uid-b.uid);
    let spent=0;
    for (const u of targets) {
      if (hit) hit(u,penetration ? penetration[spent] : 1);
      if (!penetration) continue;
      spent+=escortTank(u) ? 2 : 1;
      if (spent>=penetration.length) return u.x;
    }
    return end;
  }

  function launch(s, u, victim, x, y, tx, ty, power, jumps, d = def(u)) {
    startPass(u);
    startPass(victim);
    s.lastCombat = s.time;
    if (u.maxHp) {
      u.firedUntil = s.time + 4;
      u.firedAt = victim.x ?? tx;
    }
    const duration = d.bombCount ? .5 : u.id === "zeppelin" ? .58
      : d.arc ? .39 + Math.abs(tx - x) / 820 : d.blast ? .09 + Math.abs(tx - x) / 1170
      : d.automatic ? .1 : d.missile ? .15 + Math.abs(tx - x) / 840
      : d.effect === "laser" || d.effect === "flame" ? .22 : .13;
    const homing = d.effect === "missile" || d.homing;
    if (!homing && victim.y && !victim.holding && def(victim).flyby) {
      const direction = victim.retreating && victim.destination !== undefined ?
        Math.sign(victim.destination-victim.x) : victim.side ? -1 : 1;
      tx += direction * def(victim).speed * duration;
      tx = Math.min(WIDTH, Math.max(0, tx));
    }
    if (!homing && victim.ramming && !victim.retreating) {
      // Aim AA tracers at the diving plane, including its change in height.
      const lead = duration * (victim.convoy ? 78 : def(victim).speed * (victim.slowUntil > s.time ? .45 : 1));
      const angle = victim.diveAngle || 0;
      tx = Math.min(WIDTH, Math.max(0, tx + (victim.side ? -1 : 1) * lead * Math.cos(angle)));
      ty = Math.max(1, ty - lead * Math.sin(angle));
    }
    // Shells land at a fixed point. Lead a moving ground target, but don't
    // follow it if it stops or reverses after the gun fires.
    if ((d.blast || d.id==="zeppelin") && !victim.y && !d.effect) {
      const goal = travelGoal(victim) ?? victim.station;
      if (goal !== undefined || (victim.moving && !victim.guard)) {
        const dir = goal !== undefined ? Math.sign(goal - victim.x) : victim.side ? -1 : 1;
        const lead = duration * (victim.convoy ? 78 : def(victim).speed * (victim.slowUntil > s.time ? .45 : 1));
        tx += dir * Math.min(lead, goal === undefined ? Infinity : Math.abs(goal - victim.x));
        tx = Math.min(WIDTH, Math.max(0, tx));
      }
    }
    // Store the firing platform separately from the muzzle. A fast aircraft can
    // cross overhead between the moment of firing and the predicted intercept.
    const traceEnd = d.penetration ? groundRay(s,u.side,u.x,tx,d.penetration) : tx;
    emit(s, "shot", u, x, y, { tx:traceEnd, ty, duration,
      ...(visualFile(u)?{file:visualFile(u)}:{}),...(visualFile(victim)?{targetFile:visualFile(victim)}:{}), focus: u.focus || 0, automatic: !!d.automatic,
      ...(d.rammer ? {diveAngle:u.diveAngle || 0} : {}),
      ...(d.independentBarrels ? { barrel: u.round } : {}),
      ...(d.arc ? { arc: Math.min(d.arc, Math.abs(tx-x) * .48) } : {}),
      ...(d.automatic ? { platformX:u.x, platformY:u.y } : {}) });
    const shot = { side: u.side, id: u.id, uid: victim.uid, sourceUid: u.sourceUid ?? u.uid, x: tx, y: ty, power,
      air: victim.y > 0, due: s.time + duration };
    if(d.arc)shot.arcFrom=u.x;
    if (d === def(u).secondary) shot.secondary = true;
    if (u.fixedTower || (u.line && u.id !== "base")) shot.fixedTower = u.fixedTower || u.line;
    if (jumps) shot.jumps = jumps;
    if (homing) shot.seq = s.seq;
    if (d.penetration) shot.traceSeq = s.seq;
    if (d.effect === "flame" || d.effect === "rail") shot.origin = u.x;
    s.shots.push(shot);
    return shot;
  }

  function fire(s, u, d, victim, range) {
    // Once engaged, a tank can draw a fixed gun's fire for a following wave.
    if (u.line && u.id !== "base" && escortTank(victim)) u.tankLock = victim.uid;
    if (victim.line && victim.id !== "base" && escortTank(u)) u.coverUntil = s.time + ESCORT.seconds;
    const dir = victim.x < u.x ? -1 : 1;
    let x = u.x + dir * d.width * (d.offset ?? .41);
    let y = u.y + d.muzzle + (d.independentBarrels ? (u.round ? -3 : 3) : 0);
    if (d.rammer && u.diveAngle) {
      const cos=Math.cos(u.diveAngle), sin=Math.sin(u.diveAngle);
      x=u.x+dir*(23*cos-4*sin);
      y=Math.max(1,u.y+13-23*sin-4*cos);
    }
    let tx = victim.x;
    let ty = u.id === "zeppelin" ? 0 : victim.y + def(victim).muzzle * .8;
    if (d.arc) ty = 5;
    else if (!victim.y && !u.y && !d.effect) {
      // Aim straight into a body or hull instead of at the tip of a turret.
      const top = targetClass(victim) === "inf" ? 26 :
        targetClass(victim) === "armor" ? Math.min(32,def(victim).muzzle+2) : 31;
      ty = Math.min(y, top);
    }
    // Only the primary discharge consumes charge. Bounces inherit its power.
    const basePower=d.chargeSeconds ? d.chargeMin+(d.damage-d.chargeMin)*(u.capacitor||0) : d.damage;
    if(d.chargeSeconds)u.capacitor=0;
    let power = firepower(s, u, d, basePower) * ((victim.y && u.airPower) || u.power || 1);
    if (d.effect === "laser") {
      u.focus = victim.uid === u.lock ? Math.min(d.focusLimit, u.focus + 1) : 1;
      u.lock = victim.uid;
      power *= 1 + (u.focus - 1) * d.focusGain;
    }
    if (d.effect === "flame" || d.effect === "rail") {
      tx = Math.max(0, Math.min(WIDTH, u.x + dir * range));
      ty = 20;
    }
    if(d.droneCap){
      s.lastCombat=s.time;
      u.firedUntil=s.time+4;
      u.firedAt=victim.x;
      // Split a sortie across nearby targets after assigning lethal force.
      const options=[victim];
      if(!u.focusUid && victim.hp<power*d.droneCap*1.2){
        for(const v of vicinity(u,range)){
          if(v===victim || v.side===u.side || v.hp<=0 || v.motherUid || v.returning ||
              Math.abs(v.x-u.x)>range || !visible(s,u.side,v) || protectedTarget(s,v))continue;
          options.push(v);
        }
      }
      let index=0,assigned=0;
      for(let i=0;i<d.droneCap;i++){
        const v=options[index];
        const lane=i-(d.droneCap-1)/2;
        const x=u.x+lane*(u.side?-10:10),y=u.y+12+(i%2)*8;
        startPass(v);
        u.drones--;
        u.inFlight++;
        s.wings.push({uid:s.nextUid++,id:"drone",motherUid:u.uid,side:u.side,x,y,hp:d.droneHp,maxHp:d.droneHp,
          dir:v.x<u.x?-1:1,back:false,fromX:x,fromY:y,tx:v.x,ty:v.y,startTick:s.tick,targetUid:v.uid,
          lane,power,rounds:0,cross:24+i%4});
        assigned+=Math.round(power*(d[targetClass(v)]||1));
        if(assigned>=v.hp){index=(index+1)%options.length;assigned=0;}
      }
      return;
    }
    if (d.effect === "volley") {
      // Rockets fly to the original target area. Movement can evade this salvo.
      u.salvo = { tick: s.tick, x: tx, y: ty, uid: victim.uid, power, next: 0 };
    } else {
      const jumps = d.effect === "tesla" ? [victim.uid] : null;
      launch(s, u, victim, x, y, tx, ty, power, jumps, d);
    }
    if (d === def(u).secondary) u.auxCooldown += d.reload;
    else if (d.independentBarrels) {
      // Only the fired barrel reloads. The short interlock prevents a simultaneous shot.
      u.barrelTimers[u.round] += d.reload;
      u.round = (u.round + 1) % d.burst;
      u.cooldown = d.burstInterval;
    }
    else if (d.burst) {
      u.round = ((u.round || 0) + 1) % d.burst;
      u.cooldown += u.round ? d.burstInterval : d.reload;
    } else u.cooldown += d.reload * (u.reload || 1);
  }

  function barrage(s, u, d) {
    const a = u.salvo;
    if (s.tick - a.tick < Math.round(a.next * FPS * d.burstInterval)) return;
    const dir = u.side ? -1 : 1;
    const tx = a.x + dir * d.volleyOffsets[a.next];
    launch(s, u, { uid: a.uid, y: 0 }, u.x + dir * d.width * d.offset, d.muzzle, tx, a.y, a.power);
    if (++a.next === d.volleyOffsets.length) delete u.salvo;
  }

  // Three or six releases, 100 ms apart. Center the pattern over the predicted target position
  // at the middle of the run. Once released, each bomb keeps the plane's forward speed.
  function carpetBomb(s, u, d) {
    if (u.dropped === d.bombCount || u.nextBomb > s.tick) return;
    const dir = u.side ? -1 : 1;
    if (!u.dropped) {
      // Score adjacent lanes under a single pass. A cheap scout
      // ahead of a column no longer soaks the payload intended for the tanks.
      const bins = [0,0,0,0,0,0];
      let release = false;
      const consider = v => {
        const dx = (v.x - u.x) * dir;
        if (v.side === u.side || v.y || v.hp <= 0 || dx < 115 || dx > d.sight ||
            protectedTarget(s,v) || !visible(s,u.side,v)) return;
        const goal = travelGoal(v);
        const movingAway = goal !== undefined && (goal - v.x) * dir > 0;
        const velocity = v.moving && !(v.empUntil > s.time)
          ? (v.convoy?78:def(v).speed * (v.slowUntil > s.time ? .45 : 1)) * (movingAway ? 1 : -1) : 0;
        const middle=.5+(d.bombCount-1)*d.burstInterval/2;
        const projected = dx + velocity * middle;
        const index = Math.max(0,Math.min(5,Math.floor((projected - 105) / 75)));
        bins[index] += v.uid === u.focusUid ? 25 : targetClass(v) === "armor" ? 3 : v.line ? 2 : 1;
        if (dx <= d.range && projected <= d.speed * middle + 8) release = true;
      };
      for (const other of vicinity(u,d.sight)) consider(other);
      consider(s.teams[1-u.side]);
      if (!release || bins[4] + bins[5] > bins[0] + bins[1] + bins[2]) return;
      u.cooldown = d.reload;
    }
    const x = u.x + dir * 8;
    const tx = Math.min(WIDTH, Math.max(0, x + dir * d.speed * .5));
    launch(s, u, { uid: 0, y: 0 }, x, u.y + d.muzzle, tx, 0, firepower(s, u, d));
    u.dropped = (u.dropped || 0) + 1;
    u.nextBomb = s.tick + Math.round(d.burstInterval * FPS);
  }

  function flight(s, u, d) {
    if (u.holding || u.returning || u.retreating) return;
    u.moving = true;
    if (u.disabledUntil > s.time) return;
    if (d.bombCount) {
      if(u.id==="veil" && !u.screened){
        const dir=u.side?-1:1;
        let front=null;
        for(const v of s.units){
          if(v.side!==u.side || v.y || v.hp<=0 || v.parachute || v.returning || v.convoy)continue;
          if(!front || (v.x-front.x)*dir>0)front=v;
        }
        if(front && (front.x-u.x)*dir<=d.speed*.4){
          u.screened=true;
          const start=(s.tick+12)/FPS;
          (s.smoke??=[]).push({side:u.side,x:front.x,start,until:start+5,airdrop:true});
        }
      }
      return carpetBomb(s,u,d);
    }
    const victim = target(s, u, d, d.range);
    if (victim && u.cooldown <= 1e-8) fire(s, u, d, victim, d.range);
  }

  // Aim and fire from the same pre-movement snapshot as all other units.
  // A low pass is still an aircraft, even at the point of ground contact.
  const ramHeight = v => v.y || 12;
  function ramFlight(s,u,d) {
    const step=d.speed/FPS;
    if (!u.ramming || u.retreating || u.holding) {
      u.y+=Math.sign(d.altitude-u.y)*Math.min(Math.abs(d.altitude-u.y),step*.5);
      return;
    }
    if (u.disabledUntil>s.time) return;
    u.moving=true;
    const victim=target(s,u,d,d.range,true);
    // Return to cruising height if a victim dies or flies out of sight.
    u.diveAngle=Math.asin(Math.max(-.5,Math.min(.5,(u.y-d.altitude)/step)));
    if (victim) {
      u.ramUid=victim.uid;
      const dx=(victim.x-u.x)*(u.side ? -1 : 1), dy=u.y-ramHeight(victim);
      if (Math.hypot(dx,dy)<=d.ramRange) return detonate(s,u,"contact");
      if (victim.y || dx<=230) u.diveAngle=Math.atan2(dy,Math.max(0,dx));
    } else delete u.ramUid;
    // The gun can still track a passing fighter or bomber while the
    // aircraft continues its dive toward a different collision target.
    if (u.cooldown<=1e-8) {
      const gun=target(s,u,d,d.range);
      if (gun) fire(s,u,d,gun,d.range);
    }
  }

  // The charge itself is the blast centre. A kill outside the radius
  // still detonates, but cannot project damage onto a distant shooter.
  function detonate(s, u, cause) {
    if (u.detonated) return;
    const d=def(u);
    u.hp = 0;
    u.detonated = { charge:cause, actualDamage:0, targets:0 };
    if(d.rammer)u.detonated.ram=true;
    const damage=d.rammer ? d.ramPower*(cause==="shot" ? d.ramShotFactor : 1) : d.trapPower || d.damage;
    const blast = { side:u.side, id:u.id, uid:u.uid, sourceUid:u.uid, burst:u.detonated,
      x:u.x, y:d.rammer?u.y:9, power:firepower(s,u,d,damage), air:!!d.rammer, due:s.time };
    if (d.rammer && cause==="contact") blast.ramUid=u.ramUid;
    // During an impact batch, secondary blasts share that batch's timestamp.
    // Contact and fire damage outside a batch enter the usual arrival queue.
    (s.blasts || s.shots).push(blast);
  }

  function charge(s, u, d) {
    u.moving = false;
    if (u.disabledUntil > s.time || u.hp <= 0) return;
    if (target(s,u,d,d.range)) return detonate(s, u, "contact");
    // An enemy that actually reaches a parked charge triggers it. Sight
    // and incoming fire alone never release the player's reserves.
    u.moving = !u.holding && !u.guard;
  }

  function act(s, u) {
    const d = def(u);
    // A hard stop also pauses reload, including independent barrels and salvos.
    if(u.stoppedUntil>s.time){u.moving=false;return;}
    if(d.droneCap && u.refit){
      if(!(u.disabledUntil>s.time))u.rebuild+=1/FPS;
      if(u.rebuild+1e-8>=u.refit){
        u.drones=d.droneCap;
        u.rebuild=0;
        delete u.refit;
      }
    }
    if(d.trapPower){
      if(s.time>=u.armedAt && !(u.empUntil>s.time) && vicinity(u,d.range).some(v=>
        v.side!==u.side && v.hp>0 && !v.y && !v.parachute && !v.convoy && mobile(v.id) && Math.abs(v.x-u.x)<=d.range))
        detonate(s,u,"contact");
      return;
    }
    if (d.suicide && !d.rammer) return charge(s,u,d);
    if(u.id==="interceptor"){u.cooldown=Math.max(0,u.cooldown-1/FPS);return;}
    if(d.blockBurst){
      u.cooldown=Math.max(0,u.cooldown-1/FPS);
      if(u.cooldown<=1e-8 && (u.heat===d.blockBurst || s.time-u.blockAt>=d.vent))u.heat=0;
      // Keep a small gap behind the ground column, ignoring passing jets.
      u.moving=!u.holding && !u.guard && !vicinity(u,340).some(v=>v.side!==u.side && v.hp>0 &&
        !v.y && Math.abs(v.x-u.x)<=340 && visible(s,u.side,v));
      return;
    }
    if(u.id==="listener"){
      u.moving=!u.guard && !u.holding && !s.units.some(v=>v.side!==u.side && Math.abs(v.x-u.x)<300 && visible(s,u.side,v));
      return;
    }
    if (!d.reload) return;
    const pace = d.speed && d.damage ? Tactics.rate(s, u.side) : 1;
    // Carry only the current tick's unused time into the next shot. Otherwise
    // even a 35% haste buff could leave a 3-tick automatic weapon at 3 ticks.
    const elapsed = (u.slowUntil > s.time ? .65 : 1) * pace / FPS;
    u.cooldown = u.cooldown > 0 ? u.cooldown - elapsed : 0;
    if (d.independentBarrels) {
      if (!u.barrelTimers) {
        u.barrelTimers = Array(d.burst).fill(0);
        u.round = 0;
      }
      // Equal reload times keep the next barrel first in line, even if
      // a target left range between shots. Idle time never banks extra rounds.
      for (let i = 0; i < d.burst; i++) {
        const left = u.barrelTimers[i];
        u.barrelTimers[i] = left > 0 ? left - elapsed : 0;
      }
    }
    u.moving = false;
    if (d.rammer) return ramFlight(s,u,d);
    if (d.flyby) return flight(s, u, d);
    if (d.heal) return aid(s, u, d);
    const disabled = u.disabledUntil > s.time;
    // Capacitors charge on simulation time, independent of reload or haste.
    if(d.chargeSeconds && !disabled){
      const next=(u.capacitor||0)+1/(FPS*d.chargeSeconds);
      u.capacitor=next>=1-1e-9?1:next;
    }
    if (d.secondary && !disabled) {
      u.auxCooldown = u.auxCooldown > 0 ? u.auxCooldown - elapsed : 0;
      const aircraft = target(s, u, d.secondary, d.secondary.range);
      if (aircraft && u.counterUid) u.intercept = u.x;
      if (aircraft && u.auxCooldown <= 1e-8) fire(s, u, d.secondary, aircraft, d.secondary.range);
    }
    const leader = rankAhead(s, u, d);
    const supportRange = leader && u.squadId && leader.squadId === u.squadId ? d.width * 1.85 : 0;
    const range = (u.range || d.range) + (leader ? Math.max(supportRange, (d.width + def(leader).width) * .45) : 0);
    const victim = target(s, u, d, range);
    // Travel orders override ordinary firing movement. Stop an automatic
    // interception here too, so a nearby screen cannot be marched through.
    if (victim && u.counterUid) u.intercept = u.x;
    if (u.tankLock && victim?.uid !== u.tankLock) delete u.tankLock;
    if (d.effect === "laser" && (!victim || victim.uid !== u.lock)) u.lock = null;
    if (victim && !disabled && (!d.droneCap || !u.refit && !u.retreating && u.drones===d.droneCap) && u.cooldown <= 1e-8 &&
        (!d.independentBarrels || u.barrelTimers[u.round] <= 1e-8)) fire(s, u, d, victim, range);
    if (u.salvo && !disabled) barrage(s, u, d);
    const pass = leader && leader.id !== u.id && (!leader.moving || d.speed > def(leader).speed + 14);
    u.moving = !victim && !u.salvo && (!leader || pass) && !u.holding && !u.guard && !!d.speed;
    // The near files close a fraction of a hull while firing, giving
    // equal-range vehicles a staggered silhouette without adding reach.
    if(victim && !u.holding && !u.guard && !u.salvo && !leader && armored(d) && !d.arc && !victim.y &&
        (u.file||0)<2 && (victim.x-u.x)*(u.side?-1:1) > (d.groundRange||d.range)-(2-(u.file||0))*17 &&
        vicinity(u,130).some(v=>v.side===u.side && v.file>(u.file||0) && !v.holding && Math.abs(v.x-u.x)<130))
      u.moving=true;
    // Riflemen move a few steps inside their real range. Spread across
    // three files, without waiting for a soldier in front to die.
    if(victim && d.kind==="inf" && !u.holding && !u.guard && !u.salvo &&
        (victim.x-u.x)*(u.side?-1:1)>d.range-((u.uid*7)%29)*Math.min(2,d.range/90))u.moving=true;
    if(u.id==="zeppelin" && victim && !u.guard && !u.holding){
      u.moving=Math.abs(victim.x-u.x)>12;
      u.hoverDir=Math.sign(victim.x-u.x);
    }else if(u.hoverDir)delete u.hoverDir;
    // Close on a designated target even when another enemy crosses the path.
    if (u.focusUid && !u.salvo && victim?.uid !== u.focusUid) {
      const goal = s.units.find(v => v.uid === u.focusUid);
      if (goal && (!goal.y || d.air) && mirror(u.side,goal.x) > mirror(u.side,u.x) + range) u.moving = true;
    }
  }

  function counterRange(u, enemy) {
    const d = def(u);
    if (!enemy.y) return d.airOnly ? 0 : d.groundRange || d.range;
    return d.air ? d.range : d.secondary?.air ? d.secondary.range : 0;
  }

  // The keep and its battery share a sector. Sentries keep their home
  // assignment during a sortie, even when they cross the screen boundary.
  function guardSector(s, u) {
    // Retreated ranks and automatic sentries making room for towers can
    // stand a screen behind their line. A post on captured ground ahead of
    // the line still guards its own sector.
    let home = mirror(u.side, u.returnX ?? u.post ?? u.station ?? u.x);
    const t=s.teams[u.side];
    if (u.retreatLine !== undefined && !u.retreating)
      home = u.retreatLine<0 ? t.garrisons[-u.retreatLine] ?? home : LINES[u.retreatLine-1] ?? 0;
    else if (u.post !== undefined) home = Math.max(home,t.garrisons[t.stand] ?? defensePoint(t) ?? 0);
    return u.side * SECTORS + Math.max(s.sandbox ? 0 : 1,sectorAt(home));
  }

  function retaliate(s, u, shot) {
    if (!shot.sourceUid || shot.side === u.side || u.parachute || def(u).flyby || def(u).rammer) return;
    // Non-negative keys are sectors. Negative keys hold personal contacts
    // for advancing units. Repeated fire from a gun refreshes one entry.
    const contacts = s.counterFire ??= {};
    const alert = {hit:s.tick, nextUid:s.nextUid};
    (contacts[guardSector(s,u)] ??= {})[shot.sourceUid] = alert;
    if (!u.holding && !u.guard && !u.retreating && u.destination === undefined &&
        !u.focusUid && def(u).speed && !def(u).suicide && u.hp > 0)
      (contacts[-u.uid] ??= {})[shot.sourceUid] = alert;
  }

  function counterContacts(s, units) {
    if (!s.counterFire) return;
    const byId = new Map(units.map(u => [u.uid,u]));
    const groups = new Map();
    for (const [key, contacts] of Object.entries(s.counterFire)) {
      const group = Number(key);
      const recipient = group < 0 ? byId.get(-group) : null;
      const side = group < 0 ? recipient?.side : Math.floor(group / SECTORS);
      const enemies = [];
      for (const [id, {hit,nextUid}] of Object.entries(contacts)) {
        const enemy = byId.get(Number(id));
        if (side === undefined || s.tick - hit >= 6*FPS || !enemy || enemy.hp <= 0 || enemy.returning ||
            enemy.side === side || protectedTarget(s,enemy) || !visible(s,side,enemy)) delete contacts[id];
        else enemies.push({enemy, hit, nextUid});
      }
      if (enemies.length) groups.set(group,enemies);
      else delete s.counterFire[key];
    }
    if (!groups.size) delete s.counterFire;
    return groups;
  }

  function planCounter(s, u, groups) {
    const d = def(u);
    const stationed = u.guard || u.holding;
    let enemy, range, nearest = Infinity;
    if (!u.convoy && d.speed && d.damage && !d.flyby && !d.suicide && !u.parachute && !u.retreating &&
        u.destination === undefined && !u.focusUid && u.hp > 0) {
      const contacts = groups?.get(stationed ? guardSector(s,u) : -u.uid);
      if (contacts) for (const {enemy:other, hit, nextUid} of contacts) {
        // Reinforcements and newly positioned sentries await a fresh alarm.
        if (u.uid >= nextUid || hit < (u.onGuardSince ?? 0)) continue;
        const reach = counterRange(u, other);
        const distance = Math.abs(other.x - u.x);
        if (!reach || distance >= nearest || (def(other).flyby && distance > reach)) continue;
        enemy = other;
        range = reach;
        nearest = distance;
      }
    }
    if (!enemy) {
      if (u.counterUid === undefined) return;
      delete u.counterUid;
      delete u.intercept;
      return;
    }
    u.counterUid = enemy.uid;
    if (stationed && u.post === undefined) u.returnX ??= u.station ?? u.x;
    u.intercept = nearest <= range || u.salvo ? u.x :
      enemy.x - Math.sign(enemy.x - u.x) * (range - 2);
  }

  function coverActive(s,t) {
    return t.coverUntil > s.time && t.hp > 0 && !t.retreating && !(t.disabledUntil > s.time);
  }

  function underCover(s,u) {
    return (u.followUid || (!u.holding && !u.guard)) && !u.retreating &&
      vicinity(u,ESCORT.radius).some(t => t.side === u.side && coverActive(s,t) && Math.abs(t.x-u.x) <= ESCORT.radius);
  }

  function impact(s, shot, u, power) {
    if (u.returning) return;
    // Deck aircraft are interceptible with the gun's real reload and AA
    // multiplier, but cannot feed energy, bounties or retaliation orders.
    if(u.motherUid){
      u.hp=Math.max(0,u.hp-Math.round(power*(shot.burst?.ram ? 1 : weapon(shot).air || 1)));
      return;
    }
    s.lastCombat = s.time;
    u.hitUntil = Math.max(u.hitUntil || 0,s.time + (shot.id==="drone" || shot.id==="scout" ? 3 : .6));
    const d = weapon(shot);
    const group = targetClass(u);
    // In overtime, pushing a siege line is increasingly effective against fortifications.
    if (d.speed && group === "build" && s.time > OVERTIME) {
      power *= 1 + Math.min(1.5, (s.time - OVERTIME) / 20);
    }
    if (u.corrodedUntil > s.time) power *= 1.35;
    // High-speed passes shorten ground gunners' tracking time. Interceptors
    // and tracked AA guns still deal full damage, as do attacks on parked jets.
    if (def(u).flyby && !u.holding && d.id !== "flak" && !catalog[shot.id]?.altitude &&
        !(d.flakRadius && u.uid !== shot.uid)) {
      power *= u.id==="bomber" ? d.bomberTracking ?? .3 : .3;
    }
    // Exposed charges are vulnerable to suppressive fire before contact.
    if (def(u).suicide && !def(u).rammer && !shot.burst?.ram) {
      const covered = shot.fixedTower && underCover(s,u);
      if (covered) power *= ESCORT.damage;
      else {
        if (shot.fixedTower && d.effect==="sonic")
          u.disabledUntil = Math.max(u.disabledUntil || 0,s.time+SONIC_INTERCEPT.seconds);
        if (d.automatic || d.splash || d.effect === "flame" || d.effect === "rail")
          power *= d.speed ? 1.35 : 1.8;
      }
    }
    if(shot.id==="bomber" && def(u).bombResist)power*=1-def(u).bombResist;
    if(u.id==="zeppelin" && d.zeppelinBonus)power*=d.zeppelinBonus;
    // The explosive charge has its own yield, independent of the rotary gun.
    const modifier=shot.burst?.ram ? 1 : d[group] || 1;
    const damage = deal(s,shot,u,Math.round(power * modifier));
    if (damage > 0) retaliate(s, u, shot);
    if (d.effect === "flame") {
      u.burnUntil = s.time + 2;
      u.burnSource = shot.id;
    }
    if (group === "build") return;
    if (d.effect === "frost" || d.effect === "net") u.slowUntil = s.time + 2;
    // Secondary arcs deal damage only. Staggering several vehicles cannot
    // extend the same stop indefinitely, even with haste.
    const stop = d.shock && shot.jumps?.length===1 && group==="armor" && armored(def(u)) && !u.convoy ? d.shock :
      d.freeze && group==="inf" ? d.freeze : 0;
    if(stop && u.hp>0 && !(u.stopReady>s.time)){
      u.stoppedUntil=s.time+stop;
      u.stopReady=s.time+1.2;
      u.disabledUntil=Math.max(u.disabledUntil||0,u.stoppedUntil);
      if(d.shock)u.empUntil=Math.max(u.empUntil||0,u.stoppedUntil);
    }
    if (d.effect === "acid") u.corrodedUntil = s.time + 3;
    if (d.effect === "psychic" && (d.id === "psychic" || group === "armor" || group === "air")) {
      const until = s.time + (d.id === "jammer" ? 1.4 : 1.6);
      u.disabledUntil = Math.max(u.disabledUntil || 0, until);
    }
    if (d.effect === "sonic" && u.hp > 0) {
      const distance = group === "armor" ? 18 : 45;
      u.x = mirror(u.side, Math.max(95, mirror(u.side, u.x) - distance));
    }
  }

  function chain(s, shot, d) {
    if (shot.jumps.length >= d.chainLimit) return;
    let nearest = null;
    let distance = 146;
    for (const u of s.units) {
      if (u.side === shot.side || u.returning || u.hp <= 0 || shot.jumps.includes(u.uid)) continue;
      const delta = Math.hypot(u.x - shot.x, (u.y - shot.y) * .6);
      if (delta > distance) continue;
      nearest = u;
      distance = delta;
    }
    if (!nearest) return;
    launch(s, shot, nearest, shot.x, shot.y, nearest.x, nearest.y + def(nearest).muzzle * .8,
      shot.power * d.chainFactor, [...shot.jumps, nearest.uid]);
  }

  // Two conventional forks and up to two lighter anti-personnel forks.
  // All leave the same point. A mixed column cannot take extra vehicle hits.
  function refract(s, shot, d) {
    const distance = u => Math.hypot(u.x - shot.x, (u.y - shot.y) * .6);
    const nearby = s.units.filter(u => u.side !== shot.side && !u.returning && u.hp > 0 &&
      u.uid !== shot.uid && (!u.y || d.air) && !protectedTarget(s,u) &&
      distance(u) <= (targetClass(u) === "inf" ? 185 : 155));
    nearby.sort((a, b) => distance(a) - distance(b));
    let forks = 0;
    for (const u of nearby) {
      if (forks >= d.forks && targetClass(u) !== "inf") continue;
      const beam = launch(s, shot, u, shot.x, shot.y, u.x, u.y + def(u).muzzle * .8,
        shot.power * (forks < d.forks ? d.forkFactor : d.infantryFactor));
      beam.reflected = true;
      if (++forks === d.forks + d.infantryForks) break;
    }
  }

  // Density and distance are independent. Infantry cannot absorb the
  // vehicle allowance, nor can a cheap wall protect a cluster of troops.
  const chargeEdgeLoss = .48;
  const blastRanks={
    armor:[1,.80,.64,.50,.38,.28,.20,.14],
    inf:[1,1,1,.90,.78,.64,.51,.39,.30,.23,.18,.14,.11,.08,.06],
    build:[1,1,1,1,.75,.55,.40,.30,.20,.10],
    air:[1,1,.85,.70,.55,.40,.30,.20]
  };
  const explosive=d=>!!(d.wingRadius || d.blast || d.rammer || d.id==="bomber" || d.id==="zeppelin" ||
    (d.splash && (!d.effect || d.effect==="missile")));
  function resolve(s, shot) {
    const d = weapon(shot);
    // The fixed garrison already has a line-specific multiplier. Wind down
    // only its extra overtime bonus from minute 16 to 18 on both sides.
    const cap = shot.fixedTower ? Math.min(1.6, Math.max(0, (OVERTIME + 300 - s.time) / 75)) : 1.6;
    const power = shot.power * (1 + Math.min(cap, Math.max(0, s.time - OVERTIME) / 40));
    const hq = s.teams[1 - shot.side];
    const contact = u => u.hp > 0 && !u.returning && visible(s, shot.side, u);
    if (shot.origin !== undefined) {
      // A flame cone covers its full length. Rail rounds spend penetration
      // from the muzzle outward, irrespective of unit creation order.
      const end=groundRay(s,shot.side,shot.origin,shot.x,d.penetration,(u,scale)=>{
        const hit = { uid: u.uid };
        if (contact(u)) hit.surface = targetClass(u);
        impact(s, shot, u, power * scale);
        emit(s, "hit", shot, u.x, 20, hit);
      });
      if (shot.traceSeq) {
        const tracer = s.events.find(e => e.seq === shot.traceSeq);
        if (tracer) tracer.tx = end;
      }
      return;
    }
    const hit = shot.burst?.ram ? {ram:true,radius:d.ramRadius} : {automatic:!!d.automatic || (shot.id==="carrier" && shot.air)};
    if (d.blast) hit.radius = d.splash;
    let closest = Infinity;
    // Use the visible body under the impact point, before damage or knockback.
    // A nearby vehicle taking splash alone must not make a ground hit sound metallic.
    function applyHit(u, amount) {
      if (shot.burst?.ram && def(u).flyby) return;
      const dx = Math.abs(u.x - shot.x);
      if ((!d.splash || (!!u.y === !!shot.air && dx <= def(u).width / 2 && dx < closest)) && contact(u)) {
        hit.surface = targetClass(u);
        closest = dx;
      }
      const before = u.hp;
      impact(s, shot, u, amount);
      if (shot.burst && before > u.hp) {
        shot.burst.actualDamage += before - u.hp;
        shot.burst.targets++;
      }
    }
    const ranked=shot.burst?.ram || (!d.rammer && explosive(d));
    const wave=ranked?[]:null;
    function splash(u,amount,distance){
      if(!ranked)return applyHit(u,amount);
      if(u.hp<=0 || u.returning || protectedTarget(s,u) || (shot.burst?.ram && def(u).flyby))return;
      wave.push({u,amount,distance});
    }
    if (shot.burst?.ram) {
      // Measure from the aircraft's actual position, including altitude.
      // A high-altitude interception must not project a blast onto the road.
      for(const u of [...s.units,hq]){
        if(u.side===shot.side || u.hp<=0 || u.returning)continue;
        // Contact was established before movement. The victim may have
        // crossed the edge of the core during this same simulation tick.
        const distance=u.uid===shot.ramUid ? 0 : Math.hypot(u.x-shot.x,ramHeight(u)-shot.y);
        if(distance>d.ramRadius)continue;
        const edge=Math.max(0,distance-d.ramRange)/(d.ramRadius-d.ramRange);
        splash(u,power*(1-.75*edge),distance);
      }
    } else if (d.blast) {
      // A single explosion is evaluated at impact, even if its original
      // target has died. The ground lane includes both structures and HQ.
      for (const u of [...s.units, hq]) {
        if (u.side === shot.side || u.y || u.hp <= 0) continue;
        const distance = Math.abs(u.x - shot.x) / d.splash;
        if (distance > 1) continue;
        const core = d.suicide || d.trapPower ? d.range / d.splash : .2;
        const falloff = Math.max(0, distance - core) / (1 - core);
        const edgeLoss = d.suicide && def(u).speed ? chargeEdgeLoss : .75;
        splash(u, power * (1 - falloff * edgeLoss),distance);
      }
    } else if (d.bombCount || shot.id === "zeppelin") {
      for (const u of [...s.units, hq]) {
        if (u.side === shot.side || u.y) continue;
        const distance = Math.abs(u.x - shot.x);
        const center = Math.max(20, Math.min(40, def(u).width / 3));
        if (distance <= d.splash) splash(u, power * (distance <= center ? 1 : .5),distance);
      }
    } else {
      const direct = shot.uid < 0 ? hq : s.units.find(u => u.uid === shot.uid);
      if (direct) splash(direct,power,-1);
      const radius = d.splash || (shot.air && d.airSplash);
      if (radius) {
        for (const u of s.units) {
          if (u === direct || u.side === shot.side || (d.id !== "jammer" && (u.y > 0) !== shot.air)) continue;
          // Close wingmen fly through the fragment cloud; the targeted jet
          // can evade the tracer but its neighbors cannot evade area fire.
          const flak = d.flakRadius && (def(u).flyby || def(u).rammer || u.motherUid) && !u.holding;
          // The keep's sonic pulse disrupts a packed unescorted charge
          // without extending its ordinary blast against the escort.
          const disrupt = shot.fixedTower && d.effect==="sonic" && def(u).suicide && !underCover(s,u);
          if (Math.abs(u.x - shot.x) <= (flak ? d.flakRadius : disrupt ? SONIC_INTERCEPT.radius : radius))
            splash(u, power * (flak && d.flakPower || .5),Math.abs(u.x-shot.x));
        }
      }
      if (shot.jumps) chain(s, shot, d);
      if (d.effect === "prism" && !shot.reflected) refract(s, shot, d);
    }
    if(wave?.length){
      // Shells land at fixed coordinates. A moving former target gets
      // priority only on a tie, never ahead of the hull at ground zero.
      const primary=shot.ramUid ?? shot.uid;
      wave.sort((a,b)=>a.distance-b.distance || Number(b.u.uid===primary)-Number(a.u.uid===primary) ||
        a.u.uid-b.u.uid);
      const counts={armor:0,inf:0,build:0,air:0};
      for(const {u,amount} of wave){
        const kind=targetClass(u),factor=blastRanks[kind][counts[kind]++];
        if(factor)applyHit(u,amount*factor);
      }
    }
    if(s.range && shot.burst){
      const b=s.range.bursts[shot.side];
      b[shot.burst.charge]++;
      b.damage+=shot.burst.actualDamage;
      b.targets+=shot.burst.targets;
    }
    emit(s, "hit", shot, shot.x, shot.y, hit);
  }

  function track(s, shot) {
    const victim = s.units.find(u => u.uid === shot.uid);
    if (!victim || victim.returning) return;
    shot.x = victim.x;
    const tracer = s.events.find(e => e.seq === shot.seq);
    if (tracer) tracer.tx = shot.x;
    if (victim.parachute || def(victim).rammer) {
      shot.y = victim.y + (victim.parachute ? 18 : def(victim).muzzle * .8);
      if (tracer) tracer.ty=shot.y;
    }
  }

  function baseOutcome(teams) {
    const leftDown = teams[0].hp <= 0, rightDown = teams[1].hp <= 0;
    if (leftDown && rightDown) return 2;
    if (leftDown) return 1;
    if (rightDown) return 0;
    return null;
  }

  function outcome(s){
    if(s.relay){
      const baseWin=baseOutcome(s.teams);
      if(baseWin!==null)return baseWin;
      const [a,b]=s.relay.score;
      if(Math.max(a,b)>=RELAY.goal)return a>b?0:1;
      if(s.time<RELAY.seconds)return null;
      if(a!==b)return a>b?0:1;
      if(!s.relay.sudden && s.teams[0].hp!==s.teams[1].hp)return s.teams[0].hp>s.teams[1].hp?0:1;
      return s.time>=RELAY.seconds+RELAY.extra?2:null;
    }
    if(s.variant==="swap")return s.second?compareRounds(s.first,s.second):null;
    if(convoyMode(s)){
      if(s.rescued>=2)return 1-s.attacker;
      if(s.lost>=2 || s.time>=duration(s))return s.attacker;
    }
    if(s.attacker===undefined)return baseOutcome(s.teams);
    const defender=1-s.attacker;
    if(s.teams[defender].hp<=0)return s.attacker;
    return s.time>=duration(s) ? defender : null;
  }

  function resolveArrivals(s) {
    // Two projectiles can arrive milliseconds apart within one 30 Hz step.
    // Resolve equal-time hits together, then stop at the first lethal group.
    const arrivals = [];
    for (let i = s.shots.length - 1; i >= 0; i--) {
      const shot = s.shots[i];
      if (shot.seq) track(s, shot);
      if (shot.due > s.time) continue;
      arrivals.push(shot);
      s.shots.splice(i, 1);
    }
    if (arrivals.length > 1) arrivals.sort((a, b) => a.due - b.due);
    // Drain chain reactions iteratively, including opposing charges. A
    // destroyed unit is marked before it can be hit again by the same volley.
    if (arrivals.length) s.blasts = [];
    for (let i = 0; i < arrivals.length;) {
      const due = arrivals[i].due;
      do {
        const shot=arrivals[i++];
        if(!intercept(s,shot))resolve(s,shot);
      } while (i < arrivals.length && arrivals[i].due === due);
      for (const blast of s.blasts) resolve(s,blast);
      s.blasts.length = 0;
      if (baseOutcome(s.teams) !== null) break;
    }
    if (arrivals.length) s.blasts = null;
    s.winner = s.relay ? baseOutcome(s.teams) : outcome(s);
    if (s.winner === null) return;
    for (const team of s.teams) {
      if (team.hp > 0) continue;
      team.hp = 0;
      emit(s, "death", team, team.x, team.y);
    }
  }

  function casualties(s) {
    const fallen = s.units.filter(u => u.hp <= 0);
    if (!fallen.length) return;
    s.units = s.units.filter(u => u.hp > 0);
    const awarded = new Set();
    for (const u of fallen) {
      emit(s, "death", u, u.x, u.y, u.detonated);
      if(u.convoy){s.lost++;milestone(s,s.attacker,"截停撤离车");continue;}
      const losses = s.teams[u.side].stats;
      const value = def(u).cost * (u.stacks || 1) / (def(u).squad || 1);
      losses.losses++;
      credit(losses.lossesByUnit,u.id);
      credit(losses.lostValueByUnit,u.id,value);
      if (s.ai && u.side && u.id==="sam" && !u.line) {
        // Don't rebuild the same exposed battery under sustained fire.
        const last=s.ai.lastSamLoss;
        if (last && s.time-last.at<22 && Math.abs(last.slot-u.slot)<550) {
          s.ai.exposedAA={slot:u.slot,until:s.time+24};
        }
        s.ai.lastSamLoss={slot:u.slot,at:s.time};
      }
      if (u.detonated?.charge === "contact") continue;
      const victor = s.teams[1 - u.side];
      victor.kills++;
      if (u.defeatedBy) {
        credit(victor.stats.killsByUnit,u.defeatedBy);
        credit(victor.stats.dealtValueByUnit,u.defeatedBy,value);
      }
      if (!u.squadId || (!awarded.has(u.squadId) && !s.units.some(v => v.squadId === u.squadId))) {
        if (s.ai && u.side && mobile(u.id)) s.ai.lostGroups = (s.ai.lostGroups || 0) + 1;
        recharge(victor,4);
        awarded.add(unitKey(u));
      }
      if (economy(u.id)) refreshEconomy(s,u.side);
      if(u.id==="apc" && !u.empty && !u.convoy)unload(s,u);
    }
  }

  function unload(s,u){
    u.empty=true;
    for(const dx of [-16,16]){
      if(!unlimitedArmy(s,u.side) && armyCount(s,u.side)>=MAX_ARMY)break;
      const soldier=spawn(s,u.side,"rifle",mirror(u.side,u.x)+dx,false);
      if(u.holding || u.guard){
        soldier.guard=true;
        soldier.post=soldier.x;
      }
    }
  }

  function routeClear(team,i) {
    const gap=GAPS[i];
    return team.scouting[i]>=gap.ticks && team.scoutReach[i]>=gap.required;
  }

  // One continuous occupation anywhere in the gap, one high-water mark.
  // Either can finish first. A relief unit can take over on the same tick.
  function scoutGaps(s) {
    for (const team of s.teams) {
      const i = routeClear(team,0) ? 1 : 0;
      const zone = GAPS[i];
      if (routeClear(team,i) || s.teams[1-team.side].line <= i+1) continue;
      let furthest=-1;
      for(const u of s.units) {
        if (u.side!==team.side || u.hp<=0 || u.retreating || u.returning || u.parachute) continue;
        const x=mirror(team.side,u.x);
        if (x<zone.left || x>zone.right || x<=furthest) continue;
        const d=def(u);
        if (d.speed && d.damage && !d.flyby && !d.rammer) furthest=x;
      }
      if(furthest<0) {
        if(team.scouting[i]<zone.ticks) team.scouting[i]=0;
        continue;
      }
      const percent=Math.floor(100*(furthest-zone.left)/(zone.right-zone.left));
      team.scoutReach[i]=Math.max(team.scoutReach[i],Math.min(zone.required,percent));
      team.scouting[i]=Math.min(zone.ticks,team.scouting[i]+1);
      if (routeClear(team,i))
        milestone(s,team.side,"探明通往敌方"+(i?"三":"二")+"线的缓冲区");
    }
  }

  // Travel orders and automatic attacks share this calculation. Slow only
  // forward movement within an enemy gap. Keep making progress under cover
  // while the last 40% is scouted, without crossing the far edge early.
  function approachSpeed(s,u,local,speed,goal) {
    if (s.sandbox || local<GAPS[0].left || u.retreating || def(u).flyby || def(u).rammer ||
        (goal!==undefined && mirror(u.side,goal)<=local)) return speed;
    const i=local<GAPS[1].left ? 0 : 1;
    const zone=GAPS[i];
    const team=s.teams[u.side];
    if (local>=zone.right || routeClear(team,i)) return speed;
    if (local<zone.mark) return speed*.45;
    // Use only the time still owed, including any lead from advance scouts.
    const remaining=Math.max(1,zone.ticks-team.scouting[i]);
    return Math.min(speed*.45, Math.max(0,zone.right-.01-local)*FPS/remaining);
  }

  function establish(s,t,i,tower) {
    // A captured enemy sector can never create another exploration gate.
    const gap=GAPS.findIndex(g=>sectorAt(WIDTH-g.right)===i);
    const paved=gap>=0 && !t.paved[i];
    if (paved) {
      t.paved[i]=true;
      const attacker=s.teams[1-t.side];
      attacker.scouting[gap]=GAPS[gap].ticks;
      attacker.scoutReach[gap]=GAPS[gap].required;
    }
    milestone(s,t.side,"建成前哨防线 · 战区 "+(i+1)+(paved?" · 探索限速解除":""));
    emit(s,"outpost",tower,tower.x,0,{sector:i,paved});
  }

  function regroupAtLine(s,team) {
    const point=defensePoint(team);
    const edge=Math.min(team.buildEdge,point===undefined ? (s.relay?RELAY.edge+345:345) : point+190);
    const anchor=s.units.reduce((max,u)=>
      u.side===team.side && !mobile(u.id) ? Math.max(max,u.slot) : max,edge);
    team.buildEdge=Math.max(anchor,...team.queue.map(q=>q.position || 0));
    team.rallyUntil=s.time+24;
    team.rallyEdge=edge;
    for (const u of s.units) {
      if (u.side!==team.side || !u.holding || !def(u).suicide || u.retreatLine!==undefined || u.followUid) continue;
      u.station=reservePosition(s,u,staging(s,team.side)+270);
      u.pace=def(u).speed;
    }
  }

  // Both sides use the same snapshot after movement and casualties. A
  // qualifying structure counts as a combatant even without nearby troops.
  // Flybys, parachutes in flight, aircraft in turnaround and medics cannot
  // contest a sector by passing through it.
  function advanceLines(s) {
    const tips=Array(SECTORS*2);
    const fixed=[0,0];
    s.control.fill(0);
    for (const t of s.teams) t.towerCounts.fill(0);
    for (const u of s.units) {
      if (u.hp<=0 || u.returning || u.parachute) continue;
      if (u.line) {
        fixed[u.side]|=1<<u.line;
        continue;
      }
      const d=def(u);
      if (u.convoy || (!d.damage && u.id!=="interceptor") || d.flyby || d.rammer) continue;
      // Both armies use the same world boundary for moving troops. Buildings
      // stay on the plot shown by the owner's local placement preview.
      if (d.speed) {
        s.control[sectorAt(u.x)]|=1<<u.side;
        continue;
      }
      const i=sectorAt(mirror(u.side,u.x));
      s.control[mapSector(u.side,i)]|=1<<u.side;
      const key=u.side*SECTORS+i;
      s.teams[u.side].towerCounts[i]++;
      if (!tips[key] || u.slot>tips[key].slot) tips[key]=u;
    }
    // Fixed objectives must actually be destroyed. Only their former
    // sectors can subsequently be captured or fortified by either army.
    const oldLines=s.teams.map(t=>t.line);
    for (const t of s.teams) {
      while (t.line<=3 && !(fixed[t.side] & (1<<t.line))) {
        milestone(s,1-t.side,s.shortMap?"攻破末线":"攻破第 "+t.line+" 道防线");
        t.line=s.relay?4:t.line+1;
      }
      // The tactical pass will replace surviving parachutes with soldiers
      // at precisely these positions. Count them on touchdown, not before.
      if (t.drop && t.drop.landAt<=s.time && s.winner===null)
        for (const u of t.drop.units) if (u.hp>0 && Tactics.landingAt(t.drop,u)<=s.time)
          s.control[sectorAt(u.x)]|=1<<t.side;
      // An intact fixed objective already has a public owner. Its fogged
      // garrison and the contents of the HQ screen remain private.
      s.control[mapSector(t.side,0)]=0;
      for (let i=t.line;i<=3;i++) s.control[mapSector(t.side,sectorAt(LINES[i-1]))]=0;
    }
    for (const t of s.teams) {
      // 'forward' controls protection, staging and explicit retreats.
      // 'stand' also remembers an established but contested garrison so a
      // skirmisher crossing back and forth cannot repeatedly recall troops,
      // shrink occupied land, re-pave a route or earn construction events.
      const old=t.stand;
      const fixedTip=LINES[t.line-1] ?? 0;
      let lost=oldLines[t.side]!==t.line;
      t.stand=t.forward=0;
      for (let i=1;i<SECTORS-1;i++) {
        const world=mapSector(t.side,i);
        const enough=t.towerCounts[i]>=3 && (s.variant==='swap'?canFortify(s,t.side,i):!fixedLine(s,world));
        const eligible=enough && s.control[world]===(1<<t.side);
        const tip=tips[t.side*SECTORS+i];
        if (eligible) {
          if (!t.garrisons[i]) establish(s,t,i,tip);
          t.outposts[i]=tip.slot;
          s.control[world]|=FIELD;
          if (tip.slot>fixedTip) t.forward=i;
        } else if (t.outposts[i]) delete t.outposts[i];
        if (enough && (eligible || t.garrisons[i])) {
          t.garrisons[i]=tip.slot;
          if (tip.slot>fixedTip) t.stand=i;
        } else if (t.garrisons[i]) {
          delete t.garrisons[i];
          milestone(s,t.side,"前哨防线失守 · 战区 "+(i+1));
          lost=true;
        }
      }
      if (lost) {
        const displaced=s.units.filter(u=>u.side===t.side && u.retreatLine!==undefined &&
          (u.retreatLine<0 ? !t.garrisons[-u.retreatLine] : u.retreatLine<t.line));
        if (displaced.length) withdraw(s,t.side,displaced);
        if (old ? !t.garrisons[old] : oldLines[t.side]!==t.line) regroupAtLine(s,t);
      }
      if (t.stand>old) {
        delete t.rallyUntil;
        delete t.rallyEdge;
      }
    }
    for (const u of s.units) {
      if (u.slot===undefined || u.line || !isTower(u.id)) continue;
      const i=sectorAt(u.slot);
      if (s.teams[u.side].outposts[i]) u.outpost=i;
      else if (u.outpost) delete u.outpost;
    }
  }

  function random(s) {
    s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
    return s.seed / 4294967296;
  }

  // Strategy runs on the match clock. Economic targets count the original
  // installations in merged sites. Pending orders use one production slot.
  const strategy = [
    { mines: 5,  factories: 2,  period: 19, memory: 14, reserve: 1, posts: 1, review:60 },
    { mines: 8,  factories: 4,  period: 14, memory: 24, reserve: 1, posts: 2, review:42 },
    { mines: 14, factories: 7,  period: 12, memory: 30, reserve: 2, posts: 3, review:30 },
    { mines: 17, factories: 9,  period: 10, memory: 38, reserve: 3, posts: 4, review:18 },
    { mines: 20, factories: 10, period: 9, memory: 48, reserve: 3, posts: 4, review:10 },
  ];
  // Compare with tests/ai-benchmark.cjs --search. An emergency counter can
  // interrupt the order without losing the next member of the column.
  const columns = {
    patrol: ["rifle","tank","rocket","heavy","smg","mortarCrew","tank","heli","flak","howitzer"],
    combined: ["rocket","tank","mortarCrew","lancer","heavy","behemoth","flak","sniper","howitzer","coil","fighter","prismTank"],
    siege: ["maus","volley","sniper","cryo","apocalypse","howitzer","bastion","psychic","carrier","volley","hunter","prismTank"],
    wings: ["tank","fighter","veil","carrier","behemoth","bastion","volley","fortress","support","apocalypse","bomber","storm","rocket"],
    disrupt: ["sniper","mortarCrew","psychic","cryo","ram","prismTank","bomber","bastion","hunter","volley","apocalypse","carrier"],
  };

  function assess(s) {
    const { ai, time, difficulty: level } = s;
    const team = s.teams[1], policy = strategy[level];
    const own = [], enemy = [], army = new Map();
    for (const u of s.units) {
      if (u.hp <= 0 || u.convoy) continue;
      if (u.side) {
        if (!mobile(u.id) || u.returning) own.push(u);
        else army.set(unitKey(u), u);
      } else if (!u.returning && visible(s, 1, u)) enemy.push(u);
    }
    const field = [...army.values()];
    // A wave may not cancel a supply run or turn reinforcements around
    // halfway through a defensive regroup. Guard duty ends on arrival.
    const onSupply = u => s.supply && ai.supplyOrder === s.supply.start && ai.runnerKey === unitKey(u);
    const ready = field.filter(u => (u.holding || u.guard) && !def(u).suicide && !onSupply(u));
    const deployed = field.filter(u => !u.holding && !u.guard && u.destination === undefined &&
      !def(u).flyby && !def(u).suicide);
    const charges = field.filter(u => def(u).suicide && !def(u).rammer && (u.holding || u.guard || u.destination !== undefined));
    const rammers = field.filter(u => def(u).rammer && (u.holding || u.guard) && !u.retreating);
    const roster = [...own, ...field, ...team.queue];
    const counts = Object.create(null);
    for (const u of roster) counts[u.id] = (counts[u.id] || 0) + (u.stacks || 1);
    const number = (...ids) => ids.reduce((n,id) => n + (counts[id] || 0), 0);
    const buildings = roster.filter(u => defense(u.id) && !u.line);
    // Enemy sighting memory changes purchases only. Orders aimed at a
    // specific unit may still target only what is visible to an allied scout.
    const intel = ai.intel ??= {};
    function remember(key, seen) {
      if (seen) intel[key] = time + policy.memory;
      return intel[key] >= time;
    }
    const air = remember("air", enemy.some(u => u.y));
    const fleet = remember("fleet", enemy.some(u => def(u).group === "fleet"));
    const armor = remember("armor", enemy.some(u => def(u).kind === "armor"));
    // Estimate a head-on ram at first contact with a visible vehicle.
    // A second column beyond the blast radius adds no value to this strike.
    let ramYield = 0;
    if (s.difficulty === 4) {
      const tanks = enemy.filter(u=>targetClass(u)==="armor" && !def(u).suicide).sort((a,b)=>b.x-a.x);
      const reach = catalog.ram.splash - catalog.ram.range;
      for (let i=0;i<tanks.length;i++) {
        let value=0;
        for (let j=0;j<blastRanks.armor.length && i+j<tanks.length;j++) {
          const gap=tanks[i].x-tanks[i+j].x;
          if (gap>reach) break;
          value+=blastRanks.armor[j]*(1-chargeEdgeLoss*gap/reach);
        }
        ramYield=Math.max(ramYield,value);
      }
    }
    // The enlarged basic squad is still one contact. Counter a cluster of
    // squads, not five individual soldiers spread across the whole map.
    const infantry = enemy.filter(u => def(u).kind === "inf").sort((a,b)=>a.x-b.x);
    // A sighted screen must be ahead of the marksmen in the same local fight.
    const screened = level>=2 && remember("screened",enemy.some(t=>t.id==="maus" &&
      infantry.some(u=>u.id==="sniper" && t.x-u.x>=-40 && t.x-u.x<=520)));
    const mass = remember("mass", infantry.some((u,i)=>i>=5 && u.x-infantry[i-5].x<360));
    // Remember distinct scouted squads, not members or repeated sightings.
    // Spaced waves thus call for more cover without granting production intel.
    const raids = ai.raids ??= {};
    for (const u of enemy) if (def(u).suicide && (!def(u).rammer || u.ramming)) {
      raids[unitKey(u)] = {id:u.id, until:time + policy.memory};
    }
    let sappers=0, rams=0, dives=0;
    for (const [key,raid] of Object.entries(raids)) {
      if (raid.until < time) delete raids[key];
      else if (raid.id === "ram") rams++;
      else if (raid.id === "kamikaze") dives++;
      else sappers++;
    }
    const rush = sappers + rams > 0;
    const minefield = remember("minefield", enemy.some(u=>u.id==="landmine"));
    const interference = remember("interference", enemy.some(u=>u.id==="scrambler"));
    const column = remember("column", enemy.filter(u=>armored(def(u))).length>=2);
    const flak = remember("flak", enemy.some(u=>def(u).airOnly || ["flak","bastion","fighter","lancer","flakTower","missile"].includes(u.id)));
    const guns = remember("guns", enemy.some(u => defense(u.id) && def(u).damage));
    const aa = remember("aa", enemy.some(u => def(u).airOnly || (screened && (u.id==="flak" || u.id==="bastion"))));
    const artillery = remember("artillery", enemy.some(u => def(u).arc));
    const suppression = remember("suppression", enemy.some(u=>
      def(u).effect === "prism" || def(u).effect === "flame" || u.id === "grenadier" || u.id === "mortarCrew"));
    const industry = remember("industry", enemy.some(u => economy(u.id)));
    // The front tower of the current defensive line need not be the highest
    // point ever reached. Losing a line moves the rally point and the reserves.
    const anchor = Math.min(team.garrisons[team.stand] ?? defensePoint(team) ?? (s.relay?RELAY.edge+290:290), team.buildEdge);
    const inbound = enemy.filter(u => mobile(u.id) && !def(u).flyby && !def(u).rammer && WIDTH-u.x < anchor + 770);
    if (inbound.length) ai.holdUntil = time + 4;
    const line = team.stand ? -team.stand : team.line;
    const fellBack = ai.line !== undefined && line > ai.line;
    if (line !== ai.line) {
      if (fellBack) {
        ai.holdUntil = time + 9;
        ai.progress = team.buildEdge;
        ai.advanceAt = time;
        delete ai.followAt;
      }
      ai.line = line;
      ai.fortAt = time;
    }
    const defend = ai.holdUntil > time;
    if (team.buildEdge > (ai.progress ?? 0) + 260) {
      ai.progress = team.buildEdge;
      ai.advanceAt = time;
    }
    const stalled = time - (ai.advanceAt ?? 0) > 75;
    return { team, policy, anchor, enemy, field, ready, deployed, inbound, defend, stalled, fellBack,
      minefield, interference, column, flak, air, fleet, armor, ramYield, screened, mass, rush, sappers, rams, dives, charges, rammers, suppression, guns, aa, artillery, industry, number, buildings,
      mines: number("mine"), factories: number("factory") };
  }

  // All plans use the same prices and production queue. Retain a separate
  // place in each build order so frequent reviews don't repeat its first card.
  function adopt(ai, plan) {
    if (ai.plan === plan) return;
    const cursors=ai.cursors ??= {};
    if (ai.plan) cursors[ai.plan]=ai.next || 0;
    ai.plan=plan;
    ai.next=cursors[plan] || 0;
  }

  function regroup(s, a) {
    const { ai, time, difficulty:level } = s;
    const losses = (ai.lostGroups || 0) - (ai.lastLosses || 0);
    const broken = a.fellBack || (level >= 2 && losses >= 4 && losses > a.field.length / 2);
    const fortified = a.minefield || a.interference || a.guns || a.stalled || time >= OVERTIME;
    let choice = "combined";
    if (!level) {
      // The introductory commander follows a predictable infantry column.
      choice = fortified && !a.defend ? "combined" : "patrol";
    } else if (a.defend || broken || a.rush || a.mass) {
      choice = level >= 2 && (broken || a.mass || a.rush || a.armor) ? "disrupt" : "combined";
    } else if (!a.aa && (a.fleet || (level >= 2 && a.artillery))) {
      choice = "wings";
    } else if (fortified) {
      choice = "siege";
    }
    adopt(ai,choice);
    ai.lastLosses = ai.lostGroups || 0;
    ai.reviewAt = time + a.policy.review;
  }

  // Re-evaluate at most once per decision window, or immediately after a
  // breakthrough. Only the same public economy as the comparison panel, our
  // own casualties and scouted forces are inputs. No opponent queue or stats.
  function evaluate(s, a) {
    const { ai, time } = s;
    const [opponent, own] = economySnapshot(s);
    const deficit = Math.max(0, Math.min(4, (opponent.income - own.income) / 12)) +
      Math.max(0, Math.min(3, (opponent.rate - own.rate) * 2));
    const lost = Math.max(0, (ai.lostGroups || 0) - (ai.lastLosses || 0));
    const ratio = lost / Math.max(4, lost + a.field.length);
    const siege = a.number("volley","howitzer","mortarCrew");
    const interceptors = a.number("flak","bastion","fighter");
    const enemyAir = a.enemy.filter(u => u.y).length;
    const near = new Set(a.inbound.map(unitKey)).size;
    const fortified = a.enemy.some(u => u.line);
    const pressure = Math.min(4, near) + (a.defend ? 3 : 0);
    const scores = {
      combined: 3 + deficit + (a.mines < 5 ? 3 : 0) - pressure,
      siege: 2 + (a.interference || a.minefield ? 4 : 0) + (a.guns ? 4 : 0) + (fortified ? 3 : 0) + (a.aa ? 2 : 0) +
        (a.stalled ? 2 : 0) + (!siege ? 1 : 0) + (time >= OVERTIME ? 3 : 0) - pressure / 2,
      wings: 2 + (a.mass && !a.flak ? 3 : 0) + (a.artillery ? 4 : 0) + (a.fleet ? 4 : 0) + (a.armor ? 2 : 0) +
        Math.min(4, Math.max(0, enemyAir - interceptors)) - (a.aa ? 5 : 0),
      disrupt: 1 + pressure + Math.min(4,Math.max(0,a.ramYield-1)*2) + (a.fellBack ? 6 : 0) + (a.mass || a.rush ? 3 : 0) +
        Math.round(ratio * 5) + (a.team.line >= 3 && a.defend ? 2 : 0),
    };
    const ranked = Object.keys(scores).sort((x,y) => scores[y] - scores[x]);
    // Choose a plausible second option on one in ten calls, never a forced
    // loss. A fixed simulation seed reproduces both the roll and the result.
    const choice = random(s) < .9 ? ranked[0] : ranked[1];
    adopt(ai,choice);
    ai.best = ranked[0];
    ai.scores = scores;
    // The panel exposes totals, not the enemy's building count. Keep only
    // the last observed totals for marginal investment decisions.
    ai.market = { income: opponent.income, rate: opponent.rate };
    ai.lastLosses = ai.lostGroups || 0;
    ai.reviewAt = time + (a.defend || a.enemy.length ? a.policy.review : 16);
  }

  // Use normal move orders to stage behind an advancing tank. Releasing
  // both at spawn would let the faster charges run past it on a long map.
  function escortCharges(s, a, order) {
    const { ai, time } = s;
    const { charges, deployed, ready, inbound, enemy } = a;
    if (!charges.length) {
      delete ai.escort;
      return;
    }
    const front = Math.min(...charges.map(u=>u.x));
    const column = charges.filter(u=>u.x-front<SCREEN/2);
    const ground = enemy.filter(u=>!u.y && def(u).damage);
    const breach = inbound.some(u=>!u.y && front-u.x < 520);
    let tank = deployed.find(u=>u.uid === ai.escort);
    if (!tank) {
      // On losing the escort in combat, finish the attack before the
      // defenders can change targets. Else link up with a replacement.
      const exposed = ai.escort && ground.some(u=>Math.abs(front-u.x) < 620);
      if (exposed || breach) {
        order("attack",column);
        delete ai.escort;
        return;
      }
      tank = deployed.filter(u=>escortTank(u) && u.x < front && front-u.x < SCREEN)
        .sort((u,v)=>v.x-u.x)[0];
      if (!tank) {
        const lead = ready.find(u=>escortTank(u) && !u.counterUid);
        if (lead && order("attack",[lead])) ready.splice(ready.indexOf(lead),1);
        else if (time > OVERTIME || inbound.some(u=>!u.y && Math.abs(front-u.x)<SCREEN)) order("attack",column);
        return;
      }
      ai.escort = tank.uid;
    }
    if (front - tank.x > SCREEN) {
      delete ai.escort;
      return;
    }
    const near = ground.some(u=>!def(u).airOnly &&
      Math.abs(u.x-tank.x) <= Math.max(300,(u.groundRange || def(u).groundRange || u.range || def(u).range)+30));
    if (near || tank.firedUntil > time || tank.hitUntil > time || front < tank.x || tank.x <= 420) {
      order("attack", column.filter(u=>u.x-tank.x<=SCREEN));
      delete ai.escort;
      return;
    }
    const target = Math.min(WIDTH-100, tank.x+260);
    const following = column.filter(u=>u.x > target+55 &&
      (u.destination === undefined || u.destination > target+55));
    order("move",following,{position:WIDTH-target});
  }

  function maneuver(s, a) {
    const { ai, difficulty: level, time } = s;
    const { team, ready, deployed, defend, inbound, anchor, policy } = a;
    const order = (type, group, extra) => group.length &&
      !command(s, 1, { type, ids: group.map(u => u.uid), ...extra });
    escortCharges(s,a,order);
    // Five seconds of head start alone is not enough on a long march.
    // Use ordinary move orders so the faster squads stay behind the hull.
    if(level>=3 && !defend && time<OVERTIME){
      const tank=deployed.find(u=>u.id==="maus" && !u.retreating);
      if(tank){
        const squads=a.field.filter(u=>u.id==="sniper" && !u.retreating && !u.counterUid &&
          (!u.holding || ready.includes(u)) && u.x>=tank.x-80 && u.x<tank.x+SCREEN)
          .sort((a,b)=>a.x-b.x).slice(0,2);
        const target=tank.x+125;
        for(const u of squads){
          if(ready.includes(u))ready.splice(ready.indexOf(u),1);
          if(u.destination!==undefined && Math.abs(u.destination-target)<70)continue;
          if(u.guard && Math.abs(u.x-target)<70)continue;
          order("move",[u],{position:WIDTH-target});
        }
      }
    }
    // Ramming aircraft launch independently of the ground escort. Commit
    // against visible aircraft or clustered targets, not a lone distant tower.
    if (a.rammers.length && (time>=OVERTIME || a.enemy.some(u=>u.y && !def(u).flyby) ||
        a.enemy.filter(u=>!u.y && mobile(u.id)).length>=3)) order("attack",a.rammers);
    // Use the same visible targets and attack orders as a player. One
    // splash weapon can clear a mine without diverting the entire column.
    if ((a.minefield || a.interference) && !(ai.clearAt>time)) {
      for(const site of a.enemy.filter(u=>u.id==="landmine" || u.id==="scrambler")){
        const guns=deployed.filter(u=>!u.focusUid && !u.counterUid && !u.salvo &&
          def(u).arc && def(u).blast && Math.abs(u.x-site.x)<=counterRange(u,site));
        if(guns.length && order("attack",guns.slice(0,site.id==="landmine"?1:2),{target:site.uid})){
          ai.clearAt=time+[6,4,3,2,1.5][level];
          break;
        }
      }
    }
    if (level >= 2 && a.enemy.length && !(ai.focusAt > time)) {
      // Concentrate only weapons already in range. Don't send an escort
      // past an enemy tank just because its artillery was seen behind it.
      const priority = u => (def(u).suicide ? 8 :
        a.screened && u.id==="sniper" ? 6 : def(u).arc ? 5 : def(u).airOnly || def(u).blast || u.line ? 3 : 0) +
        (u.hp < u.maxHp * .4 ? 2 : 0);
      const threats = a.enemy.filter(u => def(u).damage && priority(u) > 0)
        .sort((a,b) => priority(b) - priority(a) || a.hp - b.hp);
      for (const target of threats) {
        const group = deployed.filter(u => !u.focusUid && !u.counterUid && def(u).damage &&
          !u.salvo && Math.abs(target.x-u.x) <= counterRange(u, target));
        if (group.length >= 2 && order("attack", group, {target: target.uid})) break;
      }
      ai.focusAt = time + (level === 4 ? 1.2 : 2.5);
    }
    const flight = ready.filter(u => def(u).flyby);
    const reserves = ready.filter(u => !def(u).flyby);
    // Intercept aircraft immediately. For bombing a fort, wait for ground
    // guidance or an exposed mobile column instead of feeding the AA line.
    if (flight.length) {
      const exposed = a.enemy.some(u => !u.y && mobile(u.id));
      const guided = deployed.some(u => !u.y && a.enemy.some(v => v.line && Math.abs(v.x-u.x)<SCREEN));
      const fly = flight.filter(u => u.id==="fighter" ?
        a.air || (!a.aa && (time >= ai.waveAt || (a.mass && !a.flak))) : exposed || guided || ((a.minefield || a.interference) && !a.flak && !a.aa) || time >= OVERTIME);
      order("attack",fly);
    }
    // Against sustained production, let the guns cover a fresh column
    // instead of feeding a depleted vanguard a few vehicles at a time.
    if (level===4 && ai.depthUntil>time && time<OVERTIME && !ai.followAt &&
        deployed.length<6 && reserves.length<28 && time<(ai.reformUntil ??= time+70)) {
      ai.waveAt=time+2;
      return;
    }
    delete ai.reformUntil;
    let pressure = 0;
    if (defend) {
      // Let the line guns hold the formation. A unit moving to a rally point
      // keeps shooting but cannot attack-move until it reaches that point.
      if (level && !(ai.recallAt > time) && inbound.length) {
        const closest = inbound.reduce((x,u) => Math.max(x,u.x),-Infinity);
        const retreat = deployed.filter(u => u.x < closest - def(u).range - 60);
        const line = Math.max(155, Math.min(anchor + 30, WIDTH - closest - 70));
        if (order("move", retreat, { position: line })) ai.recallAt = time + 6;
      }
      pressure = new Set(inbound.map(unitKey)).size;
      if (reserves.length < Math.max(5, pressure + policy.reserve + 1)) {
        ai.waveAt = time + 1;
        return;
      }
    }
    if (time < ai.waveAt) return;
    // Hold the battery with a reserve. Counterattack locally, never march
    // the entire defence into the empty deployment zone.
    if(s.attacker===0 && !inbound.length){
      const scouts=reserves.filter(u=>!def(u).heal && !def(u).suicide);
      if(scouts.length>=6)order("move",scouts.slice(0,2),{position:Math.min(team.buildEdge+420,anchor+610)});
      ai.waveAt=time+difficulties[level].interval;
      return;
    }
    if (ai.pressureUntil > time && level >= 2 && !defend && !ai.followAt &&
        deployed.length < 3 && time < OVERTIME && reserves.length < 3 + level * 3 &&
        time < (ai.rallyUntil ??= time + 6 * level)) {
      ai.waveAt = time + 2;
      return;
    }
    delete ai.rallyUntil;
    const guardScore = u => def(u).range +
      (a.rams && u.id==="hunter" || a.sappers && u.id==="prismTank" ? 500 : a.rush && u.id==="cryo" ? 320 : 0);
    const reserve = reserves.filter(u => !u.y && !def(u).arc && !def(u).heal &&
      u.x > WIDTH - anchor - 440)
      .sort((a,b) => guardScore(b) - guardScore(a));
    const guards = level === 4 && ai.plan === "disrupt" ? policy.reserve + 1 : policy.reserve;
    const keep = s.attacker===1 ? 0 : defend ? Math.min(guards+1,Math.max(guards,pressure)) :
      time >= OVERTIME ? 0 : Math.min(guards, Math.floor(a.field.length / 4));
    // Leave a sniper escort available for the heavy wave rather than
    // assigning all of the long-range shooters to garrison duty.
    const escort = level>=3 && !defend && reserves.some(u=>u.id==="maus");
    const guard = (escort ? reserve.filter(u=>u.id!=="sniper" && u.id!=="maus") : reserve).slice(0, keep);
    const force = reserves.filter(u => !guard.includes(u));
    const engaged = deployed.some(u => a.enemy.some(v => Math.abs(v.x-u.x) <= def(u).range+80));
    const need = engaged || time >= OVERTIME ? 1 : deployed.length >= 3 ? 2 : level >= 2 ? 5 : 3;
    if (force.length < need && time < ai.waveAt + 8) return;
    const atHome = guard.filter(u => u.holding && !u.counterUid);
    if (!defend && atHome.length) order("move", atHome, { position: Math.max(150, anchor - 30) });
    // On the extended map fast scouts and air cover can outrun slow armour
    // by an entire screen. Give the heavy echelon a head start.
    const heavy = force.filter(u => def(u).speed <= 62 && !(escort && u.id==="sniper"));
    const stagger = level >= 3 && !defend && !engaged && !ai.followAt &&
      (escort && force.some(u=>u.id==="sniper") || (heavy.length>=2 && force.length>=5)) &&
      heavy.length < force.length && time < OVERTIME;
    if(s.attacker===0){
      order("move",force,{position:Math.min(team.buildEdge+120,anchor+270)});
      ai.waveAt=time+6;
      return;
    }
    if (order("attack", stagger ? heavy : force)) {
      if (stagger) {
        ai.followAt = time + 5;
        ai.waveAt = ai.followAt;
      } else {
        delete ai.followAt;
        const relief = Math.max(7, difficulties[level].interval - 5);
        ai.waveAt = time + (engaged ? relief : difficulties[level].interval) + random(s) * 2;
      }
    } else ai.waveAt = time + 2;
  }

  // Spend at most one order per decision. Wait for a chosen counter rather
  // than draining the treasury on the cheapest unit whenever short of cash.
  function procure(s, a) {
    const { ai, difficulty: level, time } = s;
    const { team, number, mines, factories, buildings, air, fleet, armor, mass, rush, sappers, rams,
      guns, aa, artillery, defend, anchor, policy } = a;
    const packed = level === 4 && a.ramYield >= 1.85;
    const veteran = level >= 2;
    const available = id => !buyCooldown(s, 1, id);
    const buy = (id, position) => {
      if (command(s, 1, { type: "buy", id, position })) return false;
      ai.builds = mobile(id) ? 0 : (ai.builds || 0) + 1;
      if (mobile(id)) ai.recruited = (ai.recruited || 0) + 1;
      return true;
    };
    // Production time is shared. Maintain reinforcements while investing,
    // including after the loss of a merged building worth several mines.
    const full = armyCount(s,1) >= MAX_ARMY;
    const replenish = mines && time > 15 && !full && ai.builds >= (defend || a.field.length < 4 ? 1 : 2);
    const construct = (id, preferred, maxDistance = Infinity) => {
      if (replenish || !available(id)) return false;
      const x = previewSite(s, 1, id, preferred);
      if (x === null || Math.abs(x - preferred) > maxDistance) return false;
      if ((economy(id) || id === "radar") && a.enemy.some(u => def(u).damage &&
          WIDTH - u.x < x + def(u).range + 65 && !def(u).flyby)) return false;
      return team.gold < catalog[id].cost || buy(id, x);
    };
    const lastOrder = id => team.buyReady[id] ? team.buyReady[id] - cooldownFor(s,1,catalog[id].cooldown) : -1;
    const lacking = ids => ids.filter(available).sort((a,b) =>
      number(a) - number(b) || lastOrder(a) - lastOrder(b))[0];
    const choose = ids => {
      const id = lacking(ids);
      return id && (team.gold < catalog[id].cost || buy(id));
    };
    const near = (u, x) => Math.abs((u.slot ?? u.position) - x) < 550;
    const home = buildings.filter(u => def(u).damage && near(u, anchor));
    // Keep a heavy core in production against expanding combined armies.
    // Limit rebuilding exposed batteries to one support decision per interval.
    const urgent = defend && a.ready.length < 4 && team.gold < catalog.tank.cost;
    if (!veteran && ai.pressureUntil > time && !full && !defend && !(ai.supportAt > time)) {
      // Lower levels fill one gap at a time within their ordinary budgets.
      const counter = air ? "flak" : mass || rush ? "heavy" : armor ? "hunter" : "tank";
      if (!number(counter) && available(counter) && team.gold >= catalog[counter].cost && buy(counter)) {
        ai.supportAt = time + (level ? 25 : 38);
        return;
      }
    }
    if (veteran && ai.pressureUntil > time && defend && ai.supportAt == null) {
      // Keep the immediate specialist response on first contact.
      ai.supportAt = time + 3;
    } else if (veteran && ai.pressureUntil > time && !urgent) {
      const pace = [9,7,5][level-2];
      const expand = !defend || a.field.length >= 6 || team.gold >= 600;
      if (time >= 45 && !number("radar") && team.gold >= catalog.radar.cost &&
          construct("radar", Math.max(BUILD_MIN, anchor-350), 250)) return;
      if (expand && time < OVERTIME) {
        const target = Math.min([18,24,32][level-2], 4 + Math.floor(time / pace));
        if (mines < target && available("mine") && (team.gold < catalog.mine.cost || buy("mine"))) return;
        if (factories < Math.floor(mines * .67) && available("factory") &&
            (team.gold < catalog.factory.cost || buy("factory"))) return;
      }
      if (level===4 && ai.depthUntil>time && !(ai.batteryAt>time) && team.gold>=550) {
        const battery = [air && "sam",armor && "antitank","prism","sam","rail","flakTower"];
        const gun=battery.find(id=>id && !home.some(u=>u.id===id) && available(id));
        if(gun && construct(gun,anchor-65*home.length,340)){
          ai.batteryAt=time+12;
          return;
        }
      }
      if (!full && ai.supportAt > time) {
        const cover = air ? ["bastion","fighter"] : [];
        const siege = a.interference || guns ? ["bomber","volley"] : ["sniper","bomber"];
        const specialist = ai.plan === "siege" ? siege[0] :
          ai.plan === "wings" ? "fighter" : ai.plan === "disrupt" ? "veil" : "prismTank";
        const priorities = [
          (mass || rush) && !number("prismTank") && "prismTank",
          air && !number("bastion","fighter") && "fighter",
          armor && !number("breaker") && "breaker",
          "apocalypse", ...cover, (!aa || (ai.depthUntil>time && !number("carrier"))) && "carrier", "maus",
          armor && number("breaker") <= number("maus","apocalypse") && "breaker",
          specialist, "prismTank", ...siege, "veil", fleet && "lancer",
          armor && "hunter", "carrier", "tank"
        ];
        const id = priorities.find(id => id && available(id));
        if (id && (team.gold < catalog[id].cost || buy(id))) return;
      }
      ai.supportAt = time + [6,9,12][level-2];
      if (!defend && !buildings.some(u=>u.id==="scrambler" && near(u,anchor)) &&
          team.gold >= catalog.scrambler.cost && construct("scrambler",anchor+90,200)) return;
    }
    const exposedAA = ai.exposedAA?.until > time && near(ai.exposedAA,anchor);
    if(!full && veteran && artillery && !number("aegis") && number("maus","tank","apocalypse","behemoth")>=2 &&
        lastOrder("aegis")<time-35 && team.gold>=catalog.aegis.cost+300 && choose(["aegis"]))return;
    if(veteran && artillery && !buildings.some(u=>u.id==="interceptor") && time>45 &&
        team.gold>=catalog.interceptor.cost && construct("interceptor",anchor-130,240))return;
    if(!full && veteran && time>60 && !number("engineer") && number("tank","behemoth","maus","apocalypse")>=2 &&
        lastOrder("engineer")<time-40 && team.gold>=150 && choose(["engineer"]))return;
    const repeatedDives = level===4 && a.dives>=2;
    const raids = sappers+rams;
    const counters = [];
    if (repeatedDives) counters.push("harpoon");
    if (level===4 && rams>=2) counters.push("jammer");
    if (rams) counters.push("antitank");
    if (sappers) counters.push(sappers > 1 ? "flame" : "tower");
    if (raids > 1) counters.push("frost");
    if (veteran && rams > 1) counters.push("rail");
    if (veteran && sappers > 1) counters.push("prism");
    const missing = counters.find(id=>!home.some(u=>u.id===id) && available(id));
    const placeGun = () => {
      const has = id => home.some(u => u.id === id);
      const id = air && !exposedAA && !has("sam") ? "sam" : fleet && !has("harpoon") ? "harpoon" :
        missing || (armor && !has("rail") ? "rail" :
        mass && !has("prism") ? "prism" : lacking(["battery","antitank","prism","jammer"]));
      if (repeatedDives && id==="harpoon" && has("sam")) {
        const sam=home.find(u=>u.id==="sam");
        return construct(id, (sam.slot ?? sam.position)+90, 150);
      }
      return id && construct(id, Math.max(BUILD_MIN, anchor + 115 - home.length * 101), 440);
    };
    // When a heavy response would finish too late, send the cheapest
    // suitable infantry immediately. Do not reset the planned column.
    if (!full && defend && a.inbound.length && a.ready.length < 4 && !team.queue.length &&
        !(ai.reliefAt > time) && team.gold < catalog.tank.cost) {
      const gap = a.inbound.reduce((dist,u)=>Math.min(dist,WIDTH-u.x-anchor-def(u).range),Infinity);
      const wait = (catalog.tank.cost-team.gold)/Math.max(1,team.income);
      if (gap < (wait + catalog.tank.time/productionRate(s,1))*80) {
        const urgent = air || armor ? ["rocket","heavy","rifle"] : ["heavy","smg","rifle"];
        const id = urgent.find(id=>available(id) && team.gold>=catalog[id].cost);
        if (id && buy(id)) { ai.reliefAt=time+8; return; }
      }
    }
    if (air && level && !home.some(u => def(u).airOnly)) {
      if (!exposedAA && placeGun()) return;
      if (exposedAA && !full && !(ai.mobileAAAt > time)) {
        const id = ["flak","rocket","fighter"].find(id=>available(id) && team.gold>=catalog[id].cost);
        if (id && buy(id)) { ai.mobileAAAt=time+10; return; }
      }
    }
    if (veteran && rush && !full && !(ai.screenAt > time)) {
      const counter = rams && number("hunter") < Math.min(2,rams) ? "hunter" :
        sappers >= 2 && !number("prismTank") ? "prismTank" :
        sappers && !number("heavy","prismTank") ? "heavy" : null;
      if (counter && available(counter) && buy(counter)) {
        ai.screenAt=time+7;
        return;
      }
    }
    if (a.screened && !full && !rush && !(ai.breakScreenAt>time)) {
      // Use armor against the screen. Avoid feeding exposed anti-tank
      // infantry to the snipers. Add an air raid only without known AA.
      const ground = number("apocalypse","behemoth","breaker");
      const options = !ground ? ["behemoth","breaker","apocalypse"] :
        !aa && !number("bomber","gunship") ? ["bomber","gunship"] :
        !number("volley","howitzer") ? ["volley","howitzer"] :
        ground<2 ? ["apocalypse","behemoth","breaker"] : [];
      const counter=options.find(id=>available(id) && team.gold>=catalog[id].cost);
      if(counter && buy(counter)){
        ai.breakScreenAt=time+(level===4?6:10);
        return;
      }
    }
    if (defend && !home.length && !exposedAA && placeGun()) return;
    if ((raids >= 2 || repeatedDives) && missing && time < OVERTIME && !(ai.interceptAt > time) &&
        home.length < policy.posts+2 && placeGun()) {
      ai.interceptAt = time + 15;
      return;
    }
    if(s.relay && level>0 && !full && !team.queue.some(q=>def(q).kind==="inf") &&
        !a.field.some(u=>!def(u).suicide && def(u).kind==="inf" && u.x<=RELAY.center+1000) &&
        a.field.filter(u=>def(u).kind==="inf" && !def(u).suicide).length<2 &&
        choose(air?["rocket","rifle"]:["rifle","smg"]))return;
    if (!mines && construct("mine")) return;
    const invest = !defend || a.field.length >= 5 || team.gold >= 470;
    if (invest && time < OVERTIME) {
      const ahead = level < 2 ? 0 : level === 4 && ai.plan === "combined" ? 16 : a.industry ? 10 : 4;
      const pace = policy.period;
      const wantMines = Math.min(policy.mines, 1 + Math.floor((time + ahead) / pace));
      const wantFactories = Math.min(policy.factories, Math.floor((time + ahead + pace) / (2 * pace)));
      const capacity = productionRate(s,1);
      const cash = team.gold > 650 && factories < policy.factories;
      const idle = !team.queue.length && factories && time > 35 &&
        team.income < capacity * 43 && mines < policy.mines;
      if (!factories && mines && wantFactories && construct("factory")) return;
      if (cash && (mines > factories || team.gold > 1200) && construct("factory")) return;
      if ((idle || mines < wantMines) && construct("mine")) return;
      if (factories < wantFactories && mines > factories && construct("factory")) return;
      // Against a player still expanding beyond our opening, alternate
      // catching up and replenishing. Stop in a raid or near the final push.
      if (level === 4 && time > 240 && ai.market && !defend && time < OVERTIME - 40 &&
          !ai.builds && !(ai.expandAt > time) && (full || a.field.length >= 6)) {
        const behind = ai.market.income > incomeOf(s,1,mines,factories) + 2;
        const slow = ai.market.rate > rateFor(factories)*(s.attacker===1?SIEGE.production:1) + .12;
        const id = slow && (!behind || team.gold > 670) ? "factory" : behind ? "mine" : null;
        if (id && team.gold >= catalog[id].cost && construct(id)) {
          ai.expandAt = time + (ai.plan === "combined" ? 6 : 10);
          return;
        }
      }
    }
    if (level && time > 42 && !defend && !buildings.some(u=>u.id==="radar" && near(u,anchor)) &&
        construct("radar", Math.max(BUILD_MIN,anchor-285), 240)) return;
    if ((defend || time > 55) && !(ai.fortAt > time) && time < OVERTIME) {
      const posts = s.attacker===0 ? Math.min(policy.posts+3,2+Math.floor(time/65)) : Math.min(policy.posts, 1 + Math.floor(time / 95));
      const edge = team.buildEdge - 150;
      // Put the outpost behind living troops, not at an abandoned high-water
      // mark from a scout who has already been killed.
      const sector=sectorAt(edge);
      const forward = veteran && !defend && edge > anchor + 800 &&
        a.deployed.some(u => Math.abs(WIDTH-u.x-edge) < 350 && !u.y);
      const buildPost=()=>{
        if (!forward) return false;
        // Do not pave either home approach just to complete a field battery.
        if (edge < BUILD_MAX || !canFortify(s,1,sector))
          return !buildings.some(u=>near(u,edge)) && construct(air?"sam":"battery",edge,180);
        const guns=buildings.filter(u=>isTower(u.id) && sectorAt(u.slot ?? u.position)===sector);
        if (team.outposts[sector] || guns.length>=3) return false;
        const choices=air?["sam","battery","tower"]:["battery","sam","tower"];
        const id=choices.find(id=>available(id) && !guns.some(u=>u.id===id));
        if (!id || team.gold<catalog[id].cost) return false;
        const x=previewSite(s,1,id,edge);
        return x!==null && sectorAt(x)===sector && construct(id,x,0);
      };
      if ((home.length < posts && placeGun()) ||
          buildPost()) {
        ai.fortAt = time + (defend ? 9 : 38);
        return;
      }
    }
    // Protect a defended position, reserving the normal queue and money
    // for reinforcements. Include unfinished sites in the spacing checks.
    if (!team.entry && time>= [100,80,65,55,45][level] && time<OVERTIME &&
        !(ai.siteAt>time) && !replenish && mines && a.field.length>=2){
      const reserve=[180,160,140,120,100][level];
      const nearLine=buildings.filter(u=>near(u,anchor));
      const traps=nearLine.filter(u=>u.id==="landmine");
      const gap=raids>=2 ? 8 : [65,52,42,35,28][level];
      const limit=raids>=2 && veteran ? 3 : level>=3 ? 2 : 1;
      const planned=()=> {
        if((rush || defend || a.mass || a.column) && traps.length<limit && team.gold>=catalog.landmine.cost+reserve && available("landmine")){
          const edge=Math.min(team.buildEdge,anchor+270);
          for(let x=edge;x>=anchor-45;x-=100){
            const pos=previewSite(s,1,"landmine",x);
            if(pos!==null && Math.abs(pos-x)<=50 && traps.every(u=>Math.abs((u.slot??u.position)-pos)>=95) &&
                buy("landmine",pos))return true;
          }
        }
        if(team.gold<catalog.scrambler.cost+reserve || !available("scrambler"))return false;
        const battery=s.units.filter(u=>u.side===1 && u.hp>0 && !u.convoy && isTower(u.id) && near(u,anchor));
        if(battery.length<2 || (!defend && battery.length<3))return false;
        const pos=previewSite(s,1,"scrambler",Math.min(team.buildEdge,anchor+95));
        return pos!==null && Math.abs(pos-anchor)<=200 && buildings.every(u=>u.id!=="scrambler" || !near(u,pos)) &&
          buy("scrambler",pos);
      };
      if(planned()){ai.siteAt=time+gap;return;}
    }
    if (full) return;
    const squads = a.field.length + team.queue.filter(q => mobile(q.id)).length;
    // Always leave part of the queue for the main column. Repeated sightings
    // of a single scout must not force endless counter-unit production.
    if (!ai.recruited || ai.recruited % (veteran ? 4 : 3) !== 0) {
      const siege = number("volley","howitzer","mortarCrew");
      const cover = number("fighter","flak","bastion");
      const hulls = number("tank","behemoth","maus","apocalypse","apc","heavy");
      const antiTank = number("hunter","lancer","breaker","psychic","rocket");
      const density = a.enemy.filter(u => !u.y && mobile(u.id)).length;
      if (level === 4 && ai.plan === "wings" && air && !number("fighter") && choose(["fighter"])) return;
      if (level === 4 && ai.plan === "disrupt" && defend && (mass || rush) && !number("cryo") && choose(["cryo"])) return;
      if (air && cover < Math.max(1, Math.ceil(squads / (fleet ? 4 : 7))) &&
          choose(fleet ? ["fighter","bastion","flak"] : ["flak","fighter","bastion"])) return;
      if (veteran && !aa && !number("kamikaze") && time>=80 && lastOrder("kamikaze")<time-32 &&
          (fleet || a.enemy.filter(u=>u.y && !def(u).flyby && !def(u).rammer).length>=2) && available("kamikaze") &&
          team.gold>=catalog.kamikaze.cost && buy("kamikaze")) return;
      if (rush) {
        // A gunner squad handles isolated runners. Repeated waves justify
        // splitting beams for infantry and a second anti-armour screen.
        if (rams && !number("hunter") && choose(["hunter"])) return;
        if (sappers > 1 && !number("prismTank") && choose(["prismTank"])) return;
        if (sappers && !number("heavy","prismTank") && choose(["heavy"])) return;
        if (raids >= 2 && !number("cryo") && choose(["cryo"])) return;
        if (veteran && rams >= 2 && number("hunter") < 2 && choose(["hunter"])) return;
        if (veteran && sappers >= 2 && !number("heavy") && choose(["heavy"])) return;
        if (level >= 3 && raids >= 3 && number("cryo") < 2 && choose(["cryo"])) return;
      }
      // Refresh one specialist at a time. Never hold the production queue
      // for a situational pick or confuse a mineral mine with a trap.
      if(!rush && !(ai.specialistAt>time)){
        const picks=[];
        if(a.minefield || a.interference){
          if(!number("volley","howitzer"))picks.push(...(a.interference?["volley","howitzer"]:["howitzer","volley"]));
          if(!a.flak && !aa && !number("bomber"))picks.push("bomber");
        }
        if(mass && !number("cryo"))picks.push("cryo");
        if(a.column && !a.screened && !number("coil"))picks.push("coil");
        if(mass && !a.flak && !aa && number("fighter")<(level>=3?2:1))picks.push("fighter");
        const pick=picks.find(id=>available(id) && team.gold>=catalog[id].cost);
        if(pick && buy(pick)){
          ai.specialistAt=time+[36,26,18,12,8][level];
          return;
        }
      }
      // Keep a small reserve for exposed ground groups. Pay for a lead
      // tank first, never repeatedly throw charges at an empty fort.
      const interval = [100,72,56,48,42][level];
      const opportunity = level === 4 ? mass || packed || (defend && armor) : mass || armor || density >= 3;
      if (ai.pairUntil > time && !rush && !a.suppression && a.charges.length &&
          available("sapper") && buy("sapper")) {
        delete ai.pairUntil;
        return;
      }
      if (opportunity && !rush && !a.charges.length && time >= (ai.chargeAt ?? interval)) {
        const escort = a.field.some(u=>escortTank(u) && WIDTH-u.x < anchor+650);
        if (!escort && !defend && !team.queue.some(escortTank)) {
          if (choose(["tank","behemoth"])) return;
        } else if (escort || defend) {
          const id = a.suppression || armor ? "ram" : "sapper";
          if (available(id) && team.gold>=catalog[id].cost && buy(id)) {
            ai.chargeAt=time+interval;
            if (veteran && mass && armor && !a.suppression && !defend) ai.pairUntil=time+7;
            return;
          }
        }
      }
      if (level>=3 && !defend && !rush && !air && !a.screened && (mass || ai.plan==="siege")) {
        if(!number("maus") && team.gold>=catalog.maus.cost && choose(["maus"]))return;
        if(number("maus") && number("sniper")<2 && choose(["sniper"]))return;
      }
      if (!a.screened && armor && antiTank < Math.max(packed ? 2 : 1, Math.ceil(squads/6)) &&
          choose(defend ? ["hunter","psychic","lancer"] : ["lancer","hunter","breaker"])) return;
      if (mass && !number("inferno","prismTank","mortarCrew","grenadier") &&
          choose(defend ? ["inferno","grenadier","prismTank"] : ["prismTank","mortarCrew","grenadier"])) return;
      if (veteran && artillery && !aa && !number("bomber") && choose(["bomber"])) return;
      if (!hulls && choose(level && time > 45 && !defend ? ["apocalypse","behemoth"] : ["tank","heavy"])) return;
      const siegeShare = level === 4 && ai.plan === "siege" ? 3 : 4;
      if ((guns || a.stalled || time >= OVERTIME) && siege < Math.max(2, Math.ceil(squads/siegeShare)) &&
          choose(["volley","howitzer","mortarCrew"])) return;
      if (veteran && siege && !number("sniper","drone","scout") && choose(["sniper","scout"])) return;
      if (level >= 3 && !aa && !number("carrier","fortress") && choose(["carrier","fortress"])) return;
    }
    const cycle = columns[ai.plan];
    for (let i=0; i<cycle.length; i++) {
      const index = (ai.next + i) % cycle.length;
      const id = cycle[index];
      if (level===4 && id==="ram" && !packed && !defend && !mass) continue;
      if (catalog[id].suicide && (rush || a.charges.length || ai.chargeAt > time)) continue;
      if (!available(id) || (aa && catalog[id].altitude && id !== "bastion")) continue;
      if (buy(id)) ai.next = (index + 1) % cycle.length;
      return;
    }
  }

  function computer(s) {
    const { ai, time, difficulty: level } = s;
    if (level && s.tick % FPS === 0 && !strikeReason(s, 1) && Tactics.strikeWorth(s,1))
      command(s, 1, { type: "strike" });
    if (time < ai.buyAt && (time < ai.waveAt || ai.checkedWave === ai.waveAt)) return;
    const a = assess(s);
    if (!(ai.reviewAt > time) || (a.fellBack && (level<4 || ai.scores))) {
      if (level===4) evaluate(s,a);
      else regroup(s,a);
    }
    // Read only public income at nightmare reviews or a scouted mixed column.
    if (!s.variant && !s.relay && s.attacker == null) {
      const expansion = level === 4 && ai.market?.income >= Math.min(150, 22 + time * .82);
      // Count squads once. A large infantry push, armour column or air wing
      // can each justify rebuilding the reserve without any specific card.
      const groups = new Set(a.enemy.filter(u => mobile(u.id)).map(unitKey)).size;
      const surge = time >= 60 && (groups >= 5 || (groups >= 2 &&
        (a.mass || a.column || (a.fleet && a.armor) || a.rush)));
      if (level===4 && (ai.market?.income>=90 && ai.market.rate>=2.5 || groups>=8))
        ai.depthUntil=time+a.policy.memory;
      if (expansion || surge) ai.pressureUntil = time + Math.max(20, a.policy.memory);
    }
    maneuver(s, a);
    if(level && armyCount(s,1)<=MAX_ARMY-2){
      const apc=a.field.find(u=>u.id==="apc" && !u.empty && !u.retreating &&
        ((s.relay && Math.abs(u.x-RELAY.center)<RELAY.radius) || a.enemy.some(v=>!v.y && Math.abs(u.x-v.x)<200)));
      if(apc)command(s,1,{type:"unload",ids:[apc.uid]});
    }
    if(convoyMode(s) && time>=(ai.convoyAt||0)){
      ai.convoyAt=time+5;
      const group=a.field.filter(u=>!u.convoy && !def(u).flyby && !def(u).suicide && (u.guard || u.holding));
      if(group.length)command(s,1,{type:"attack",ids:group.map(u=>u.uid)});
    }
    if(s.relay && time>=(ai.relayAt??[30,18,10,6,2][level])){
      const threatened=s.relay.owner===0 || s.relay.score[0]>=RELAY.goal-20;
      const interval=threatened?[24,14,8,6,4][level]:[30,20,12,8,6][level];
      ai.relayAt=time+interval;
      const recruits=a.field.filter(u=>!u.retreating && !def(u).suicide && !def(u).flyby &&
        (u.holding || u.guard) && u.x>RELAY.center+RELAY.radius);
      if(recruits.length && (!a.defend || threatened || level===0))command(s,1,{type:"attack",ids:recruits.map(u=>u.uid)});
      if(s.relay.owner===0 && threatened && level>=2 && !s.relay.contested){
        const rush=a.field.find(u=>u.x>RELAY.center+RELAY.radius && u.x<RELAY.center+650 &&
          !u.y && !u.retreating && !def(u).suicide && u.destination===undefined);
        if(rush)command(s,1,{type:"move",ids:[rush.uid],position:RELAY.center});
      }
    }
    ai.checkedWave = ai.waveAt;
    if (time < ai.buyAt) return;
    ai.buyAt = time + difficulties[level].think;
    ai.next ??= 0;
    // Keep one order ahead without surrendering the ability to react.
    if (a.team.queue.length > 1 || a.team.queue[0]?.left > productionRate(s,1) * difficulties[level].think) return;
    procure(s, a);
  }

  // Both clients know the compound footprint, not the garrison inside.
  function keepEdge(s,side) {
    return !s.sandbox && !s.relay && (!s.variant || s.variant==="swap") &&
      s.attacker!==side ? LINES[2] : 0;
  }

  const sight = u => u.keepSight ?? (u.range != null ? (u.openingRange || u.range) + 28 : def(u).sight);

  function visible(s, side, u) {
    if (s.spectator || u.side === side || s.winner !== null) return true;
    const x = mirror(side, u.x);
    return s.teams[side].sightBands.some(b => b.left <= x && x <= b.right);
  }

  function updateVision(s) {
    const units = [...s.teams, ...s.units];
    for (const team of s.teams) {
      const side = team.side;
      const spans = [];
      // The final battery and HQ form one defended compound. Bridge only
      // to the furthest surviving fixed gun, never to an outpost or scout.
      let keep=0;
      for (const u of units) {
        if (u.returning || u.hp <= 0) continue;
        const pos = mirror(side, u.x);
        if (u.side === side) {
          if(u.line===3 && u.id!=="base")keep=Math.max(keep,pos);
          const radius = sight(u);
          spans.push({left:Math.max(0,pos-radius), right:Math.min(WIDTH,pos+radius)});
        } else if (u.firedUntil > s.time) {
          // Counter-battery sight connects the gun to the point it fired at,
          // never to a distant home base across unobserved ground.
          const point = mirror(side,u.firedAt);
          spans.push({left:Math.min(point,pos), right:Math.max(point,pos)});
        } else if (u.hitUntil > s.time) {
          spans.push({left:Math.max(0,pos-16), right:Math.min(WIDTH,pos+16)});
        }
      }
      if(keep)spans.push({left:mirror(side,team.x),right:keep});
      if(s.shortMap)for(const span of spans){
        span.left=Math.max(span.left,mapStart(s,side));
        span.right=Math.min(span.right,mapEnd(s,side));
      }
      const bands = [];
      spans.sort((a,b) => a.left-b.left);
      for (const span of spans) {
        const last = bands[bands.length-1];
        if (last && span.left <= last.right) last.right = Math.max(last.right,span.right);
        else bands.push(span);
      }
      team.sightBands = bands;
      team.vision = bands[0]?.left === 0 ? bands[0].right : 0;
    }
    const contacts = counterContacts(s, units);
    for (const u of s.units) {
      if (u.focusUid && !s.units.some(v => v.uid === u.focusUid && !v.returning && visible(s, u.side, v))) delete u.focusUid;
      if (contacts || u.counterUid) planCounter(s, u, contacts);
    }
  }

  // Apply the same visibility rules to effects, sound, the tactical map and the
  // network snapshot. The remote player never receives hidden reinforcements.
  function eventVisible(s, side, e) {
    return e.type === "supply" || visible(s, side, e);
  }

  // A piercing volley can generate a hit effect per target per shooter. Keep
  // network frames under the transport limit without touching combat or fog.
  // Only coalesce visible cosmetic events. Combat, review and interception
  // use the full host queues. Sparse volleys keep their individual effects.
  function displayEvents(s,side) {
    if(s.events.length<=160)return s.events;
    const seen=new Set();
    return s.events.filter(e=>{
      if(e.id!=="carrier" || (e.type!=="shot" && e.type!=="hit"))return true;
      const shot=e.type==="shot",age=s.time-e.time;
      if(shot && (!e.flyover || age>=e.duration) || !shot && e.automatic && age>.17)return false;
      if(!eventVisible(s,side,e))return false;
      const key=[e.side,shot,!!e.automatic,Math.round(e.time*15),Math.round(e.x/36),
        Math.round(e.y/20),Math.round((e.tx||0)/48),Math.round((e.ty||0)/32)].join("/");
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    });
  }

  function viewEvents(s, side) {
    const events = displayEvents(s,side).filter(e => eventVisible(s, side, e) && (!e.automatic || s.time-e.time < .32));
    let extra = events.length - MAX_VIEW_EVENTS;
    if (extra <= 0) return events;
    // Trim oldest hit effects first, then tracers. Keep the sequence order so
    // a guest still receives captures, construction and casualties exactly once.
    for (const type of ["hit", "shot"]) {
      for (let i = 0; i < events.length && extra; i++) {
        if (events[i]?.type === type) {
          events[i] = null;
          extra--;
        }
      }
      if (!extra) break;
    }
    return events.filter(Boolean).slice(-MAX_VIEW_EVENTS);
  }

  function playerView(s, side) {
    const units = [];
    for (const u of s.units) {
      if (u.side === side) units.push(u);
      else if (!u.returning && visible(s, side, u)) {
        const {uid,id,x,y,file,hp,maxHp,holding,moving,cooldown,capacitor,burnUntil,slowUntil,stoppedUntil,corrodedUntil,disabledUntil,repairUntil,
          shieldHp,shieldUntil,empUntil,line,outpost,range,openingRange,groundRange,level,stacks,retreating,ramming,diveAngle}=u;
        units.push({uid,id,x,y,...(file?{file}:{}),side:u.side,hp,maxHp,holding,moving,cooldown,capacitor,burnUntil,slowUntil,stoppedUntil,corrodedUntil,disabledUntil,repairUntil,
          shieldHp,shieldUntil,empUntil,line,outpost,range,openingRange,groundRange,level,stacks,retreating,ramming,diveAngle,
          convoy:u.convoy,sealed:line && protectedTarget(s,u)});
      }
    }
    const teams = s.teams.map(t => {
      // The strike's hit list includes enemies under fog. Only the public
      // time and footprint belong in a player's snapshot.
      const strike = t.strike && {start:t.strike.start, left:t.strike.left, right:t.strike.right};
      if (t.side === side) {
        const {stats,earlierStrikes,...self}=t;
        self.strike = strike;
        return self;
      }
      const {uid, id, side: enemy, x, y, hp, maxHp} = t;
      const falling = t.drop?.units.filter(u => visible(s,side,u));
      return {uid, id, side:enemy, x, y, hp, maxHp, strike, gold:0, queue:[],
        repair:null, line:t.line, combatSupply:t.combatSupply,
        drop:falling?.length ? {...t.drop, units:falling} : null};
    });
    // Local analysis records actual splash damage. A peer cannot use those
    // totals to infer how many unseen targets were caught in a blast.
    const events = viewEvents(s, side).map(e => {
      if (!e.charge) return e;
      const {actualDamage,targets,...event} = e;
      return event;
    });
    const {time,tick,winner,seq,supply} = s;
    const wings=s.wings.filter(w=>visible(s,side,w)).map(w=>{
      const {id,uid,x,y,hp,maxHp,side:owner,dir,back}=w;
      return {id,uid,x,y,hp,maxHp,side:owner,dir,back,bank:w.bank};
    });
    const view = {time,tick,winner,seq,supply,units,wings,teams,events,control:s.control,economy:economySnapshot(s)};
    if(s.cruises)view.cruises=s.cruises.map(m=>({...m}));
    if(s.variant)Object.assign(view,objectives(s));
    if(s.smoke)view.smoke=s.smoke.filter(p=>p.until>s.time && visible(s,side,p));
    if(s.relay)view.relay={...s.relay,score:s.relay.score.slice()};
    if(s.attacker!==undefined)view.attacker=s.attacker;
    if (winner !== null) view.report = report(s);
    return view;
  }

  // The combat pass is synchronous. Reuse range lists across ticks and keep
  // insertion order for equal-distance targets on either side of a bucket.
  const buckets = Array.from({length: Math.ceil(WIDTH/720)+2}, () => []);
  // Deck aircraft cannot target other deck aircraft. Keep the original
  // insertion order for carriers, and the complete list for every AA gun.
  const carrierTargets=buckets.map(()=>[]);
  function indexUnits(s) {
    for (const bucket of buckets) bucket.length = 0;
    for (const bucket of carrierTargets) bucket.length = 0;
    for (const u of s.units) {
      const i = Math.max(1,Math.min(buckets.length-2,1+Math.floor(u.x/720)));
      buckets[i-1].push(u);
      buckets[i].push(u);
      buckets[i+1].push(u);
      if(s.wings.length && !u.motherUid){
        carrierTargets[i-1].push(u);
        carrierTargets[i].push(u);
        carrierTargets[i+1].push(u);
      }
    }
  }
  function vicinity(u,range,carrier=false) {
    const i = Math.max(1,Math.min(buckets.length-2,1+Math.floor(u.x/720)));
    return carrier && carrierTargets[i].length ? carrierTargets[i] : buckets[i];
  }

  // Only the combat pass sees deck aircraft as units. They never participate
  // in capture, scouting, selection, rallying, army totals or production.
  function moveWings(s) {
    const units=new Map([...s.teams,...s.units].map(u=>[u.uid,u]));
    for(const w of s.wings){
      const ship=units.get(w.motherUid);
      if(!ship || ship.hp<=0 || w.hp<=0){w.hp=0;continue;}
      const target=units.get(w.targetUid);
      const age=s.tick-w.startTick;
      const valid=target && target.hp>0 && !target.returning && visible(s,w.side,target);
      // Abort before weapons release if the target disappears. Once committed,
      // finish the overflight even if the payload destroys the target.
      if(!w.back && (ship.retreating || (!valid && !w.rounds) || age>=w.cross+9)){
        w.back=true;
        w.fromX=w.x;w.fromY=w.y;
        w.start=s.time;w.due=(s.tick+33)/FPS;
      }
      if(w.back){
        const p=Math.min(1,(s.time-w.start)/(w.due-w.start));
        w.dir=ship.x<w.fromX?-1:1;
        w.bank=Math.max(0,1-p*5);
        w.x=w.fromX+(ship.x-w.fromX)*p*p;
        w.y=w.fromY+(ship.y+12-w.fromY)*p+Math.sin(Math.PI*p)*(34+w.lane*4);
        continue;
      }
      if(valid && age<=w.cross){
        w.tx=target.x;
        w.ty=target.y;
      }
      const p=Math.min(1,age/w.cross);
      const turn=Math.max(0,(age-w.cross)/9);
      const limit=s.range?WIDTH/2+2600:mapEnd(s,0);
      const left=s.range?WIDTH/2-2600:mapStart(s,0);
      // Cross the aim point before banking. A quarter sine eases forward
      // speed to zero while the wing climbs into its return lane.
      w.bank=turn;
      const over=(97+w.lane*5)*Math.sin(Math.PI*turn/2);
      w.x=Math.min(limit,Math.max(left,w.fromX+(w.tx-w.fromX)*p+w.dir*over));
      w.y=w.fromY+(Math.max(85,w.ty+21)-w.fromY)*p+Math.sin(Math.PI*p)*23+
        w.lane*7*p+turn*42;
      if(!valid || age>=w.cross)continue;
      const d=catalog.carrier,air=!!target.y;
      if(w.rounds && w.strafing!==air)continue;
      const trigger=air?w.cross-11+w.rounds*Math.round(d.gunInterval*FPS):w.cross-7;
      if(age!==trigger || w.rounds>=(air?d.gunRounds:1))continue;
      w.strafing=air;
      w.rounds++;
      const ticks=air?3:7,duration=ticks/FPS;
      // A released round remains live after interception or recall.
      const goal=travelGoal(target)??target.station;
      const dir=goal!==undefined?Math.sign(goal-target.x):target.side?-1:1;
      const lead=!air && (target.moving || goal!==undefined) && !(target.empUntil>s.time)?
        Math.min(duration*(target.convoy?78:def(target).speed)*(target.slowUntil>s.time ? .45 : 1),
          goal===undefined?Infinity:Math.abs(goal-target.x)):0;
      const tx=Math.max(left,Math.min(limit,target.x+dir*lead)),ty=air?target.y+12:0;
      const shot={id:"carrier",side:w.side,uid:target.uid,sourceUid:ship.uid,x:tx,y:ty,air,
        power:air?w.power/d.gunRounds:w.power,due:(s.tick+ticks)/FPS,wingBomb:!air};
      s.shots.push(shot);
      emit(s,"shot",{...shot,uid:w.uid},w.x,w.y,{tx,ty,duration,flyover:true,automatic:air});
    }
    for (const w of s.wings) s.units.push(w);
  }

  function recoverWings(s) {
    const carriers=new Map();
    s.units=s.units.filter(u=>{
      if(u.id==="carrier")carriers.set(u.uid,u);
      return !u.motherUid;
    });
    s.wings=s.wings.filter(w=>{
      const ship=carriers.get(w.motherUid);
      if(!ship || ship.hp<=0)return false;
      if(w.hp>0 && (!w.back || w.due>s.time+1e-8))return true;
      ship.inFlight--;
      // Docked aircraft have no persistent damage. A fresh launch always
      // gets full HP. Only a confirmed loss opens space on the assembly line.
      if(w.hp>0)ship.drones++;
      else emit(s,"wingLoss",ship,w.x,w.y);
      if(!ship.inFlight){
        const d=def(ship);
        ship.refit=d.reload+(d.droneCap-ship.drones)*d.droneBuild;
        ship.rebuild=0;
      }
      return false;
    });
  }

  function tick(s) {
    // Evaluate at 0, 1, 2... game seconds, even during accelerated play.
    const pool=globalThis.NightmarePool;
    if(pool && s.tick%FPS===0 && (pool.active(s) || (!s.tick && pool.available(s))))pool.turn(s);
    s.time = ++s.tick / FPS;
    let expired=0;
    while (expired<s.events.length && s.events[expired].time<s.time-1.5) expired++;
    if (expired) s.events.splice(0,expired);
    // Spent tracers can be discarded earlier than explosions on a busy LAN battlefield.
    if (s.events.length > 120 && s.tick % 6 === 0) {
      s.events = s.events.filter(e => !e.automatic || s.time - e.time <= .5);
    }
    let escorts;
    for (const u of s.units) {
      if(u.depart && s.tick>=u.depart){
        clearOrders(u);
        if(deploy(u) && u.uid===unitKey(u))recharge(s.teams[u.side],7);
      }
      if (u.raidWait && u.hp > 0) {
        // Check the actual lead so slowed fighters still screen the first run.
        // Loss of the escort or an extended delay releases the bomber as well.
        if (!escorts) {
          escorts = new Map();
          for (const jet of s.units) if (jet.id === "fighter") escorts.set(jet.uid,jet);
        }
        const jet = escorts.get(u.raidWait.escort);
        if (jet && jet.hp > 0 && !jet.returning && !jet.retreating && !jet.holding &&
            s.tick < u.raidWait.until && mirror(u.side,jet.x) - mirror(u.side,u.x) < 110) continue;
        delete u.raidWait;
        if (deploy(u)) recharge(s.teams[u.side],7);
      }
      if (!u.returning || s.time < u.returnAt) continue;
      u.returning = false;
      // Recalling a plane early cannot be used for repeated free repairs.
      const restored = u.earlyReturn ? 0 : Math.min(u.maxHp - u.hp, Math.round(u.maxHp * .2));
      u.hp += restored;
      recordRepair(s,u.side,u.id,restored);
      if (u.retreating) {
        u.x = hangar(s,u);
        u.holding = true;
        u.spentSortie = true;
        delete u.retreating;
      } else u.x = mirror(u.side, s.range ? rangeEntry(s,u) : staging(s,u.side));
      delete u.earlyReturn;
      u.cooldown = 0;
      delete u.returnAt;
      delete u.passEnd;
      delete u.dropped;
      delete u.screened;
      delete u.nextBomb;
    }
    updateVision(s);
    if(s.variant)missionTick(s);
    if (s.ai && !s.customAI && s.variant!=="trial") computer(s);
    if (s.tick % FPS === 0) {
      refreshEconomy(s,0);
      refreshEconomy(s,1);
    }
    for (const team of s.teams) production(s, team);
    for (const team of s.teams) setPosts(s, team);
    for (const team of s.teams)
      if (s.units.some(u=>u.followUid && u.side===team.side)) formColumn(s,team.side);
    // Parachutes participate only in the combat pass. They have no ground
    // vision, movement, orders, fire or capture rights before touchdown.
    const dropping = s.teams.some(team => team.drop);
    if (dropping) for (const team of s.teams) if (team.drop) {
      for (const u of team.drop.units) s.units.push(u);
    }
    if(s.wings.length)moveWings(s);
    indexUnits(s);
    if(s.smoke)s.smoke=s.smoke.filter(p=>p.until+(p.airdrop?0:5)>s.time);
    for(const u of s.units)if(u.id==="listener" || u.id==="engineer")fieldSupport(s,u);
    for (const team of s.teams) if(!team.entry)act(s, team);
    // Bombers predict ground movement. Resolve their aim after ground units
    // have decided to stop or advance, regardless of which side spawned first.
    let bombers;
    for (const u of s.units) if (!u.convoy && !u.parachute && !u.motherUid) {
      if (u.id==="bomber") (bombers??=[]).push(u);
      else act(s,u);
    }
    if (s.range) rangePursuit(s);
    if (bombers) for (const u of bombers) act(s,u);
    // Both sides choose targets from one shared frame before either side moves.
    const march = 1 + Math.min(.6, Math.max(0, s.time - OVERTIME) / 75);
    const barriers = [WIDTH-95, WIDTH-95];
    if(s.attacker!==undefined)barriers[1-s.attacker]=WIDTH-mapStart(s,s.attacker)-SCREEN;
    for (const u of s.units) if ((u.line || u.outpost) && u.hp > 0)
      barriers[1-u.side] = Math.min(barriers[1-u.side], WIDTH-u.slot-12);
    for (const u of s.units) {
      if(u.convoy)continue;
      if(u.depart){u.moving=false;continue;}
      if (u.detonated || u.parachute || u.motherUid) continue;
      if (s.tick % 15 === 0 && u.burnUntil > s.time)
        deal(s,{id:u.burnSource || "flame",side:1-u.side},u,targetClass(u)==="inf" ? 7 : 3);
      if (u.hp <= 0) continue;
      if (u.stoppedUntil > s.time || u.empUntil > s.time || (u.followUid && u.disabledUntil > s.time)) { u.moving=false; continue; }
      if (!mobile(u.id)) continue;
      const local = mirror(u.side,u.x);
      const behind = s.teams[u.side].buildEdge - local;
      const pace = def(u).speed * (u.slowUntil > s.time ? .45 : 1) * march *
        (!s.sandbox && behind > 680 && !u.counterUid && !def(u).flyby &&
          !vicinity(u,600).some(v => v.side!==u.side && Math.abs(v.x-u.x)<600 && visible(s,u.side,v)) ? 1.65 : 1);
      const goal = travelGoal(u);
      const speed = approachSpeed(s,u,local,pace,goal);
      if (u.retreating && def(u).flyby && !u.holding && !u.returning) {
        turnBack(s,u,local,speed);
      } else if (goal !== undefined) {
        const dx = goal - u.x;
        const distance = speed / FPS;
        u.moving = Math.abs(dx) > distance;
        if (u.moving) u.x += Math.sign(dx) * distance;
        else {
          u.x = goal;
          if (u.destination !== undefined) {
            delete u.destination;
            // An old alarm must not undo a completed reposition or retreat.
            u.onGuardSince = s.tick;
            if (!u.holding) u.guard = true;
            delete u.retreating;
          } else if (u.intercept === undefined) delete u.returnX;
        }
      } else if (u.guard) {
        u.moving = false;
      } else if (u.station !== undefined) {
        const dx = u.station - u.x;
        const distance = Math.min(Math.abs(dx), approachSpeed(s,u,local,u.pace,u.station) / FPS);
        u.x += Math.sign(dx) * distance;
        u.moving = distance > 0;
        if (distance === Math.abs(dx)) {
          delete u.station;
          delete u.pace;
        }
      } else if (u.moving && u.ramming) {
        const distance=def(u).speed*(u.slowUntil>s.time ? .45 : 1)/FPS;
        u.x=mirror(u.side,Math.min(WIDTH-95,local+distance*Math.cos(u.diveAngle)));
        u.y=Math.max(1,u.y-distance*Math.sin(u.diveAngle));
      } else if (u.moving && def(u).flyby) {
        const distance = mirror(u.side, u.x) + def(u).speed * (u.slowUntil > s.time ? .45 : 1) / FPS;
        const exit = Math.min(u.passEnd ?? WIDTH, s.range?WIDTH/2+2600:mapEnd(s,u.side));
        u.x = mirror(u.side, Math.min(exit, distance));
        if (distance >= exit) finishPass(s,u);
      } else if (u.moving) {
        u.x += (u.hoverDir || (u.side ? -1 : 1)) * speed / FPS;
      }
      if (!u.y && !s.sandbox && mirror(u.side,u.x)>barriers[u.side])
        u.x = mirror(u.side,barriers[u.side]);
    }
    if(s.relay){
      // The first advancing infantry squad stops on the signal. Explicit
      // waypoints and a second attack order always let it pass through.
      const held=[null,null];
      for(const u of s.units)if(u.relayGuard && u.hp>0 && u.guard && Math.abs(u.x-RELAY.center)<=RELAY.radius)
        held[u.side]=unitKey(u);
      for(const u of s.units){
        if(u.hp<=0 || u.parachute || u.holding || u.guard || u.retreating || u.relayGuard ||
            u.destination!==undefined || u.focusUid || def(u).suicide || targetClass(u)!=="inf")continue;
        const gap=mirror(u.side,u.x)-RELAY.center;
        if(gap< -50 || gap>RELAY.radius || (held[u.side]!==null && held[u.side]!==unitKey(u)))continue;
        held[u.side]=unitKey(u);
        u.relayGuard=u.guard=true;
        u.moving=false;
      }
    }
    if(s.range || s.relay || s.variant==="swap"){
      const left=s.range?WIDTH/2-2600:mapStart(s,0),right=s.range?WIDTH/2+2600:mapEnd(s,0);
      for(const u of s.units)if(!u.returning){
        // Preserve the approach to a target already at the range boundary.
        if(s.range && def(u).flyby && mirror(u.side,u.x)<left)continue;
        u.x=Math.max(left,Math.min(right,u.x));
      }
    }
    for (const team of s.teams) sweep(s, team);
    if(s.cruises)resolveCruises(s);
    resolveArrivals(s);
    if(s.wings.length)recoverWings(s);
    casualties(s);
    if (dropping) {
      s.units = s.units.filter(u => !u.parachute);
      for (const team of s.teams) if (team.drop) {
        const drop = team.drop;
        if (s.time < drop.landAt && drop.units.every(u => u.hp > 0)) continue;
        const waves = new Map();
        for (const u of drop.units) {
          if (!waves.has(u.squadId)) waves.set(u.squadId,{count:0,landAt:Tactics.landingAt(drop,u)});
          if (u.hp>0) waves.get(u.squadId).count++;
        }
        for (const {count,landAt} of waves.values()) if (!count || s.time >= landAt)
          milestone(s,team.side,"空降着陆 " + count + "/" + Tactics.SQUAD.length + " 人");
        drop.units = drop.units.filter(u => u.hp > 0);
        if (!drop.units.length) team.drop=null;
      }
    }
    if (!s.sandbox) {
      advanceLines(s);
      if(!s.relay)scoutGaps(s);
    }
    updateTerritory(s);
    updateVision(s);
    const beforeLanding = s.units.length;
    Tactics.tick(s, spawn, emit, random);
    // Descending soldiers cannot manoeuvre yet. On landing, the surviving
    // squad keeps its squad key even though every soldier receives a new ID.
    if (dropping) for (const team of s.teams) {
      if (team.retreatDropId == null) continue;
      if (s.units.length > beforeLanding) {
        const landed = s.units.slice(beforeLanding).filter(u => u.side===team.side && u.squadId<=team.retreatDropId);
        if (landed.length) withdraw(s,team.side,landed);
      }
      if (!team.drop || team.drop.units[0].squadId>team.retreatDropId) delete team.retreatDropId;
    }
    if(s.variant==="swap" && (s.time>=duration(s) || s.teams[1-s.attacker].hp<=0)){
      if(!s.first)return switchSides(s);
      s.second=scoreRound(s);
    }
    if(s.variant)s.winner=outcome(s);
    if(s.range)finishTraining(s);
    if(s.relay && s.winner===null){relayTick(s);s.winner=outcome(s);}
    if (s.tick === OVERTIME*FPS) milestone(s,2,"决战 · 突击掩护启动");
    if (s.tick % ((s.sampleInterval || 5)*FPS) === 0) sample(s);
    if(!s.variant && s.attacker!==undefined && s.winner===1-s.attacker)milestone(s,s.winner,"守住基地");
    if (s.winner !== null) milestone(s,s.winner,"战斗结束");
  }

  function step(s, dt) {
    if (!Number.isFinite(dt) || dt <= 0 || s.winner !== null) return;
    s.fraction += dt * FPS;
    // Decimal frame intervals can leave a due order one tick short at an exact deadline.
    const nearest = Math.round(s.fraction);
    if (Math.abs(s.fraction - nearest) < 1e-9) s.fraction = nearest;
    while (s.fraction >= 1 && s.winner === null) {
      s.fraction--;
      tick(s);
    }
    if (s.winner !== null) s.fraction = 0;
  }

  globalThis.Sim = { visualFile,mapStart,mapEnd,duration,elapsed,objectives,convoyMode,RELAY,scenario,matchesScenario,relayInfo,validRelay,newRelay,training,rangeCost,catalog, difficulties, create, reason, previewSite, command, step, spacing, buyCooldown, targetClass,
    setModifiers, freeGold, freeSkills, unlimitedArmy, refund,
    front, sight, keepEdge, updateVision, visible, eventVisible, displayEvents, playerView, unitKey, groupIds, armyCount, raidReady, chargeCount, chargeStatus, strikeZone, strikeReason, WIDTH, BUILD_MIN, BUILD_MAX,
    SIEGE, cooldownFor, incomeOf, siegeInfo, outcome, explosive, productionRate, baseOutcome, travelGoal, MAX_QUEUE, MAX_ARMY, MAX_VIEW_UNITS, OVERTIME,
    incomeFor,rateFor,report,recordRepair,economySnapshot,SCREEN,SECTORS,sectorAt,OPEN_SECTORS,
    activeLine,defensePoint,isTower,outpostCount,canFortify,sectorStatus,LINES,FORTS,ESCORT,coverActive,SONIC_INTERCEPT,GAPS,routeClear,recharge };
})();
