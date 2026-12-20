(() => {
  "use strict";

  // A match is plain JSON. Only its owner issues commands and advances the fixed clock.
  const FPS = 30;
  const WIDTH = 2700;
  const BUILD_MIN = 230;
  const BUILD_MAX = 890; // Opening territory and home staging area.
  const OVERTIME = 165;
  const MAX_QUEUE = 6;
  const MAX_ARMY = 24;
  const STRIKE_WIDTH = 1040;
  const STRIKE_BOMBS = 13;
  const catalog = Object.create(null);

  function add(group, id, name, desc, cost, time, hp, speed, range, damage, reload, width, weapon = {}) {
    catalog[id] = {
      id, group, name, desc, cost, time, hp, speed: Math.round(speed * 1.5), range, damage, reload, width,
      kind: !speed ? "build" : weapon.altitude ? "air" : group === "inf" ? "inf" : "armor",
      cooldown: Math.max(1, Math.round(time * (cost >= 300 ? 1.6 : 1.15))),
      muzzle: group === "air" ? 8 : 24,
      altitude: 0, splash: 0, arc: 0, ...weapon,
    };
  }

  // Damage distinguishes infantry, armor (including special vehicles), aircraft and structures.
  // Time and price cover a squad. HP, damage and weapon timing belong to one soldier.
  add("inf", "rifle", "步枪兵", "廉价守军，可对空", 50, 1.6, 49, 59, 177, 5, .75, 32,
    { muzzle: 26, offset: .5, air: .75, armor: .6 });
  add("inf", "smg", "突击兵", "快速近战，克制步兵", 70, 1.7, 68, 84, 113, 2, .13, 27,
    { muzzle: 26, offset: .5, automatic: true, inf: 1.5, armor: .5 });
  add("inf", "sniper", "狙击手", "超远射程，优先狙杀步兵", 115, 2.8, 41, 52, 318, 34, 2.4, 40,
    { muzzle: 26, offset: .5, inf: 1.65, armor: .4, build: .4, priority: "inf" });
  add("inf", "rocket", "火箭兵", "反坦克火箭，可对空", 125, 2.6, 52, 48, 230, 26, 2, 37,
    { muzzle: 28, offset: .5, armor: 1.8, air: 1.2, inf: .65, priority: "armor", missile: true });
  add("inf", "medic", "医疗兵", "每人每秒治疗附近步兵 12 点", 90, 2.2, 53, 63, 158, 0, 1, 26,
    { heal: 12 });
  add("inf", "heavy", "机枪兵", "持续扫射，可对空", 135, 3.1, 109, 43, 194, 3, .13, 36,
    { muzzle: 22, offset: 17 / 36, automatic: true, air: .85, inf: 1.2, armor: .56 });
  add("inf", "mortarCrew", "迫击炮兵", "单兵架炮抛射，每名幸存炮手独立开火", 195, 3.8, 46, 41, 340, 36, 3.2, 46,
    { muzzle: 31, offset: 16 / 46, blast: true, splash: 91, arc: 115, missile: true, inf: 1.4, armor: .65, build: 1.15 });

  add("armor", "scout", "侦察车", "高速突击，可对空", 135, 2.9, 190, 93, 154, 4, .16, 58,
    { muzzle: 34, offset: -2 / 58, automatic: true, air: .8, inf: 1.4, armor: .65 });
  add("armor", "apc", "运兵车", "被击毁时留下两名步枪兵", 180, 3.8, 250, 64, 162, 14, .8, 68,
    { muzzle: 30.5, offset: 21 / 68, air: .7 });
  add("armor", "tank", "主战坦克", "直射高爆弹，对装甲增伤 25%", 210, 4.2, 380, 47, 218, 64, 1.85, 80,
    { muzzle: 24, offset: .5, blast: true, splash: 64, armor: 1.25, missile: true });
  add("armor", "flak", "防空车", "优先对空，双倍对空伤害", 175, 3.6, 240, 57, 247, 4, .13, 68,
    { automatic: true, air: 2, inf: .85, armor: .55, build: .55, priority: "air" });
  add("armor", "howitzer", "榴弹炮", "远程轰炸，擅长攻城", 245, 4.8, 155, 36, 389, 86, 3.35, 84,
    { muzzle: 46, offset: 41 / 84, build: 1.6, inf: 1.25, blast: true, splash: 112, arc: 104, missile: true });
  add("armor", "behemoth", "重坦克", "超重装甲，大范围炮击", 365, 6.5, 695, 33, 227, 92, 2, 90,
    { muzzle: 32, offset: 43.5 / 90, blast: true, splash: 78, armor: 1.3, missile: true });

  add("air", "drone", "无人机", "廉价空援，可对空", 95, 2.1, 72, 102, 161, 11, .62, 46,
    { altitude: 89, air: 1, armor: .7 });
  add("air", "heli", "直升机", "发射反装甲导弹，可对空", 185, 3.7, 155, 69, 204, 37, 1.2, 78,
    { altitude: 116, armor: 1.65, air: .75, missile: true });
  add("air", "fighter", "战斗机", "高速掠袭扫射，优先截击飞机，绕回再战", 195, 3.5, 169, 264, 335, 10, .1, 74,
    { altitude: 185, offset: .365, flyby: true, turnaround: 3.2, automatic: true,
      air: 2, inf: .55, armor: .4, build: .4, priority: "air" });
  add("air", "bomber", "轰炸机", "高速掠过，连投 6 枚炸弹后返航装填", 260, 5, 214, 240, 345, 49, 12.5, 88,
    { altitude: 163, flyby: true, turnaround: 5, build: 2, splash: 83, missile: true });
  add("air", "gunship", "炮艇机", "持续压制地面部队，可对空", 295, 5.4, 292, 52, 241, 7, .13, 90,
    { altitude: 136, automatic: true, air: .7, splash: 43 });
  add("air", "airship", "浮空艇", "重装对地火力，远程破阵", 410, 7, 540, 34, 280, 115, 2.35, 100,
    { altitude: 184, blast: true, splash: 96, missile: true });

  add("build", "mine", "矿场", "每座每秒产出 10 金，收入叠加", 190, 4, 300, 0, 0, 0, 0, 60,
    { income: 10 });
  add("build", "factory", "工厂", "每座增加约 54% 基础产速，每秒多 4 金", 175, 4, 330, 0, 0, 0, 0, 64,
    { income: 4, productionBonus: .35 / .65 });
  add("build", "bunker", "碉堡", "高耐久，近程机枪扫射", 125, 3, 510, 0, 218, 3, .1, 60,
    { muzzle: 19, offset: .5, automatic: true, inf: 1.5, armor: .6 });
  add("build", "wall", "路障", "建议置于防线前沿，吸收地面火力", 80, 2, 620, 0, 0, 0, 0, 60,
    { muzzle: 20 });
  add("build", "radar", "雷达站", "各自侦察，全军及工事增伤 15% 不叠加", 230, 4.2, 210, 0, 0, 0, 0, 64,
    { muzzle: 55 });

  add("turret", "tower", "机枪塔", "每秒 10 发连续扫射，对空对地", 160, 3.4, 285, 0, 298, 4, .1, 54,
    { muzzle: 66, automatic: true, air: 1, inf: 1.5, armor: .65 });
  add("turret", "flame", "喷火塔", "前方扇区灼烧 2 秒，克制密集步兵", 155, 3.2, 310, 0, 253, 16, .48, 64,
    { muzzle: 39, effect: "flame", inf: 1.7, armor: .6 });
  add("turret", "cannon", "重炮塔", "远程对地，擅长反装甲", 225, 4.7, 340, 0, 327, 86, 2.2, 66,
    { muzzle: 25, offset: .5, blast: true, splash: 72, armor: 1.45, missile: true });
  add("turret", "mortar", "迫击炮", "高抛爆破，远程覆盖密集地面部队", 245, 4.8, 215, 0, 423, 89, 3, 64,
    { muzzle: 30, offset: .20, blast: true, splash: 116, arc: 137, missile: true, armor: .72, inf: 1.3 });
  add("turret", "missile", "导弹塔", "空地跟踪，优先打击装甲目标", 260, 4.9, 270, 0, 357, 70, 1.8, 64,
    { muzzle: 48, offset: .34, effect: "missile", missile: true, armor: 1.36, air: 1.15, priority: "armor" });
  add("turret", "sam", "防空塔", "仅对空，远程制导弹拦截重型空舰", 155, 3.4, 330, 0, 419, 100, 1.25, 60,
    { muzzle: 45, air: 1, airOnly: true, homing: true, splash: 48, missile: true });

  add("special", "tesla", "电弧塔", "电弧最多连锁 3 个空地目标", 220, 4.2, 255, 0, 291, 43, 1.35, 64,
    { muzzle: 72, offset: 0, effect: "tesla", air: 1, armor: .75, inf: 1.25 });
  add("special", "frost", "冰霜塔", "范围减速 55%，降低地面部队攻速", 180, 3.8, 245, 0, 321, 20, 1.7, 64,
    { muzzle: 60, offset: .05, effect: "frost", splash: 102 });
  add("special", "laser", "激光塔", "锁定同一空地目标，伤害逐步升至 3 倍", 290, 5, 255, 0, 309, 7, .3, 64,
    { muzzle: 48, effect: "laser", air: 1 });
  add("special", "rail", "磁轨炮", "直线贯穿地面纵队，对装甲增伤", 285, 5.3, 245, 0, 367, 83, 2.9, 68,
    { muzzle: 43, effect: "rail", armor: 1.65, inf: .7 });
  add("special", "sonic", "声波塔", "震退成群地面部队，重甲抗击退", 195, 4, 290, 0, 275, 32, 2.25, 64,
    { muzzle: 47, effect: "sonic", splash: 96, inf: 1.35 });
  add("special", "flakTower", "高射炮", "仅对空，每秒 10 发破片弹覆盖机群", 185, 3.6, 315, 0, 340, 8, .1, 64,
    { muzzle: 50, automatic: true, air: 1, airOnly: true, splash: 116 });

  add("vehicle", "inferno", "喷火战车", "近程喷火，灼烧前方步兵 2 秒", 195, 3.6, 296, 62, 185, 15, .48, 68,
    { muzzle: 23, effect: "flame", inf: 1.8, armor: .48, build: .7 });
  add("vehicle", "coil", "磁暴坦克", "空地连锁 3 个目标，压制成群轻兵", 240, 4.5, 260, 54, 216, 38, 1.3, 68,
    { muzzle: 41, offset: .02, effect: "tesla", inf: 1.45, air: 1, armor: .65, build: .7 });
  add("vehicle", "lancer", "导弹战车", "空地跟踪导弹，双倍装甲伤害", 255, 4.7, 220, 53, 275, 61, 1.85, 76,
    { muzzle: 39, offset: .29, effect: "missile", missile: true, armor: 2, air: 1.1, inf: .55, priority: "armor" });
  add("vehicle", "breaker", "穿甲歼击车", "磁轨弹贯穿地面阵列，克制装甲", 280, 5.1, 244, 46, 288, 77, 2.8, 86,
    { muzzle: 23, offset: .5, effect: "rail", armor: 1.75, inf: .6, build: .8 });
  add("vehicle", "cryo", "急冻战车", "范围减速 55%，压制突击部队攻速", 205, 3.9, 285, 53, 245, 27, 1.65, 68,
    { muzzle: 31, offset: .26, effect: "frost", splash: 105, inf: 1.25 });
  add("vehicle", "volley", "火箭炮车", "五连发火箭覆盖阵地，对建筑双倍伤害", 315, 5.8, 158, 39, 410, 37, 3.9, 80,
    { muzzle: 42, offset: .18, effect: "volley", missile: true, blast: true, splash: 61, arc: 109, build: 2, armor: .6 });

  add("fleet", "fortress", "空中堡垒", "对地重炮轰击，独立防空机炮同时迎敌", 470, 7.2, 680, 23, 292, 113, 2.4, 150,
    { altitude: 157, muzzle: 6, offset: 57 / 150, blast: true, splash: 80, missile: true,
      secondary: { muzzle: 44, offset: 58 / 150, range: 225, reload: .13, damage: 4, automatic: true,
        air: 1, airOnly: true, width: 150 } });
  add("fleet", "zeppelin", "轰炸飞艇", "悬停连续投下重磅炸弹，对建筑增伤", 370, 6.3, 480, 27, 97, 105, 1.55, 140,
    { altitude: 110, muzzle: 4, offset: 19 / 140, splash: 106, build: 1.7, missile: true });
  add("fleet", "carrier", "无人母舰", "远程派出攻击无人机，空地兼顾", 360, 6.1, 325, 31, 349, 69, 1.55, 152,
    { altitude: 181, muzzle: 12, offset: 48 / 152, air: .75, armor: 1.2 });
  add("fleet", "storm", "雷暴飞艇", "空地连锁闪电，扫荡密集编队", 325, 5.7, 350, 32, 245, 59, 1.3, 126,
    { altitude: 129, muzzle: 6, offset: 28 / 126, air: 1.1, effect: "tesla", inf: 1.25, armor: .8 });
  add("fleet", "support", "维修飞艇", "随队修复友军飞机和空舰，每秒恢复 32 点", 220, 4.3, 223, 53, 215, 0, 1, 124,
    { altitude: 172, muzzle: 7, offset: 10 / 124, heal: 32 });
  add("fleet", "bastion", "防空巡舰", "远程导弹三连发拦截机群，对地较弱", 335, 5.8, 385, 37, 370, 39, 1.4, 134,
    { altitude: 106, muzzle: 40, offset: 53 / 134, missile: true, effect: "missile", burst: 3,
      air: 1.35, splash: 43, priority: "air", inf: .3, armor: .24, build: .24, groundRange: 168 });

  add("elite", "psychic", "心灵兵", "精神干扰使单个地面部队停火 1.6 秒", 180, 3.4, 51, 54, 272, 13, 2.9, 34,
    { kind: "inf", muzzle: 27, offset: 11 / 34, effect: "psychic", priority: "armor", build: .25 });
  add("elite", "pyro", "烈焰兵", "近距离火焰覆盖前方，克制步兵群", 100, 2.4, 81, 72, 143, 6, .43, 38,
    { kind: "inf", muzzle: 22, offset: 15 / 38, effect: "flame", inf: 1.65, armor: .4, build: .6 });
  add("elite", "grenadier", "掷弹兵", "高抛榴弹，爆破地面集群及建筑", 130, 2.7, 57, 49, 255, 23, 1.85, 30,
    { kind: "inf", muzzle: 33, offset: .3, missile: true, blast: true, splash: 82, arc: 87, inf: 1.35, armor: .6, build: 1.6 });
  add("elite", "hunter", "坦克杀手", "远程穿甲枪优先瞄准战车，对装甲双倍伤害", 165, 3.2, 55, 46, 299, 36, 2.4, 46,
    { kind: "inf", muzzle: 25, offset: 22 / 46, priority: "armor", armor: 2, inf: .45, build: .45 });
  add("elite", "prismTank", "光棱坦克", "远程光束从命中点分裂到两个邻近地面目标", 340, 5.7, 268, 42, 333, 72, 2.15, 79,
    { muzzle: 39, offset: 12 / 79, effect: "prism", inf: 1.25, armor: .85 });
  add("elite", "apocalypse", "天启坦克", "双管重炮连续轰击，超重装甲，无法对空", 550, 8, 990, 29, 252, 92, 2.45, 100,
    { muzzle: 32, offset: .47, burst: 2, missile: true, blast: true, splash: 84, armor: 1.3, build: 1.2, cooldown: 30 });

  add("frontier", "prism", "光棱塔", "空地折射光束同时打击最多 3 个目标", 275, 4.9, 250, 0, 352, 62, 1.8, 64,
    { muzzle: 62, offset: 1 / 64, effect: "prism", air: 1, inf: 1.3, armor: .75 });
  add("frontier", "antitank", "反坦克炮", "高速穿甲弹优先打击战车，双倍装甲伤害", 225, 4.2, 280, 0, 354, 80, 1.95, 68,
    { muzzle: 25, offset: .5, priority: "armor", armor: 2, inf: .4 });
  add("frontier", "acid", "腐蚀塔", "腐蚀地面集群，3 秒内所受伤害增加 35%", 180, 3.8, 250, 0, 306, 35, 2.3, 64,
    { muzzle: 41, offset: 25 / 64, effect: "acid", splash: 90, missile: true });
  add("frontier", "jammer", "脉冲塔", "电磁脉冲使周围敌方战车及飞机停火 1.4 秒", 210, 4.2, 280, 0, 304, 31, 3.2, 64,
    { muzzle: 54, offset: 0, effect: "psychic", air: 1, priority: "armor", splash: 79, inf: .3 });
  add("frontier", "harpoon", "捕网塔", "仅对空，网弹减速机群 55% 并降低攻速", 175, 3.3, 235, 0, 386, 48, 1.6, 64,
    { muzzle: 52, offset: 25 / 64, effect: "net", air: 1, airOnly: true, splash: 84, homing: true });
  add("frontier", "battery", "火箭阵列", "五枚火箭远程齐射，封锁地面进攻路线", 275, 5.1, 235, 0, 410, 41, 3.55, 68,
    { muzzle: 51, offset: 19 / 68, effect: "volley", missile: true, blast: true, splash: 69, arc: 120, armor: .85 });

  const counters = {
    mortarCrew: "狙击手、直升机、火箭炮车",
    rifle: "突击兵、喷火战车", smg: "机枪兵、冰霜塔", sniper: "侦察车、直升机",
    rocket: "狙击手、突击兵", medic: "狙击手、电弧塔", heavy: "主战坦克、狙击手",
    scout: "火箭兵、重炮塔", apc: "导弹战车、榴弹炮", tank: "火箭兵、直升机",
    flak: "主战坦克、穿甲歼击车", howitzer: "战斗机、直升机", behemoth: "导弹战车、激光塔",
    drone: "机枪塔、防空车", heli: "防空塔、战斗机", fighter: "高射炮、防空车",
    bomber: "战斗机、防空塔", gunship: "防空车、高射炮", airship: "防空塔、激光塔",
    mine: "轰炸机、榴弹炮", factory: "火箭炮车、轰炸机", bunker: "榴弹炮、直升机",
    wall: "火箭炮车、轰炸机", radar: "火箭炮车、轰炸机",
    tower: "榴弹炮、火箭炮车", flame: "狙击手、直升机", cannon: "炮艇机、榴弹炮",
    mortar: "轰炸机、直升机", missile: "榴弹炮、火箭炮车", sam: "主战坦克、火箭炮车",
    tesla: "重坦克、榴弹炮", frost: "轰炸机、榴弹炮", laser: "火箭炮车、榴弹炮",
    rail: "轰炸机、直升机", sonic: "炮艇机、榴弹炮", flakTower: "主战坦克、火箭炮车",
    inferno: "主战坦克、直升机", coil: "火箭兵、穿甲歼击车", lancer: "狙击手、机枪兵",
    breaker: "直升机、炮艇机", cryo: "导弹战车、直升机", volley: "直升机、战斗机",
    fortress: "防空塔、激光塔", zeppelin: "高射炮、防空车", carrier: "防空塔、防空巡舰",
    storm: "高射炮、战斗机", support: "防空巡舰、战斗机", bastion: "防空车、防空塔",
    psychic: "狙击手、磁暴坦克", pyro: "重坦克、直升机", grenadier: "狙击手、突击兵",
    hunter: "狙击手、无人机", prismTank: "导弹战车、直升机", apocalypse: "反坦克炮、坦克杀手、直升机",
    prism: "榴弹炮、火箭炮车", antitank: "直升机、炮艇机", acid: "轰炸机、榴弹炮",
    jammer: "榴弹炮、光棱坦克", harpoon: "榴弹炮、主战坦克", battery: "轰炸机、炮艇机",
  };
  // Horizontal sensor radii are independent of weapon reach. A spotter can
  // guide several batteries, but a lone gun must approach until it sees a target.
  const sensors = {
    rifle:222, smg:188, sniper:355, rocket:240, medic:185, heavy:210, mortarCrew:190,
    scout:460, apc:260, tank:255, flak:305, howitzer:225, behemoth:240,
    drone:410, heli:320, fighter:370, bomber:360, gunship:285, airship:305,
    mine:110, factory:145, bunker:245, wall:90, radar:590,
    tower:310, flame:260, cannon:275, mortar:230, missile:300, sam:435,
    tesla:280, frost:270, laser:315, rail:255, sonic:260, flakTower:370,
    inferno:220, coil:260, lancer:265, breaker:280, cryo:245, volley:200,
    fortress:325, zeppelin:210, carrier:320, storm:285, support:260, bastion:400,
    psychic:285, pyro:175, grenadier:218, hunter:294, prismTank:270, apocalypse:265,
    prism:305, antitank:290, acid:265, jammer:325, harpoon:395, battery:235,
  };
  for (const card of Object.values(catalog)) {
    card.counter = counters[card.id];
    card.sight = sensors[card.id];
    if (card.kind !== "inf") continue;
    card.squad = 3;
  }

  const base = { id: "base", group: "build", hp: 1600, sight: 390, range: 309, damage: 18,
    reload: .8, air: 1, width: 172, muzzle: 47 };
  const def = u => u.id === "base" ? base : catalog[u.id];
  const mirror = (side, x) => side === 0 ? x : WIDTH - x;
  const economy = id => !!catalog[id].income;
  const targetClass = u => u.id === "base" ? "build" : def(u).kind;

  // The commander changes its decisions, never the team's production or combat rules.
  const difficulties = [
    { name: "简单", hint: "练习布防，敌军进攻间隔较长", first: 7, wave: 29, interval: 31, think: 9 },
    { name: "中等", hint: "混编推进，主动争夺补给", first: 4, wave: 27, interval: 22, think: 2.3 },
    { name: "困难", hint: "扩建矿场，侦察后针对弱点配兵", first: 2, wave: 24, interval: 18, think: 1.55 },
    { name: "精英", hint: "分兵守家，远程拆塔，受挫后重组", first: 1, wave: 24, interval: 16, think: 1.2 },
    { name: "噩梦", hint: "扩产备战，空地协同，随战况攻守转换", first: 1, wave: 22, interval: 14, think: .9 },
  ];

  function create({ ai = true, difficulty = 1, seed = Date.now() } = {}) {
    const level = Number.isInteger(difficulty) && difficulties[difficulty] ? difficulty : 1;
    const config = difficulties[level];
    const s = {
      time: 0, tick: 0, fraction: 0, winner: null, seed: seed >>> 0, lastCombat: 0,
      difficulty: level, ai: ai ? { buyAt: config.first, waveAt: config.wave } : null,
      teams: [], units: [], shots: [], events: [], nextUid: 1, seq: 0,
    };
    for (const side of [0, 1]) {
      s.teams.push({
        uid: -1 - side, id: "base", side, x: mirror(side, 95), y: 0, vision: 0, sightBands: [],
        hp: base.hp, maxHp: base.hp, cooldown: 0, gold: 500, income: 12, buildEdge: BUILD_MAX,
        kills: 0, queue: [], buyReady: {}, energy: 0, strikeReadyAt: 0, strike: null,
      });
      for (const id of ["tank", "rifle", "rifle"]) spawn(s, side, id);
    }
    Tactics.init(s);
    updateVision(s);
    return s;
  }

  function emit(s, type, u, x, y, extra) {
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
  const unitKey = u => u.squadId ?? u.uid;
  const travelGoal = u => u.destination ?? u.intercept ?? u.returnX ?? u.post;

  function armyCount(s, side) {
    const team = s.teams[side];
    const deployed = new Set(s.units.filter(u => u.side === side && mobile(u.id)).map(unitKey));
    return deployed.size + team.queue.filter(q => mobile(q.id)).length + (team.drop?.units.length || 0);
  }

  function groupIds(s, side, ids) {
    const selected = new Set(ids);
    const squads = new Set(s.units.filter(u => u.side === side && selected.has(u.uid)).map(unitKey));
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
    const column = [0, 0], occupied = [0, 0];
    for (const u of s.units) {
      if (u.y || u.returning || u.hp <= 0) continue;
      const x = mirror(u.side, u.x);
      occupied[u.side] = Math.max(occupied[u.side], x);
      if (!u.holding && mobile(u.id)) column[u.side] = Math.max(column[u.side], x);
    }
    for (const team of s.teams) {
      for (const q of team.queue) {
        if (!mobile(q.id)) occupied[team.side] = Math.max(occupied[team.side], q.position);
      }
    }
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
    return taken;
  }

  function validSite(taken, id, x, edge) {
    return x >= BUILD_MIN && x <= edge &&
      taken.every(other => Math.abs(other.position - x) + 1e-8 >= spacing(id, other.id));
  }

  // Every free interval starts or ends at a border or at the edge of a reserved site.
  function autoSite(taken, id, edge, preferred, snap = false) {
    if (preferred === undefined) {
      const setback = { radar: 280, wall: 0, flame: 94, bunker: 94, sonic: 94, mortar: 280 }[id] ?? 187;
      preferred = economy(id) ? BUILD_MIN : Math.max(BUILD_MIN, edge - setback);
    }
    const candidates = [BUILD_MIN, edge];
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

  // Independent per-card deadlines start when payment succeeds, not when the queue drains.
  function buyCooldown(s, side, id) {
    if (typeof id !== "string" || !catalog[id] || (side !== 0 && side !== 1)) return 0;
    const seconds = (s.teams[side].buyReady?.[id] || 0) - s.time;
    return Math.max(0, Math.round(seconds * FPS) / FPS);
  }

  // The same checks drive the buy panel, AI and commands sent by a remote player.
  function makeOrder(s, side, id, position) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (typeof id !== "string" || !catalog[id]) return "单位无效";
    const remaining = buyCooldown(s, side, id);
    if (remaining > 0) return "生产冷却中，还需 " + Math.ceil(remaining) + " 秒";
    if (mobile(id) && armyCount(s, side) >= MAX_ARMY) return "兵力已达上限";
    const team = s.teams[side];
    if (team.queue.length >= MAX_QUEUE) return "生产队列已满";
    if (team.gold < catalog[id].cost) return "金币不足";
    const time = catalog[id].time;
    const order = { id, time, left: time };
    if (!mobile(id)) {
      const taken = sites(s, side);
      if (position === undefined) {
        position = autoSite(taken, id, team.buildEdge);
        if (position === undefined) return "建造区已满，推进占地或拆除建筑";
      }
      if (!Number.isFinite(position) || position < BUILD_MIN) return "请在己方建造区内放置";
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
    let fallback = mirror(side, s.teams[side].x);
    for (const u of s.units) {
      if (u.side !== side || u.y || u.hp <= 0) continue;
      const x = mirror(side, u.x);
      if (mobile(u.id) && !u.holding) front = Math.max(front, x);
      else if (u.holding || defense(u.id)) fallback = Math.max(fallback, x);
    }
    return mirror(side, front || fallback);
  }

  function strikeZone(s, side) {
    const center = mirror(side, front(s, side)) + 160;
    const start = Math.max(0, Math.min(WIDTH - STRIKE_WIDTH, center - STRIKE_WIDTH / 2));
    const left = side ? WIDTH - start - STRIKE_WIDTH : start;
    return { left, right: left + STRIKE_WIDTH };
  }

  const strikeTarget = (u, side, zone) => u.side !== side && !u.y && u.hp > 0 &&
    u.id !== "base" && u.x >= zone.left && u.x <= zone.right;

  function strikeReason(s, side) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    const team = s.teams[side];
    if (s.time < team.strikeReadyAt) return "空袭冷却中";
    if (team.energy < 100) return "空袭能量不足";
    const zone = strikeZone(s, side);
    return s.units.some(u => visible(s, side, u) && strikeTarget(u, side, zone)) ? "" : "前线没有已发现的地面目标";
  }

  // Exactly one strip lands every four ticks, from 1.4 s through 3.0 s.
  // Mark individual targets so a moving unit cannot be damaged twice by the same pass.
  function sweep(s, team) {
    const zone = team.strike;
    if (!zone) return;
    const age = Math.round((s.time - zone.start) * FPS);
    if (age >= 3.8 * FPS) {
      team.strike = null;
      for (const u of s.units) if (u.side !== team.side) delete u.lastStrike;
      return;
    }
    const index = (age - 1.4 * FPS) / 4;
    if (!Number.isInteger(index) || index < 0 || index >= STRIKE_BOMBS) return;
    for (const u of s.units) {
      if (!strikeTarget(u, team.side, zone) || u.lastStrike === zone.start) continue;
      const offset = team.side ? zone.right - u.x : u.x - zone.left;
      const strip = Math.floor((offset + 1e-8) / (STRIKE_WIDTH / STRIKE_BOMBS));
      if (Math.min(strip, STRIKE_BOMBS - 1) !== index) continue;
      u.hp = Math.max(1, u.hp - Math.min(70, Math.round(u.maxHp * .16)));
      u.lastStrike = zone.start;
      s.lastCombat = s.time;
    }
  }

  function command(s, side, action) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (action?.type === "skill") return Tactics.command(s, side, action);
    if (action && action.type === "strike") {
      const error = strikeReason(s, side);
      if (error) return error;
      const team = s.teams[side];
      team.energy = 0;
      team.strikeReadyAt = (s.tick + 40 * FPS) / FPS;
      team.strike = { start: s.time, ...strikeZone(s, side) };
      s.lastCombat = s.time;
      return "";
    }
    if (action && action.type === "buy") {
      const id = action.id;
      const order = makeOrder(s, side, id, action.position);
      if (typeof order === "string") return order;
      const team = s.teams[side];
      team.gold -= catalog[id].cost;
      team.buyReady[id] = (s.tick + catalog[id].cooldown * FPS) / FPS;
      team.queue.push(order);
      if (!mobile(id)) clearSite(s, side, order);
      return "";
    }
    if (action?.type === "attack" || action?.type === "move") return orderTroops(s, side, action);
    if (action && action.type === "sell") {
      const index = s.units.findIndex(u => u.uid === action.uid && u.side === side && !mobile(u.id));
      if (index < 0) return "仅可拆除己方已建建筑";
      const [u] = s.units.splice(index, 1);
      const amount = Math.floor(def(u).cost / 2);
      s.teams[side].gold += amount;
      if (economy(u.id)) s.teams[side].income -= def(u).income;
      emit(s, "sell", u, u.x, u.y, { amount });
      return "";
    }
    return "指令无效";
  }

  // Coordinates in orders are always measured from the player's left edge.
  // A unit receives deployment energy only when it leaves the original reserve.
  function orderTroops(s, side, action) {
    const moving = action.type === "move";
    if (moving && (!Number.isFinite(action.position) || action.position < 0 || action.position > WIDTH)) return "请选择地图内的目的地";
    const ids = action.ids;
    if ((moving || ids !== undefined) && (!Array.isArray(ids) || !ids.length ||
        ids.length > MAX_ARMY || !ids.every(Number.isSafeInteger))) return "请选择己方部队";
    const selected = ids && new Set(groupIds(s, side, ids));
    const group = s.units.filter(u => u.side === side && mobile(u.id) && !u.returning &&
      (!selected || selected.has(u.uid)) && (!moving || !def(u).flyby));
    if (!group.length) return moving ? "高速飞机只能出击" : "没有可指挥的部队";
    const target = action.target;
    if (target !== undefined && (moving || !s.units.some(u => u.side !== side && u.uid === target &&
        !u.returning && visible(s, side, u)))) return "目标已失去视野";
    if (!moving && !ids && target === undefined && !group.some(u => u.holding || u.guard || u.destination !== undefined || u.focusUid || u.counterUid)) {
      return "全军已在进攻";
    }
    // Keep the march order within each altitude and leave room for long hulls.
    const ranks = new Map();
    const sent = new Set();
    for (const u of group) {
      if (u.holding) sent.add(unitKey(u));
      u.holding = false;
      delete u.station;
      delete u.pace;
      delete u.post;
      delete u.counterUid;
      delete u.returnX;
      delete u.intercept;
      delete u.guard;
      delete u.destination;
      delete u.focusUid;
      if (target !== undefined) u.focusUid = target;
      if (moving) {
        const lane = Math.round(u.y / 60);
        if (!ranks.has(lane)) ranks.set(lane, []);
        ranks.get(lane).push(u);
      }
    }
    s.teams[side].energy = Math.min(100, s.teams[side].energy + 7 * sent.size);
    for (const rank of ranks.values()) {
      rank.sort((a,b) => mirror(side, a.x) - mirror(side, b.x));
      const widths = rank.map(u => def(u).width + 5);
      const span = widths.reduce((a,b) => a+b, 0);
      const scale = Math.min(1, 620 / span);
      let pos = Math.max(90, Math.min(WIDTH - 90 - span * scale, action.position - span * scale / 2));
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
      if (Math.abs(ally.y - u.y) >= (def(ally).group === "fleet" || def(u).group === "fleet" ? 54 : 32)) continue;
      obstacles.push({ x: mirror(u.side, ally.station ?? ally.x),
        radius: (def(u).width + def(ally).width) / 2 + 8, weight: 100 });
    }
    let best = Infinity;
    let position;
    const extent = def(u).width / 2 + padding;
    for (let x = 190 + extent; x <= BUILD_MAX - extent; x += 3) {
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
      if (u.side !== side || !u.holding || u.y || u.post !== undefined) continue;
      const local = mirror(side, u.station ?? u.x);
      if (Math.abs(local - order.position) >= troopClearance(u.id, order.id)) continue;
      u.station = reservePosition(s, u, local);
      if (u.returnX !== undefined) u.returnX = u.station;
      u.pace = Math.max(def(u).speed, Math.abs(u.station - u.x) / (order.time * .6));
    }
  }

  function spawn(s, side, id, position, holding = mobile(id)) {
    const d = catalog[id];
    const u = {
      uid: s.nextUid++, side, id, x: 0, y: d.altitude, hp: d.hp, maxHp: d.hp,
      cooldown: .25, holding, moving: false,
    };
    if (!mobile(id)) {
      u.slot = position;
      u.x = mirror(side, position);
      if (economy(id)) s.teams[side].income += d.income;
    } else if (holding) {
      u.x = reservePosition(s, u, position ?? (d.flyby ? 240 : targetClass(u) === "inf" ? 488 : 400));
      // Opening garrisons stay at home. Reinforcements defend automatically
      // without spending their first player-directed deployment bonus.
      if (s.tick && !d.flyby) u.post = u.x;
    } else {
      u.x = mirror(side, position);
    }
    s.units.push(u);
    if (s.tick) emit(s, "spawn", u, u.x, u.y);
    return u;
  }

  // Posts follow captured land, never an aircraft or the defenders themselves.
  // Assign the same order on both sides, keeping members of a squad together.
  function setPosts(s, team) {
    const lines = new Map();
    for (const u of s.units) {
      if (u.side !== team.side || u.post === undefined) continue;
      const lane = Math.round(u.y / 64);
      if (!lines.has(lane)) lines.set(lane, []);
      lines.get(lane).push(u);
    }
    if (!lines.size) return;
    const edge = team.buildEdge;
    const ground = sites(s, team.side).sort((a, b) => b.position - a.position);
    const depth = d => d.heal ? 105 : d.arc || d.range >= 300 ? 125 : d.kind === "inf" && d.range > 140 ? 32 : 0;
    for (const [lane, units] of lines) {
      units.sort((a,b) => depth(def(a)) - depth(def(b)) || unitKey(a) - unitKey(b) || b.uid - a.uid);
      let rear = edge;
      for (const u of units) {
        const d = def(u);
        let x = Math.min(rear, edge - depth(d)) - d.width / 2;
        if (!lane) {
          for (const site of ground) {
            const distance = (catalog[site.id].width + d.width) / 2 + 5;
            if (Math.abs(x - site.position) < distance) x = site.position - distance;
          }
        }
        u.post = mirror(team.side, x);
        rear = x - d.width / 2 - 6;
      }
      // A dense line may share ground with fortifications. Compress the
      // formation instead of sending its rear ranks off the map.
      const space = Math.min(590, edge - 165);
      if (edge - rear > space) {
        const scale = space / units.reduce((sum, u) => sum + def(u).width + 6, 0);
        rear = edge;
        for (const u of units) {
          const width = (def(u).width + 6) * Math.min(1, scale);
          u.post = mirror(team.side, rear - width / 2);
          rear -= width;
        }
      }
    }
  }

  function productionRate(s, side) {
    let rate = 1;
    for (const u of s.units) {
      if (u.side === side && u.hp > 0 && def(u).productionBonus) rate += def(u).productionBonus;
    }
    return rate;
  }

  function production(s, team) {
    if (s.tick % FPS === 0) {
      team.gold += team.income;
      team.energy = Math.min(100, team.energy + 1);
      for (const u of s.units) {
        if (u.side === team.side && economy(u.id)) emit(s, "income", u, u.x, u.y, { amount: def(u).income });
      }
    }
    const order = team.queue[0];
    if (!order) return;
    order.left -= productionRate(s, team.side) / FPS;
    if (order.left < 1e-8) {
      team.queue.shift();
      const d = catalog[order.id];
      if (d.squad) {
        const squadId = s.nextUid;
        // Find a contiguous gap first. When the home line fills up the
        // ordinary reserve solver can still place members individually.
        const spacing = d.width + 8;
        const center = mirror(team.side, reservePosition(s, {side:team.side, id:d.id, y:0}, 490, spacing));
        for (let i = 0; i < d.squad; i++) {
          const member = spawn(s, team.side, order.id, center + (i - 1) * spacing);
          member.squadId = squadId;
          member.cooldown += i * .1;
        }
      } else spawn(s, team.side, order.id, order.position);
    }
  }

  function target(s, u, d, range) {
    let chosen = null;
    let best = Infinity;
    const priority = u.focusUid ?? u.counterUid;
    for (const other of s.units) {
      if (other.side === u.side || other.returning || (other.y && !d.air) || (!other.y && d.airOnly)) continue;
      if (d.flyby && (other.x - u.x) * (u.side ? -1 : 1) < 0) continue;
      // Home reserves do not trade fire across the opening neutral strip.
      if ((!def(u).speed || u.holding) && (other.holding || !mobile(other.id)) &&
          mirror(u.side, u.x) <= BUILD_MAX && mirror(other.side, other.x) <= BUILD_MAX) continue;
      const distance = Math.abs(other.x - u.x);
      if (!other.y && d.groundRange && distance > d.groundRange) continue;
      if (distance > range) continue;
      if (!visible(s, u.side, other)) continue;
      const score = other.uid === priority ? -Infinity : distance - (targetClass(other) === d.priority ? range : 0);
      if (score < best) {
        best = score;
        chosen = other;
      }
    }
    const hq = s.teams[1 - u.side];
    if (chosen && priority !== hq.uid) return chosen;
    if (d.flyby && (hq.x - u.x) * (u.side ? -1 : 1) < 0) return null;
    return !d.airOnly && Math.abs(hq.x - u.x) <= (d.groundRange || range) && visible(s,u.side,hq) ? hq : chosen;
  }

  // The second rank can fire from behind the first. Close-range troops can pass artillery.
  function rankAhead(s, u, d) {
    if (u.holding || !d.speed) return null;
    let nearest = null;
    let closest = Infinity;
    for (const ally of s.units) {
      if (ally.side !== u.side || ally.holding || ally.guard || ally.destination !== undefined ||
          !mobile(ally.id) || def(ally).flyby) continue;
      if (Math.abs(ally.y - u.y) >= (def(ally).group === "fleet" || d.group === "fleet" ? 54 : 32)) continue;
      if (def(ally).heal && ally.id !== u.id) continue;
      const gap = (ally.x - u.x) * (u.side ? -1 : 1);
      if (gap <= 0 || gap >= closest || gap >= (d.width + def(ally).width) * .45) continue;
      nearest = ally;
      closest = gap;
    }
    return nearest;
  }

  function aid(s, u, d) {
    let patient = null;
    let front = 0;
    for (const ally of s.units) {
      if (ally === u || ally.side !== u.side || ally.returning || ally.id === u.id) continue;
      if (u.id === "support" && !ally.y) continue;
      if (mobile(ally.id) && !def(ally).flyby && !ally.holding) front = Math.max(front, mirror(u.side, ally.x));
      if (ally.hp >= ally.maxHp || Math.abs(ally.x - u.x) > d.range) continue;
      if (u.id === "medic" && targetClass(ally) !== "inf") continue;
      if (!patient || patient.hp - patient.maxHp > ally.hp - ally.maxHp) patient = ally;
    }
    if (patient && u.cooldown <= 0 && !(u.disabledUntil > s.time)) {
      patient.hp = Math.min(patient.maxHp, patient.hp + d.heal);
      emit(s, "heal", u, u.x + (u.side ? -1 : 1) * d.width * (d.offset || 0),
        u.y + d.muzzle, { tx: patient.x, ty: patient.y + 20 });
      u.cooldown = d.reload;
    }
    u.moving = !!d.speed && !u.holding && front - mirror(u.side, u.x) > 68 && !rankAhead(s, u, d);
  }

  const weapon = shot => shot.secondary ? def(shot).secondary : def(shot);
  const firepower = (s, side, d) =>
    d.damage * (s.units.some(ally => ally.side === side && ally.id === "radar") ? 1.15 : 1);

  function launch(s, u, victim, x, y, tx, ty, power, jumps, d = def(u)) {
    s.lastCombat = s.time;
    if (u.maxHp) {
      u.firedUntil = s.time + 4;
      u.firedAt = victim.x ?? tx;
    }
    const duration = u.id === "bomber" ? .5 : u.id === "zeppelin" ? .58 : u.id === "carrier" ? .8
      : d.arc ? .39 + Math.abs(tx - x) / 820 : d.blast ? .09 + Math.abs(tx - x) / 1170
      : d.automatic ? .1 : d.missile ? .15 + Math.abs(tx - x) / 840
      : d.effect === "laser" || d.effect === "flame" ? .22 : .13;
    const homing = d.effect === "missile" || d.homing;
    if (!homing && victim.y && !victim.holding && def(victim).flyby) {
      tx += (victim.side ? -1 : 1) * def(victim).speed * duration;
      tx = Math.min(WIDTH, Math.max(0, tx));
    }
    // Shells land at a fixed point. Lead a moving ground target, but don't
    // follow it if it stops or reverses after the gun fires.
    if (d.blast && !victim.y && !d.effect) {
      const goal = travelGoal(victim) ?? victim.station;
      if (goal !== undefined || (victim.moving && !victim.guard)) {
        const dir = goal !== undefined ? Math.sign(goal - victim.x) : victim.side ? -1 : 1;
        const lead = def(victim).speed * duration * (victim.slowUntil > s.time ? .45 : 1);
        tx += dir * Math.min(lead, goal === undefined ? Infinity : Math.abs(goal - victim.x));
        tx = Math.min(WIDTH, Math.max(0, tx));
      }
    }
    // Store the firing platform separately from the muzzle. A fast aircraft can
    // cross overhead between the moment of firing and the predicted intercept.
    emit(s, "shot", u, x, y, { tx, ty, duration, focus: u.focus || 0, automatic: !!d.automatic,
      ...(d.arc ? { arc: Math.min(d.arc, Math.abs(tx-x) * .48) } : {}),
      ...(d.automatic ? { platformX:u.x, platformY:u.y } : {}) });
    const shot = { side: u.side, id: u.id, uid: victim.uid, sourceUid: u.sourceUid ?? u.uid, x: tx, y: ty, power,
      air: victim.y > 0, due: s.time + duration };
    if (d === def(u).secondary) shot.secondary = true;
    if (jumps) shot.jumps = jumps;
    if (homing) shot.seq = s.seq;
    if (d.effect === "flame" || d.effect === "rail") shot.origin = u.x;
    s.shots.push(shot);
    return shot;
  }

  function fire(s, u, d, victim, range) {
    const dir = victim.x < u.x ? -1 : 1;
    const x = u.x + dir * d.width * (d.offset ?? .41);
    const y = u.y + d.muzzle + (u.id === "apocalypse" ? (u.round ? -3 : 3) : 0);
    let tx = victim.x;
    let ty = u.id === "zeppelin" ? 0 : victim.y + def(victim).muzzle * .8;
    if (d.arc) ty = 5;
    else if (!victim.y && !u.y && !d.effect) {
      // Aim straight into a body or hull instead of at the tip of a turret.
      const top = targetClass(victim) === "inf" ? 26 :
        targetClass(victim) === "armor" ? Math.min(32,def(victim).muzzle+2) : 31;
      ty = Math.min(y, top);
    }
    let power = firepower(s, u.side, d);
    if (d.effect === "laser") {
      u.focus = victim.uid === u.lock ? Math.min(6, u.focus + 1) : 1;
      u.lock = victim.uid;
      power *= 1 + (u.focus - 1) * .4;
    }
    if (d.effect === "flame" || d.effect === "rail") {
      tx = Math.max(0, Math.min(WIDTH, u.x + dir * range));
      ty = 20;
    }
    if (d.effect === "volley") {
      // Rockets fly to the original target area. Movement can evade this salvo.
      u.salvo = { tick: s.tick, x: tx, y: ty, uid: victim.uid, power, next: 0 };
    } else {
      const jumps = d.effect === "tesla" ? [victim.uid] : null;
      launch(s, u, victim, x, y, tx, ty, power, jumps, d);
    }
    if (d === def(u).secondary) u.auxCooldown += d.reload;
    else if (d.burst) {
      u.round = ((u.round || 0) + 1) % d.burst;
      u.cooldown += u.round ? (u.id === "apocalypse" ? .16 : .13) : d.reload;
    } else u.cooldown += d.reload;
  }

  function barrage(s, u, d) {
    const a = u.salvo;
    if (s.tick - a.tick < Math.round(a.next * FPS * .08)) return;
    const dir = u.side ? -1 : 1;
    const tx = a.x + dir * [0, 31, -31, 62, -62][a.next];
    launch(s, u, { uid: a.uid, y: 0 }, u.x + dir * d.width * d.offset, d.muzzle, tx, a.y, a.power);
    if (++a.next === 5) delete u.salvo;
  }

  // Six releases, 100 ms apart. Center the pattern over the predicted target position
  // at the middle of the run. Once released, each bomb keeps the plane's forward speed.
  function carpetBomb(s, u, d) {
    if (u.dropped === 6 || u.nextBomb > s.tick) return;
    const dir = u.side ? -1 : 1;
    if (!u.dropped) {
      const approach = [...s.units, s.teams[1 - u.side]].some(other => {
        if (other.side === u.side || other.y || !visible(s,u.side,other)) return false;
        const gap = dir * (other.x - u.x);
        const lead = (d.speed + (other.moving ? def(other).speed : 0)) * .75 + 8;
        return gap >= 115 && gap <= Math.min(d.range, lead);
      });
      if (!approach) return;
      u.cooldown = d.reload;
    }
    const x = u.x + dir * 8;
    const tx = Math.min(WIDTH, Math.max(0, x + dir * d.speed * .5));
    launch(s, u, { uid: 0, y: 0 }, x, u.y + d.muzzle, tx, 0, firepower(s, u.side, d));
    u.dropped = (u.dropped || 0) + 1;
    u.nextBomb = s.tick + 3;
  }

  function flight(s, u, d) {
    if (u.holding || u.returning) return;
    u.moving = true;
    if (u.disabledUntil > s.time) return;
    if (u.id === "bomber") return carpetBomb(s, u, d);
    const victim = target(s, u, d, d.range);
    if (victim && u.cooldown <= 1e-8) fire(s, u, d, victim, d.range);
  }

  function act(s, u) {
    const d = def(u);
    if (!d.reload) return;
    const pace = d.speed && d.damage ? Tactics.rate(s, u.side) : 1;
    // Carry only the current tick's unused time into the next shot. Otherwise
    // even a 35% haste buff could leave a 3-tick automatic weapon at 3 ticks.
    const elapsed = (u.slowUntil > s.time ? .65 : 1) * pace / FPS;
    u.cooldown = u.cooldown > 0 ? u.cooldown - elapsed : 0;
    u.moving = false;
    if (d.flyby) return flight(s, u, d);
    if (d.heal) return aid(s, u, d);
    const disabled = u.disabledUntil > s.time;
    if (d.secondary && !disabled) {
      u.auxCooldown = u.auxCooldown > 0 ? u.auxCooldown - elapsed : 0;
      const aircraft = target(s, u, d.secondary, d.secondary.range);
      if (aircraft && u.auxCooldown <= 1e-8) fire(s, u, d.secondary, aircraft, d.secondary.range);
    }
    const leader = rankAhead(s, u, d);
    const supportRange = leader && u.squadId && leader.squadId === u.squadId ? d.width * 1.85 : 0;
    const range = d.range + (leader ? Math.max(supportRange, (d.width + def(leader).width) * .45) : 0);
    const victim = target(s, u, d, range);
    if (d.effect === "laser" && (!victim || victim.uid !== u.lock)) u.lock = null;
    if (victim && !disabled && u.cooldown <= 1e-8) fire(s, u, d, victim, range);
    if (u.salvo && !disabled) barrage(s, u, d);
    const pass = leader && leader.id !== u.id && (!leader.moving || d.speed > def(leader).speed + 14);
    u.moving = !victim && !u.salvo && (!leader || pass) && !u.holding && !u.guard && !!d.speed;
    // Close on a designated target even when another enemy crosses the path.
    if (u.focusUid && !u.salvo && victim?.uid !== u.focusUid) {
      const goal = s.units.find(v => v.uid === u.focusUid);
      if (goal && (!goal.y || d.air) && mirror(u.side,goal.x) > mirror(u.side,u.x) + range) u.moving = true;
    }
  }

  function attacker(s, side, uid) {
    const hq = s.teams[1 - side];
    const enemy = uid === hq.uid ? hq : s.units.find(v => v.uid === uid);
    return enemy && enemy.side !== side && enemy.hp > 0 && !enemy.returning && visible(s, side, enemy) ? enemy : null;
  }

  function counterRange(u, enemy) {
    const d = def(u);
    if (!enemy.y) return d.airOnly ? 0 : d.groundRange || d.range;
    return d.air ? d.range : d.secondary?.air ? d.secondary.range : 0;
  }

  function retaliate(s, u, shot) {
    const d = def(u);
    // Don't turn a retreat into an attack, or drop a player's focus order.
    if (!d.speed || !d.damage || d.flyby || u.hp <= 0 || u.destination !== undefined ||
        u.focusUid || u.counterUid || !shot.sourceUid) return;
    const enemy = attacker(s, u.side, shot.sourceUid);
    if (!enemy || !counterRange(u, enemy)) return;
    u.counterUid = enemy.uid;
    if ((u.guard || u.holding) && u.post === undefined && u.returnX === undefined) {
      u.returnX = u.station ?? u.x;
    }
  }

  function planCounter(s, u) {
    const enemy = attacker(s, u.side, u.counterUid);
    if (!enemy) {
      delete u.counterUid;
      delete u.intercept;
      return;
    }
    const dx = enemy.x - u.x, range = counterRange(u, enemy);
    // Close only to firing distance. Fast flybys get a brief firing window
    // instead of dragging defenders down the entire length of the map.
    u.intercept = Math.abs(dx) <= range || def(enemy).flyby || u.salvo
      ? u.x : enemy.x - Math.sign(dx) * (range - 2);
  }

  function impact(s, shot, u, power) {
    if (u.returning) return;
    s.lastCombat = s.time;
    u.hitUntil = s.time + .6;
    const d = weapon(shot);
    const group = targetClass(u);
    // In overtime, pushing a siege line is increasingly effective against fortifications.
    if (d.speed && group === "build" && s.time > OVERTIME) {
      power *= 1 + Math.min(1.5, (s.time - OVERTIME) / 20);
    }
    if (u.corrodedUntil > s.time) power *= 1.35;
    const damage = Math.round(power * (d[group] || 1));
    u.hp -= damage;
    if (damage > 0) retaliate(s, u, shot);
    if (d.effect === "flame") u.burnUntil = s.time + 2;
    if (group === "build") return;
    if (d.effect === "frost" || d.effect === "net") u.slowUntil = s.time + 2;
    if (d.effect === "acid") u.corrodedUntil = s.time + 3;
    if (d.effect === "psychic" && (d.id === "psychic" || group === "armor" || group === "air")) {
      const until = s.time + (d.id === "jammer" ? 1.4 : 1.6);
      u.disabledUntil = Math.max(u.disabledUntil || 0, until);
    }
    if (d.effect === "sonic") {
      const distance = group === "armor" ? 18 : 45;
      u.x = mirror(u.side, Math.max(95, mirror(u.side, u.x) - distance));
    }
  }

  function chain(s, shot) {
    if (shot.jumps.length >= 3) return;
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
      shot.power * .75, [...shot.jumps, nearest.uid]);
  }

  // Unlike a sequential electric arc, both secondary beams leave the first impact together.
  function refract(s, shot, d) {
    const distance = u => Math.hypot(u.x - shot.x, (u.y - shot.y) * .6);
    const nearby = s.units.filter(u => u.side !== shot.side && !u.returning && u.hp > 0 &&
      u.uid !== shot.uid && (!u.y || d.air) && distance(u) <= 155);
    nearby.sort((a, b) => distance(a) - distance(b));
    for (const u of nearby.slice(0, 2)) {
      const beam = launch(s, shot, u, shot.x, shot.y, u.x, u.y + def(u).muzzle * .8, shot.power * .58);
      beam.reflected = true;
    }
  }

  function resolve(s, shot) {
    const d = weapon(shot);
    // Long stalemates can now continue past 03:49. Keep the previous peak
    // damage bonus instead of scaling a rifle hit indefinitely.
    const power = shot.power * (1 + Math.min(1.6, Math.max(0, s.time - OVERTIME) / 40));
    const hq = s.teams[1 - shot.side];
    const contact = u => u.hp > 0 && !u.returning && visible(s, shot.side, u);
    if (shot.origin !== undefined) {
      // Flame and rail weapons hit every ground target intersecting the beam.
      const left = Math.min(shot.origin, shot.x);
      const right = Math.max(shot.origin, shot.x);
      for (const u of [...s.units, hq]) {
        if (u.side === shot.side || u.y || u.x < left || u.x > right) continue;
        const hit = { uid: u.uid };
        if (contact(u)) hit.surface = targetClass(u);
        impact(s, shot, u, power);
        emit(s, "hit", shot, u.x, 20, hit);
      }
      return;
    }
    const hit = { automatic: !!d.automatic };
    if (d.blast) hit.radius = d.splash;
    let closest = Infinity;
    // Use the visible body under the impact point, before damage or knockback.
    // A nearby vehicle taking splash alone must not make a ground hit sound metallic.
    function applyHit(u, amount) {
      const dx = Math.abs(u.x - shot.x);
      if ((!d.splash || (!!u.y === !!shot.air && dx <= def(u).width / 2 && dx < closest)) && contact(u)) {
        hit.surface = targetClass(u);
        closest = dx;
      }
      impact(s, shot, u, amount);
    }
    if (d.blast) {
      // A single explosion is evaluated at impact, even if its original
      // target has died. The ground lane includes both structures and HQ.
      for (const u of [...s.units, hq]) {
        if (u.side === shot.side || u.y || u.hp <= 0) continue;
        const distance = Math.abs(u.x - shot.x) / d.splash;
        if (distance > 1) continue;
        const falloff = Math.max(0, distance - .2) / .8;
        applyHit(u, power * (1 - falloff * .75));
      }
    } else if (shot.id === "bomber" || shot.id === "zeppelin") {
      for (const u of [...s.units, hq]) {
        if (u.side === shot.side || u.y) continue;
        const distance = Math.abs(u.x - shot.x);
        const center = Math.max(20, Math.min(40, def(u).width / 3));
        if (distance <= d.splash) applyHit(u, power * (distance <= center ? 1 : .5));
      }
    } else {
      const direct = shot.uid < 0 ? hq : s.units.find(u => u.uid === shot.uid);
      if (direct) applyHit(direct, power);
      if (d.splash) {
        for (const u of s.units) {
          if (u === direct || u.side === shot.side || (d.id !== "jammer" && (u.y > 0) !== shot.air)) continue;
          if (Math.abs(u.x - shot.x) <= d.splash) applyHit(u, power * .5);
        }
      }
      if (shot.jumps) chain(s, shot);
      if (d.effect === "prism" && !shot.reflected) refract(s, shot, d);
    }
    emit(s, "hit", shot, shot.x, shot.y, hit);
  }

  function track(s, shot) {
    const victim = s.units.find(u => u.uid === shot.uid);
    if (!victim || victim.returning) return;
    shot.x = victim.x;
    const tracer = s.events.find(e => e.seq === shot.seq);
    if (tracer) tracer.tx = shot.x;
  }

  function baseOutcome(teams) {
    const leftDown = teams[0].hp <= 0, rightDown = teams[1].hp <= 0;
    if (leftDown && rightDown) return 2;
    if (leftDown) return 1;
    if (rightDown) return 0;
    return null;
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
    for (let i = 0; i < arrivals.length;) {
      const due = arrivals[i].due;
      do {
        resolve(s, arrivals[i++]);
      } while (i < arrivals.length && arrivals[i].due === due);
      if (baseOutcome(s.teams) !== null) break;
    }
    s.winner = baseOutcome(s.teams);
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
      emit(s, "death", u, u.x, u.y);
      const victor = s.teams[1 - u.side];
      victor.kills++;
      if (!u.squadId || (!awarded.has(u.squadId) && !s.units.some(v => v.squadId === u.squadId))) {
        victor.energy = Math.min(100, victor.energy + 4);
        awarded.add(unitKey(u));
      }
      if (economy(u.id)) s.teams[u.side].income -= def(u).income;
      if (u.id === "apc") {
        for (const dx of [-16, 16]) {
          if (armyCount(s, u.side) >= MAX_ARMY) break;
          const soldier = spawn(s, u.side, "rifle", mirror(u.side, u.x) + dx, false);
          if (u.holding) {
            soldier.holding = true;
            soldier.post = soldier.x;
          }
        }
      }
    }
  }

  function random(s) {
    s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
    return s.seed / 4294967296;
  }

  // Strategy runs on the fixed simulation clock. Production includes pending
  // orders, while field decisions use only living, deployed units and scouts.
  // Each investment date unlocks another site. A surplus or empty queue can
  // pull the next date forward by only a few seconds, even with a full army.
  const strategy = [
    null,
    { mines: [0, 25, 53, 85, 125, 165], factories: [30, 85], forts: [50, 106], memory: 0, advance: 0 },
    { mines: [0, 21, 45, 76, 110, 148], factories: [17, 74, 135], forts: [38, 75, 115], memory: 7, advance: 0 },
    { mines: [0, 16, 36, 60, 90, 122, 157], factories: [12, 58, 107], forts: [31, 64, 100, 146], memory: 16, advance: 4 },
    { mines: [0, 13, 30, 52, 76, 103, 135, 168], factories: [8, 46, 92, 146], forts: [28, 57, 90, 128], memory: 24, advance: 6 },
  ];
  // A plan supplies the core column. Reactive purchases can interrupt that
  // sequence without losing the next planned replacement.
  const columns = [
    ["mortarCrew","sniper","lancer","behemoth","apocalypse","prismTank","bastion","volley","psychic"],
    ["sniper","mortarCrew","rocket","bomber","carrier","hunter","fortress","volley","apocalypse"],
    ["rocket","tank","mortarCrew","coil","howitzer","apocalypse","bastion","breaker","carrier"],
  ];
  const basicColumns = [
    ["heavy","tank","rocket","heli","grenadier","flak","howitzer","behemoth","sniper","fighter","volley","bastion"],
    ["rocket","scout","heavy","coil","mortarCrew","sniper","lancer","fighter","tank","bomber","gunship","prismTank"],
    columns[2],
  ];

  function assess(s) {
    const { ai, time, difficulty: level } = s;
    const team = s.teams[1];
    const own = s.units.filter(u => u.side === 1);
    const enemy = s.units.filter(u => !u.side && !u.returning && visible(s, 1, u));
    const army = new Map();
    for (const u of own) if (mobile(u.id) && !u.returning) army.set(unitKey(u), u);
    const field = [...army.values()];
    const ready = field.filter(u => u.holding || u.guard || u.destination !== undefined);
    const deployed = field.filter(u => !u.holding && !u.guard && u.destination === undefined && !def(u).flyby);
    // Last sightings inform what to build, never where to fire. A fighter
    // crossing the map does not on its own warrant recalling the entire army.
    const intel = ai.intel ??= {};
    function remember(key, seen) {
      if (seen) intel[key] = time + strategy[level].memory;
      return intel[key] >= time;
    }
    const air = remember("air", enemy.some(u => u.y));
    const armor = remember("armor", enemy.some(u => def(u).kind === "armor"));
    const mass = remember("mass", enemy.filter(u => def(u).kind === "inf").length >= 4);
    const guns = remember("guns", enemy.some(u => defense(u.id) && def(u).damage));
    const aa = remember("aa", enemy.some(u => def(u).airOnly));
    const artillery = remember("artillery", enemy.some(u => def(u).arc));
    const industry = remember("industry", enemy.filter(u => economy(u.id)).length >= 2);
    const inbound = enemy.filter(u => mobile(u.id) && !def(u).flyby && u.x >= WIDTH / 2 - 70);
    const danger = inbound.some(u => u.x > WIDTH - BUILD_MAX - Math.max(190, def(u).range)) ||
      inbound.length >= 4;
    if (danger) ai.holdUntil = time + 4;
    const defend = danger || ai.holdUntil > time;
    const roster = [...own.filter(u => !mobile(u.id) || u.returning), ...field, ...team.queue];
    const counts = Object.create(null);
    for (const u of roster) counts[u.id] = (counts[u.id] || 0) + 1;
    const number = (...ids) => ids.reduce((n,id) => n + (counts[id] || 0), 0);
    const buildings = roster.filter(u => defense(u.id));
    const mines = number("mine"), factories = number("factory");
    return { team, enemy, field, ready, deployed, inbound, defend,
      air, armor, mass, guns, aa, artillery, industry, number, buildings, mines, factories };
  }

  // Choose a reserve once per group. It stays near industry even if the
  // captured border advances. Releasing a group never splits an infantry squad.
  function maneuver(s, a) {
    const { ai, difficulty: level, time } = s;
    const { ready, deployed, defend, inbound, team } = a;
    const order = (type, group, extra) => group.length &&
      !command(s, 1, { type, ids: group.map(u => u.uid), ...extra });
    const veteran = level >= 3;
    if (level === 4 && a.enemy.length && !(ai.focusAt > time)) {
      // A player can tap to focus a visible target. Concentrate only weapons
      // already in range, leaving the screen in place in front of the guns.
      const priority = u => (def(u).arc ? 4 : def(u).airOnly || def(u).blast ? 3 : 0) +
        (u.hp < u.maxHp * .4 ? 2 : 0);
      const threats = a.enemy.filter(u => def(u).damage && priority(u) > 0)
        .sort((a,b) => priority(b) - priority(a) || a.hp - b.hp);
      for (const target of threats) {
        const group = deployed.filter(u => !u.focusUid && !u.counterUid && def(u).damage &&
          !u.salvo && Math.abs(target.x-u.x) <= counterRange(u, target));
        if (group.length >= 2 && order("attack", group, {target: target.uid})) {
          ai.focusAt = time + 2;
          break;
        }
      }
    }
    // Don't stay pinned by one surviving scout. Once a fresh column has
    // formed and can match the visible attackers, let it push back.
    const hostileGroups = new Set(inbound.map(unitKey)).size;
    const counter = ready.length >= Math.max(5, hostileGroups + 2);
    if (veteran && defend && !counter) {
      // Fall back behind the guns against a breakthrough. Don't interrupt
      // anyone already in firing range or march past an invader at the base.
      if (!(ai.recallAt > time) && inbound.length) {
        const closest = Math.max(...inbound.map(u => u.x));
        const retreat = deployed.filter(u => !u.y && u.x < closest - def(u).range - 50);
        const line = Math.max(170, Math.min(670, WIDTH - closest - 65));
        if (order("move", retreat, { position: line })) ai.recallAt = time + 7;
      }
      const aircraft = ready.filter(u => def(u).flyby);
      order("attack", aircraft);
      ai.waveAt = time + 1;
      return;
    }
    if (time < ai.waveAt) return;
    if (!veteran) {
      order("attack", ready);
      ai.waveAt = time + difficulties[level].interval + 4 * random(s);
      return;
    }
    const reserve = ready.filter(u => !u.y && !def(u).arc && !def(u).heal && u.x > WIDTH - 1050)
      .sort((a,b) => def(b).range - def(a).range);
    const keep = Math.min(level - 2, Math.floor(a.field.length / 4), reserve.length);
    const guard = reserve.slice(0, keep);
    const force = ready.filter(u => !guard.includes(u));
    const engaged = deployed.some(u => a.enemy.some(v => Math.abs(v.x-u.x) <= def(u).range+80));
    // After a failed push regroup instead of feeding individual replacements
    // into the same defense. Reinforce a surviving column more quickly.
    const need = engaged ? 1 : deployed.length >= 2 ? 2 : level;
    if (force.length < need && time < ai.waveAt + 7 && !force.some(u => def(u).flyby)) return;
    const atHome = guard.filter(u => u.holding);
    if (atHome.length) order("move", atHome, { position: Math.min(755, team.buildEdge - 65) });
    if (order("attack", force)) {
      ai.waveAt = time + (engaged ? 6 : difficulties[level].interval) + 2 * random(s);
    } else ai.waveAt = time + 1;
  }

  // Spend at most one order per decision. When a desired purchase costs more
  // than the balance, wait for it instead of emptying the treasury on rifles.
  function procure(s, a) {
    const { ai, difficulty: level, time } = s;
    const { team, number, mines, factories, buildings, air, armor, mass, guns, aa, artillery } = a;
    const policy = strategy[level];
    const veteran = level >= 3;
    const urgent = a.defend || a.inbound.length > 0;
    const buy = (id, position) => {
      if (command(s, 1, { type: "buy", id, position })) return false;
      ai.builds = mobile(id) ? 0 : (ai.builds || 0) + 1;
      if (mobile(id)) ai.recruited = (ai.recruited || 0) + 1;
      return true;
    };
    const available = id => !buyCooldown(s, 1, id);
    // Preserve production time for the field army even after a line of
    // buildings is lost. Don't rebuild mines inside an artillery barrage.
    const replenish = mines && time > 14 && armyCount(s,1) < MAX_ARMY &&
      ai.builds >= (urgent || a.field.length < 3 ? 1 : 2);
    const construct = (id, preferred, limit = Infinity) => {
      if (replenish) return false;
      const x = previewSite(s, 1, id, preferred);
      if (x === null || x > limit || !available(id)) return false;
      if ((economy(id) || id === "radar") && a.enemy.some(u => def(u).damage &&
          WIDTH - u.x < x + def(u).range + 65 && !def(u).flyby)) return false;
      return team.gold < catalog[id].cost || buy(id, x);
    };
    // Break ties in favour of the least recently ordered counter. If a unit
    // dies immediately to splash, don't keep replacing it with the same unit.
    const lastOrder = id => team.buyReady[id] ? team.buyReady[id] - catalog[id].cooldown : -1;
    const lacking = ids => ids.filter(available).sort((a,b) =>
      number(a) - number(b) || lastOrder(a) - lastOrder(b))[0];
    const hasAA = number("sam","flakTower","harpoon","bastion","fighter","flak");
    const homeLine = BUILD_MAX + 130;
    const home = buildings.filter(u => def(u).damage && (u.slot ?? u.position) <= homeLine);
    const target = (times, early=0) => times.filter(t => t <= time + early).length;
    const extra = veteran && a.industry ? 3 : 0;
    const wantMines = target(policy.mines, extra + (veteran && ai.plan === 1 ? 3 : 0));
    const wantFactories = target(policy.factories);
    const defend = a.defend && level >= 2;
    const forts = target(policy.forts);
    const ground = number("cannon","battery","prism","rail","tower","mortar","antitank","missile");
    const emplacement = () => {
      const first = !veteran ? "tower" : artillery ? "battery" : armor ? "cannon" : mass ? "prism" : "battery";
      const id = !ground ? first : armor && !number("rail") ? "rail" :
        air && !hasAA ? "sam" : mass && !number("prism") ? "prism" :
        lacking(["cannon","prism","battery","antitank"]);
      return id && construct(id, 856 - home.length % 4 * 106, homeLine);
    };

    // A raid may delay investment but must not starve a damaged economy.
    if (air && !hasAA && (level >= 2 || urgent) && construct("sam", 665, homeLine)) return;
    if (!ground && (defend || (veteran && forts && mines)) && emplacement()) return;
    if (!mines && construct("mine")) return;
    if (!defend || a.field.length >= 4 || team.gold >= 465) {
      // Nominal investment dates can move forward. A cash surplus means
      // production is the bottleneck; idle workshops mean income is.
      const surplus = veteran && team.gold > 590 && factories < target(policy.factories, policy.advance);
      const idle = veteran && !team.queue.length && factories && time > 35 &&
        team.income < productionRate(s,1) * 32 && mines < target(policy.mines, policy.advance);
      // Restore one workshop after a raid before replacing every lost mine.
      if (veteran && wantFactories && !factories && mines && construct("factory")) return;
      if (!surplus && (idle || mines < wantMines) && construct("mine")) return;
      if ((surplus || factories < wantFactories) && (mines > factories || !factories) && construct("factory")) return;
    }
    if (home.length < forts && (!urgent || a.field.length >= 2) && emplacement()) return;
    if (veteran && time > 39 && !number("radar") && !defend &&
        construct("radar", Math.min(team.buildEdge - 130, 1030), 1200)) return;
    if (veteran && a.field.length >= 4 && team.buildEdge >= 1240 && !urgent &&
        !buildings.some(u => (u.slot ?? u.position) >= team.buildEdge - 295) &&
        !(ai.fortAt > time) && construct(air && !artillery ? "sam" : "battery", team.buildEdge - 142)) {
      ai.fortAt = time + 20;
      return;
    }
    if (armyCount(s,1) >= MAX_ARMY) {
      if (mines < wantMines) construct("mine");
      else if (buildings.length < 9) emplacement();
      return;
    }

    const siege = number("volley","howitzer","mortarCrew");
    const spotters = number("scout","sniper","drone","carrier");
    const shields = number("tank","behemoth","apocalypse","apc","heavy");
    const hunters = number("hunter","lancer","breaker","psychic");
    const cover = number("fighter","flak","bastion","rocket","coil","lancer");
    const squads = a.field.length + team.queue.filter(q => mobile(q.id)).length;
    const choose = ids => {
      const id = lacking(ids);
      return id && (team.gold < catalog[id].cost || buy(id));
    };
    if (veteran && defend && (artillery || mass)) {
      // A deep push needs both a durable screen and area damage. The two
      // can be replaced independently when the opponent changes formation.
      if (!siege && choose(["mortarCrew","howitzer","volley"])) return;
      if (!shields && choose(["behemoth","apocalypse","tank"])) return;
      if (artillery && !aa && !number("bomber") && choose(["bomber"])) return;
    }
    if (level === 1 && guns && !siege && choose(["howitzer","mortarCrew"])) return;
    if (level >= 2 && ((urgent && !veteran) || (ai.recruited || 0) % 3 !== 0)) {
      // Counter the scouted composition without using the opponent's production
      // queue. Counter-units still need a screen and sight to reach the target.
      if (air && cover < Math.max(1, Math.floor(squads / 5)) &&
          choose(veteran && time > 50 ? ["bastion","flak","fighter"] : ["flak","fighter"])) return;
      if (armor && hunters < Math.max(1, Math.floor(squads / 5)) &&
          choose(urgent ? ["hunter","lancer","psychic"] : ["lancer","hunter","breaker"])) return;
      if (mass && !number("mortarCrew","coil","grenadier") && choose(["mortarCrew","grenadier"])) return;
      if (guns && siege < (veteran ? 2 : 1) && choose(["volley","mortarCrew","howitzer"])) return;
      if (artillery && !aa && !number("bomber","gunship") && choose(["bomber","gunship"])) return;
      if (veteran && !spotters && siege && !urgent && choose(["sniper","scout"])) return;
      if (veteran && !shields && choose(time > 42 && !urgent ? ["apocalypse","behemoth"] : ["tank","heavy"])) return;
      if (veteran && !siege && !urgent && choose(["mortarCrew","howitzer"])) return;
      if (level === 4 && !aa && time > 35 && !number("carrier","fortress") && choose(["carrier","fortress"])) return;
    }

    const cycle = (level === 1 ? basicColumns : columns)[ai.plan];
    for (let i=0; i<cycle.length; i++) {
      const index = (ai.next + i) % cycle.length;
      const id = cycle[index];
      if (!available(id) || (aa && catalog[id].altitude && id !== "bastion")) continue;
      if (buy(id)) ai.next = (index + 1) % cycle.length;
      return;
    }
  }

  // A slow practice opponent allows the player to learn the economy and issue
  // orders between attacks, but can still finish a completely unattended base.
  function beginner(s) {
    const { ai, time } = s;
    if (time >= ai.waveAt) {
      command(s, 1, { type: "attack" });
      ai.waveAt = time + difficulties[0].interval + random(s) * 6;
    }
    if (time < ai.buyAt) return;
    ai.buyAt = time + difficulties[0].think + random(s) * 2;
    const pool = ["tank","heavy","smg","apc","sniper","rifle","rocket","scout","mortarCrew"];
    if (time > 36) pool.push("psychic","grenadier","pyro","hunter");
    if (time > 60) pool.push("drone","heli");
    if (time > 83) pool.push("bomber","gunship","howitzer","behemoth","airship");
    const id = time > 78 && !count(s,1,economy) ? "mine" : pool[Math.floor(random(s) * pool.length)];
    command(s, 1, { type: "buy", id });
  }

  function computer(s) {
    const { ai, time, difficulty: level } = s;
    if (!level) return beginner(s);
    if (s.tick % FPS === 0 && !strikeReason(s, 1)) {
      const zone = strikeZone(s, 1);
      const targets = s.units.filter(u => visible(s, 1, u) && strikeTarget(u, 1, zone));
      if (level === 2 || targets.length >= 2) command(s, 1, { type: "strike" });
    }
    if (time < ai.buyAt && time < ai.waveAt) return;
    // waveAt is a deadline. A delayed regroup only needs another check after
    // the next decision, not on every simulation tick.
    if (time < ai.buyAt && ai.checkedWave === ai.waveAt) return;
    const a = assess(s);
    maneuver(s, a);
    ai.checkedWave = ai.waveAt;
    if (time < ai.buyAt) return;
    ai.buyAt = time + difficulties[level].think;
    if (ai.plan === undefined) {
      ai.plan = Math.floor(random(s) * 65536) % columns.length;
      ai.next = 0;
    }
    // Don't tie up production for several seconds once factories accelerate it.
    if (a.team.queue.length > 1 || a.team.queue[0]?.left > productionRate(s,1) * difficulties[level].think) return;
    procure(s, a);
  }

  const sight = u => def(u).sight;

  function visible(s, side, u) {
    if (u.side === side || s.winner !== null) return true;
    const x = mirror(side, u.x);
    return s.teams[side].sightBands.some(b => b.left <= x && x <= b.right);
  }

  function updateVision(s) {
    const units = [...s.teams, ...s.units];
    for (const team of s.teams) {
      const side = team.side;
      const spans = [];
      for (const u of units) {
        if (u.returning || u.hp <= 0) continue;
        const pos = mirror(side, u.x);
        if (u.side === side) {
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
    for (const u of s.units) {
      if (u.focusUid && !s.units.some(v => v.uid === u.focusUid && !v.returning && visible(s, u.side, v))) delete u.focusUid;
      if (u.counterUid) planCounter(s, u);
    }
  }

  // Apply the same visibility rules to effects, sound, the tactical map and the
  // network snapshot. The remote player never receives hidden reinforcements.
  function eventVisible(s, side, e) {
    return e.type === "supply" || visible(s, side, e);
  }

  // A piercing volley can generate a hit effect per target per shooter. Keep
  // network frames under the transport limit without touching combat or fog.
  function viewEvents(s, side) {
    const events = s.events.filter(e => eventVisible(s, side, e) && (!e.automatic || s.time-e.time < .32));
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
        const {uid,id,x,y,hp,maxHp,holding,moving,cooldown,burnUntil,slowUntil,corrodedUntil,disabledUntil,repairUntil}=u;
        units.push({uid,id,x,y,side:u.side,hp,maxHp,holding,moving,cooldown,burnUntil,slowUntil,corrodedUntil,disabledUntil,repairUntil});
      }
    }
    const teams = s.teams.map(t => {
      if (t.side === side) return t;
      const {uid, id, side: enemy, x, y, hp, maxHp, strike} = t;
      const falling = t.drop?.units.filter(u => visible(s,side,u));
      return {uid, id, side:enemy, x, y, hp, maxHp, strike, gold:0, queue:[],
        repair:null,
        drop:falling?.length ? {...t.drop, units:falling} : null};
    });
    const events = viewEvents(s, side);
    const {time,tick,winner,seq,supply} = s;
    return {time,tick,winner,seq,supply,units,teams,events};
  }

  function tick(s) {
    s.time = ++s.tick / FPS;
    while (s.events.length && s.events[0].time < s.time - 1.5) s.events.shift();
    // Spent tracers can be discarded earlier than explosions on a busy LAN battlefield.
    if (s.events.length > 120 && s.tick % 6 === 0) {
      s.events = s.events.filter(e => !e.automatic || s.time - e.time <= .5);
    }
    for (const u of s.units) {
      if (!u.returning || s.time < u.returnAt) continue;
      u.returning = false;
      u.x = mirror(u.side, 0);
      u.cooldown = 0;
      delete u.returnAt;
      delete u.dropped;
      delete u.nextBomb;
    }
    updateVision(s);
    if (s.ai) computer(s);
    for (const team of s.teams) production(s, team);
    for (const team of s.teams) setPosts(s, team);
    for (const team of s.teams) act(s, team);
    for (const u of s.units) act(s, u);
    // Both sides choose targets from one shared frame before either side moves.
    const march = 1 + Math.min(.6, Math.max(0, s.time - OVERTIME) / 75);
    for (const u of s.units) {
      const goal = travelGoal(u);
      if (goal !== undefined) {
        const dx = goal - u.x;
        const distance = def(u).speed * (u.slowUntil > s.time ? .45 : 1) * march / FPS;
        u.moving = Math.abs(dx) > distance;
        if (u.moving) u.x += Math.sign(dx) * distance;
        else {
          u.x = goal;
          if (u.destination !== undefined) {
            delete u.destination;
            u.guard = true;
          } else if (u.intercept === undefined) delete u.returnX;
        }
      } else if (u.guard) {
        u.moving = false;
      } else if (u.station !== undefined) {
        const dx = u.station - u.x;
        const distance = Math.min(Math.abs(dx), u.pace / FPS);
        u.x += Math.sign(dx) * distance;
        u.moving = distance > 0;
        if (distance === Math.abs(dx)) {
          delete u.station;
          delete u.pace;
        }
      } else if (u.moving && def(u).flyby) {
        const distance = mirror(u.side, u.x) + def(u).speed * (u.slowUntil > s.time ? .45 : 1) / FPS;
        u.x = mirror(u.side, Math.min(WIDTH, distance));
        if (distance >= WIDTH) {
          u.moving = false;
          u.returning = true;
          u.returnAt = s.time + def(u).turnaround;
        }
      } else if (u.moving) {
        u.x += (u.side ? -1 : 1) * def(u).speed * (u.slowUntil > s.time ? .45 : 1) * march / FPS;
      }
      if (s.tick % 15 === 0 && u.burnUntil > s.time) u.hp -= targetClass(u) === "inf" ? 7 : 3;
    }
    for (const team of s.teams) sweep(s, team);
    resolveArrivals(s);
    casualties(s);
    updateTerritory(s);
    updateVision(s);
    Tactics.tick(s, spawn, emit, random);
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

  globalThis.Sim = { catalog, difficulties, create, reason, previewSite, command, step, spacing, buyCooldown, targetClass,
    front, sight, updateVision, visible, eventVisible, playerView, unitKey, groupIds, armyCount, strikeZone, strikeReason, WIDTH, BUILD_MIN, BUILD_MAX,
    productionRate, baseOutcome, travelGoal, MAX_QUEUE, MAX_ARMY, MAX_VIEW_UNITS, OVERTIME };
})();
