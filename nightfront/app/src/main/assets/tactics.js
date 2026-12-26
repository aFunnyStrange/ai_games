(() => {
  "use strict";

  const FPS = 30;
  const HASTE_SECONDS = 8;
  const DROP_SECONDS = 2.6;
  const AREA_WIDTH = 360;
  const REPAIR_SECONDS = 5;
  const repairPulse = u => Math.min(u.line ? 120 : Infinity, Math.round(u.maxHp * .08));
  const shieldPower = u => Math.min(300, Math.round(u.maxHp * .4));
  const targeted = id => id === "cruise" || id === "repair" || id === "shield" || id === "emp";
  const SQUAD = ["rocket", "rocket", "rifle", "smg", "smg"];
  const SUPPLY_RADIUS = 110;
  const COMBAT_SECONDS = 20, RESERVE_SECONDS = 100;
  const FIELD_BONUS = 18, LINE_BONUS = 25;
  const skills = {
    drop: { name: "空降", desc: "投下 5 人混编班，开伞时可被拦截，幸存者落地出击", cost: 55, cooldown: 26 },
    repair: { name: "抢修", desc: "已锁定目标 · 每秒恢复 8% 耐久，持续 5 秒", cost: 40, cooldown: 18 },
    shield: { name: "铁幕", desc: "8 秒护盾 · 每个目标吸收最大耐久的 40%，上限 300 点", cost: 65, cooldown: 30, duration: 8 },
    emp: { name: "磁暴", desc: "已瘫痪选中区域的敌方装甲和建筑，持续 4 秒", cost: 70, cooldown: 34, duration: 4 },
    haste: { name: "速射", desc: "全军攻速提高 35%，持续 8 秒", cost: 45, cooldown: 24 },
    cruise: { name:"巡航导弹", desc:"锁定前线落点，1.8 秒后打击半径 100 内最多 4 个敌方地面目标，中心最高 135 伤害", cost:80, cooldown:32, radius:100, power:135, limit:4, delay:1.8 },
    strike: { name: "空袭", desc: "沿前线轰炸敌方地面单位和工事，无法直接击毁", cost: 100, cooldown: 40 },
  };
  const supplies = {
    gold: { name: "战备金", desc: "获得 150 金币" },
    energy: { name: "能量箱", desc: "恢复 32 能量，最多 100" },
    haste: { name: "速射弹药", desc: "全军攻速提高 35%，持续 8 秒" },
    repair: { name: "维修物资", desc: "全场友方装甲和战车每秒恢复 12 点生命，持续 12 秒" },
    assault: { name: "强攻弹药", desc: "部队和防御塔增伤 "+FIELD_BONUS+"%，持续 "+COMBAT_SECONDS+" 秒" },
    guard: { name: "防护物资", desc: "部队和防御塔减伤 "+FIELD_BONUS+"%，持续 "+COMBAT_SECONDS+" 秒" },
  };
  const kinds = Object.keys(supplies);
  const frontline = ["assault","guard"];
  const mirror = (side, x) => side ? Sim.WIDTH - x : x;
  const after = (s, seconds) => (s.tick + Math.round(seconds * FPS)) / FPS;
  const armor = u => Sim.targetClass(u) === "armor";
  const active = u => !u.convoy && u.hp > 0 && (!u.holding || u.post !== undefined) && !u.returning && Sim.catalog[u.id].speed > 0;
  const inside = (u, area) => u.x >= area.left && u.x <= area.right;

  function init(s) {
    for (const team of s.teams) {
      team.skillReadyAt = { drop: 0, repair: 0, shield: 0, emp: 0, cruise: 0, haste: 0 };
      team.drop = team.repair = team.shield = team.emp = null;
      team.hasteUntil = team.serviceUntil = 0;
      team.combatSupply = null;
    }
    s.lastCombat = 0;
    s.supply = null;
    // Keep supply timing independent of random decisions made by the computer.
    s.supplyPlan = { seed: s.seed, nextAt: null, lastSide: null, lines: s.teams.map(t => t.line) };
  }

  function cooldown(s, side, id) {
    if (Sim.freeSkills(s, side)) return 0;
    const team = s.teams[side];
    const ready = id === "strike" ? team.strikeReadyAt : team.skillReadyAt[id];
    return Math.max(0, ready - s.time);
  }

  function rate(s, side) {
    return s.teams[side].hasteUntil > s.time ? 1.35 : 1;
  }

  const repairable = u => !u.convoy && u.id !== "base" && u.hp > 0 && !u.returning;

  // Cast coordinates, like construction and movement, are measured from the
  // local player's left edge. The host resolves the selection at cast time.
  function zone(s, side, id, position) {
    if (id === "strike") return Sim.strikeZone(s, side);
    if (id === "haste") return { left: 0, right: Sim.WIDTH };
    if (targeted(id)) {
      const band = Sim.strikeZone(s, side);
      const x = Number.isFinite(position) ? mirror(side, position) : Sim.front(s, side);
      if(id==="cruise")return {left:Math.max(band.left,x-skills.cruise.radius),right:Math.min(band.right,x+skills.cruise.radius)};
      const left = Math.max(band.left, Math.min(band.right - AREA_WIDTH, x - AREA_WIDTH / 2));
      return { left, right: left + AREA_WIDTH };
    }
    const front = mirror(side, Sim.front(s, side));
    const width = SQUAD.length * 58;
    const edge=230+Sim.mapStart(s,side);
    const start = Math.max(edge, Math.min(Sim.mapEnd(s,side)-230 - width, front + 20));
    const left = side ? Sim.WIDTH - start - width : start;
    return { left, right: left + width };
  }

  function selectable(s, side, id, area, u) {
    if (!repairable(u) || !inside(u, area)) return false;
    if (id==="cruise")return u.side!==side && !u.y && !u.parachute && Sim.visible(s,side,u);
    if (id === "emp") {
      return u.side !== side && (armor(u) || Sim.targetClass(u) === "build") &&
        Sim.visible(s, side, u);
    }
    return u.side === side;
  }

  function aimTargets(s, side, id, position) {
    if (!targeted(id)) return [];
    const band = Sim.strikeZone(s, side);
    if (position !== undefined && (!Number.isFinite(position) || !inside({x:mirror(side, position)}, band))) return [];
    const area = position === undefined ? band : zone(s, side, id, position);
    return s.units.filter(u => selectable(s, side, id, area, u));
  }

  function absorb(s, u, damage) {
    if (!(u.shieldHp > 0 && u.shieldUntil > s.time && damage > 0)) return damage;
    const saved = Math.min(damage, u.shieldHp);
    u.shieldHp -= saved;
    s.teams[u.side].stats.absorbed += saved;
    return damage - saved;
  }

  function reason(s, side, id, position) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(skills, id)) return "技能无效";
    if (id === "strike") return Sim.strikeReason(s, side);
    if (cooldown(s, side, id) > 0) return skills[id].name + "冷却中";
    const team = s.teams[side];
    if (team.energy < skills[id].cost && !Sim.freeSkills(s, side)) return "能量不足，需要 " + skills[id].cost + " 点";
    if (id === "drop" && !Sim.unlimitedArmy(s,side) && Sim.armyCount(s, side) >= Sim.MAX_ARMY)
      return "空降需要 1 个空余兵力名额";
    if (targeted(id)) {
      const band = Sim.strikeZone(s, side);
      const aim = position !== undefined;
      if (aim && (!Number.isFinite(position) || !inside({x:mirror(side, position)}, band))) return "只能在前线一屏内施放";
      // Manual fire locks a point. A player may lead a moving column.
      if(id==="cruise")return "";
      const area = aim ? zone(s, side, id, position) : band;
      if (!s.units.some(u => selectable(s,side,id,area,u))) {
        if (id === "emp") return (aim ? "选区内" : "前线") + "没有已发现的敌方装甲或建筑";
        return aim ? "选区内没有己方部队或建筑" : "前线没有己方目标";
      }
    }
    if (id === "haste" && !s.units.some(u => {
      const d = Sim.catalog[u.id];
      return u.side === side && u.hp > 0 && !u.returning && d.speed && d.damage;
    })) return "没有可速射的部队";
    return "";
  }

  function repair(s, u, amount, source="repair") {
    u.repairAmount = Math.min(u.maxHp - u.hp, amount);
    u.hp += u.repairAmount;
    Sim.recordRepair(s,u.side,source,u.repairAmount);
    u.repairUntil = s.time + .85;
  }

  function boost(s, team) {
    team.hasteUntil = Math.max(s.time, team.hasteUntil) + HASTE_SECONDS;
  }

  // A recast refreshes only overlapping targets. Keep the original pulse
  // schedule on earlier groups, even after they leave the selected area.
  function retainRepairs(team, ids) {
    const refreshed = new Set(ids);
    const previous = team.earlierRepairs || [];
    previous.push(team.repair);
    team.earlierRepairs = previous.filter(area => {
      area.ids = area.ids.filter(uid => !refreshed.has(uid));
      return area.ids.length;
    });
    if (!team.earlierRepairs.length) delete team.earlierRepairs;
  }

  function pulseRepair(s, team, area) {
    if ((s.tick - Math.round(area.start * FPS)) % FPS !== 0) return;
    for (const u of s.units) {
      if (u.side === team.side && u.hp > 0 && u.hp < u.maxHp && area.ids.includes(u.uid)) {
        repair(s, u, repairPulse(u));
      }
    }
  }

  function command(s, side, action) {
    if (action?.type !== "skill") return "技能指令无效";
    const id = action.id;
    if (targeted(id) && !Number.isFinite(action.position)) return "请拖动选择" + skills[id].name + "区域";
    const error = reason(s, side, id, action.position);
    if (error) return error;
    if (id === "strike") return Sim.command(s, side, { type: "strike" });
    const team = s.teams[side];
    if (!Sim.freeSkills(s, side)) team.energy -= skills[id].cost;
    team.skillReadyAt[id] = after(s, Sim.cooldownFor(s,side,skills[id].cooldown));
    if (id === "drop") {
      const area = zone(s, side, id);
      const center = (area.left + area.right) / 2;
      const squadId=s.nextUid;
      const units = SQUAD.map((id, i) => {
        const height=205 + (i % 2)*26 + i*4, hp=Sim.catalog[id].hp;
        return {uid:s.nextUid++, squadId, side, id, hp, maxHp:hp, parachute:height,
          x:center + (side ? -1 : 1) * (i - (SQUAD.length-1)/2) * 58, y:height};
      });
      const landAt = after(s, DROP_SECONDS);
      if (team.drop) {
        // Keep earlier squads targetable and counted against the army cap.
        for (const u of units) u.landAt = landAt;
        team.drop.units.push(...units);
      } else team.drop = { start: s.time, landAt, units };
    } else if(id==="cruise"){
      (s.cruises??=[]).push({side,x:mirror(side,action.position),...zone(s,side,id,action.position),
        start:s.time,due:after(s,skills.cruise.delay)});
    } else if (targeted(id)) {
      // Lock individual units on the host at release, including healthy ones.
      // Neither a squad mate outside the area nor a later reinforcement joins.
      const area = zone(s, side, id, action.position);
      const targets = aimTargets(s, side, id, action.position);
      const end = after(s, skills[id].duration || REPAIR_SECONDS);
      const ids = targets.map(u => u.uid);
      if (id === "repair" && team.repair) retainRepairs(team, ids);
      team[id] = { start: s.time, end, ...area, ids };
      for (const u of targets) {
        if (id === "shield") {
          u.shieldHp = shieldPower(u);
          u.shieldUntil = end;
        } else if (id === "emp") {
          u.empUntil = end;
          u.disabledUntil = Math.max(end, u.disabledUntil || 0);
        }
      }
    } else boost(s, team);
    return "";
  }

  const landingAt = (drop, u) => u.landAt ?? drop.landAt;

  function descend(s, team, spawn) {
    const drop = team.drop;
    if (!drop) return;
    let landed = 0;
    for (const u of drop.units) {
      const left = landingAt(drop, u) - s.time;
      if (left > 0) {
        u.y = u.parachute * (left / DROP_SECONDS);
        continue;
      }
      // Keep wounds and the squad slot but discard the airborne target ID
      // so a late missile cannot follow a survivor onto the ground.
      const member=spawn(s, team.side, u.id, mirror(team.side, u.x), false);
      member.hp=u.hp;
      member.squadId=u.squadId;
      landed++;
    }
    // Squads are appended in landing order. Combat only removes casualties.
    if (landed === drop.units.length) {
      team.drop = null;
    } else if (landed || landingAt(drop, drop.units[0]) !== drop.landAt) {
      if (landed) drop.units = drop.units.slice(landed);
      drop.landAt = landingAt(drop, drop.units[0]);
      drop.start = Math.round((drop.landAt - DROP_SECONDS) * FPS) / FPS;
    }
  }

  function award(s, team, kind) {
    if (frontline.includes(kind)) {
      const local=mirror(team.side,s.supply.x);
      const home=(s.attacker===1-team.side ? team.line>1 : team.line>s.teams[1-team.side].line) && team.line<=3 &&
        Sim.GAPS.some(g=>local>=Sim.WIDTH-g.right && local<Sim.WIDTH-g.left);
      // The next wave may still be scouting. Save the defensive crate for
      // actual contact at the surviving line instead of spending it in transit.
      team.combatSupply={kind,standby:home,line:home?team.line:0,
        until:after(s,home?RESERVE_SECONDS:COMBAT_SECONDS),remainder:0};
      return COMBAT_SECONDS;
    }
    if (kind === "gold") {
      team.gold += 150;
      return 150;
    }
    if (kind === "energy") {
      return Sim.recharge(team,32);
    }
    if (kind === "haste") {
      boost(s, team);
      return HASTE_SECONDS;
    }
    team.serviceUntil = after(s, 12);
    return 12;
  }

  function combatModifier(s,team,kind,line,amount) {
    const buff=team.combatSupply;
    if(!buff || buff.kind!==kind || buff.until<=s.time)return amount;
    const atLine=!!line && line===team.line && buff.line===line;
    if(buff.standby) {
      if(!atLine)return amount;
      buff.standby=false;
      buff.until=after(s,COMBAT_SECONDS);
    }
    // Carry fractional points across small hits. Even a stream of two-point
    // bullets gets the advertised bonus without rounding every shot to zero.
    const points=amount*(atLine?LINE_BONUS:FIELD_BONUS)+buff.remainder;
    const extra=Math.floor(points/100);
    buff.remainder=points-extra*100;
    return kind==="assault" ? amount+extra : Math.max(0,amount-extra);
  }

  // A breached line moves the drop to the empty screen before the next one.
  // Between breaches, follow the nearest gap between the surviving lines,
  // keeping the opening three-screen neutral strip's drop at its midpoint.
  function supplySite(s, broken) {
    if(s.variant==='swap')return (Sim.mapStart(s,0)+Sim.mapEnd(s,0))/2;
    function gap(side, line) {
      const zone = Sim.GAPS[line-2];
      const x = zone ? Sim.WIDTH - (zone.left + zone.right)/2 : Sim.SCREEN * .4;
      return mirror(side, x);
    }
    if (broken !== undefined) return gap(broken, s.teams[broken].line);
    const left = s.teams[0].line || 1, right = s.teams[1].line || 1;
    if (s.sandbox || left === 1 && right === 1) return Sim.WIDTH / 2;
    const midpoint = (Sim.front(s,0) + Sim.front(s,1)) / 2;
    const available = [Sim.WIDTH / 2];
    for (const side of [0,1]) {
      if(side===s.attacker)continue;
      for (let line = 2; line <= s.teams[side].line; line++) available.push(gap(side,line));
    }
    return available.reduce((a,b) => Math.abs(midpoint-a) <= Math.abs(midpoint-b) ? a : b);
  }

  function supply(s, emit, random) {
    const plan = s.supplyPlan;
    if (plan.nextAt === null) plan.nextAt = 6 + random(plan) * 5;
    const broken = s.teams.find(t => t.line > plan.lines[t.side]);
    if (broken) {
      plan.lines[broken.side] = broken.line;
      s.supply = null;
    }
    const box = s.supply;
    if (!box) {
      if (!broken && (s.time < plan.nextAt || s.time - s.lastCombat < 4 || s.shots.length ||
          s.teams.some(t => t.strike))) return;
      const pool=broken && broken.line<=3 ? frontline : kinds;
      s.supply = {
        kind: pool[Math.floor(random(plan) * pool.length)], x: supplySite(s, broken?.side), y: 205,
        start: s.time, landAt: after(s, 2.5), expiresAt: after(s, 37.5),
        blockedSide: pool===frontline ? null : plan.lastSide, side: null, progress: 0, contested: false,
      };
      return;
    }
    if (s.time < box.landAt) {
      box.y = 205 * (box.landAt - s.time) / 2.5;
      return;
    }
    box.y = 0;
    if (s.time < box.expiresAt) {
      const ground = [false, false], air = [false, false];
      for (const u of s.units) {
        if (!active(u) || u.retreating || u.empUntil > s.time || u.side === box.blockedSide || Math.abs(u.x - box.x) > SUPPLY_RADIUS) continue;
        if (u.y) air[u.side] = true;
        else ground[u.side] = true;
      }
      box.contested = ground[0] && ground[1];
      const owner = ground[0] === ground[1] ? null : ground[0] ? 0 : 1;
      if (box.side !== owner) box.progress = 0;
      box.side = owner;
      if (owner === null) return;
      // A sole ground squad secures the box in 48 ticks. Air cover reduces this to 32.
      box.progress += 1 / (air[owner] ? 32 : 48);
      if (box.progress < 1 - 1e-8) return;
      const team = s.teams[owner];
      const amount = award(s, team, box.kind);
      emit(s, "supply", team, box.x, 0, { kind: box.kind, amount });
      plan.lastSide = owner;
    } else {
      // Priority lasts for one box only, even if neither player could reach it.
      plan.lastSide = null;
    }
    s.supply = null;
    plan.nextAt = s.time + 15 + random(plan) * 13;
  }

  const fireSupport = id => id==="volley" || id==="howitzer" || id==="breaker";
  function cruisePower(distance,rank,building){
    const {power,radius}=skills.cruise;
    return Math.round(power*(1-.65*distance/radius)*(1-rank*.18)*(building ? .5 : 1));
  }

  // Evaluate visible impact points in local order, using the same nearest-four
  // falloff as the hit. Downweight moving units that may leave the area.
  function cruisePlan(s,side,units){
    let best={restored:0,position:undefined};
    const {limit,radius,delay}=skills.cruise;
    if(side)units.reverse();
    for(let i=0;i<units.length;i++){
      const x=units[i].x;
      let lo=i-1,hi=i,total=0,guns=0;
      for(let n=0;n<limit;n++){
        const a=lo>=0?Math.abs(units[lo].x-x):Infinity;
        const b=hi<units.length?Math.abs(units[hi].x-x):Infinity;
        const distance=Math.min(a,b);
        if(distance>radius)break;
        const u=units[a<b?lo--:hi++];
        const damage=cruisePower(distance,n,!Sim.catalog[u.id].speed);
        const shield=u.shieldUntil>s.time+delay?u.shieldHp:0;
        const support=fireSupport(u.id);
        if(support && !u.moving && damage>shield)guns++;
        total+=Math.min(u.hp,Math.max(0,damage-shield))*(support?1.4:1)*(u.moving ? .45 : 1);
      }
      if(total>best.restored)best={position:mirror(side,x),restored:total,guns};
    }
    return best;
  }

  // Use the public warning and scouted positions only. Leave all normal
  // skill priorities alone unless a salvo threatens or guns are clustered.
  function artilleryOrder(s,side){
    if(s.cruises && !reason(s,side,"shield")){
      const band=Sim.strikeZone(s,side);
      for(const m of s.cruises){
        if(m.side===side || s.time-m.start<.4 || m.due<=s.time)continue;
        const x=Math.max(band.left,Math.min(band.right,m.x));
        const position=mirror(side,x);
        if(aimTargets(s,side,"shield",position).some(u=>!u.y && inside(u,m) && !(u.shieldUntil>m.due)))
          return {type:"skill",id:"shield",position};
      }
    }
    if(reason(s,side,"cruise"))return;
    const aim=plan(s,side,"cruise");
    if(aim.guns>=2 && aim.restored>=220)return {type:"skill",id:"cruise",position:aim.position};
  }

  // The best attainable group fits a single window, even at a screen edge.
  function plan(s, side, id, score) {
    const units = aimTargets(s,side,id).sort((a,b) => a.x-b.x);
    if(id==="cruise")return cruisePlan(s,side,units);
    function value(u) {
      if (score) return score(u);
      if (id === "shield") return shieldPower(u);
      if (id === "emp") return Sim.catalog[u.id].damage ? u.line ? 3 : 1 : .25;
      return Math.min(u.maxHp-u.hp, repairPulse(u)*REPAIR_SECONDS);
    }
    let first = 0, total = 0, restored = 0, position;
    for (const u of units) {
      total += value(u);
      while (u.x-units[first].x > AREA_WIDTH) total -= value(units[first++]);
      if (total > restored) {
        restored = total;
        position = mirror(side, (u.x + units[first].x) / 2);
      }
    }
    return { position, restored };
  }
  const repairPlan = (s,side) => plan(s,side,"repair");

  // Reserving energy and actually launching a strike use the same visible
  // targets. An outlying scout cannot tie up energy on a different screen.
  function strikeWorth(s, side) {
    if (!s.difficulty) return false;
    const band = Sim.strikeZone(s, side);
    let count = 0, damage = 0;
    for (const u of s.units) {
      if (u.side === side || u.y || u.hp <= 1 || !inside(u, band) || !Sim.visible(s,side,u)) continue;
      if (u.line && u.line !== s.teams[u.side].line) continue;
      const shield = u.shieldUntil > s.time + 2 ? u.shieldHp : 0;
      const hit = Math.min(u.hp - 1, 70, Math.round(u.maxHp * .16)) - shield;
      if (hit <= 0) continue;
      count++;
      damage += hit;
    }
    return s.difficulty === 1 ? count > 0 : count >= 2 && (s.difficulty === 2 || damage >= 105);
  }

  function dispatchRunner(s, veteran) {
    const {ai, supply:box} = s;
    if (!box || box.blockedSide === 1 || ai.supplyOrder !== box.start) {
      delete ai.runnerKey;
      delete ai.supplyOrder;
    }
    if (!box || box.blockedSide === 1 || box.side === 1 || (veteran && ai.holdUntil > s.time)) return;
    if (ai.runnerKey != null && s.units.some(u => u.side === 1 && Sim.unitKey(u) === ai.runnerKey &&
        (u.destination !== undefined || Math.abs(u.x-box.x) <= SUPPLY_RADIUS))) return;
    let runner, arrival = Infinity;
    for (const u of s.units) {
      const d = Sim.catalog[u.id];
      if (u.side !== 1 || !(u.holding || u.guard) || u.y || !d.speed || !d.damage ||
          u.empUntil > s.time || u.counterUid || d.suicide) continue;
      if (veteran && (d.arc || d.hp >= 500)) continue;
      const eta = Math.max(0, Math.abs(u.x - box.x) - SUPPLY_RADIUS) / d.speed;
      if (eta < arrival) {
        runner = u;
        arrival = eta;
      }
    }
    if (box.side === 0 && arrival > (1 - box.progress) * 1.6) return;
    if (runner && Math.max(box.landAt, s.time + arrival) + 1.6 < box.expiresAt &&
        !Sim.command(s, 1, { type: "move", ids: [runner.uid], position: mirror(1, box.x) })) {
      ai.supplyOrder = box.start;
      ai.runnerKey = Sim.unitKey(runner);
    }
  }

  // Estimate available fire using only public weapons, position and status.
  // Aircraft that have passed a target cannot turn to fire behind them.
  function fireAgainst(s, u, target, horizon) {
    const d = Sim.catalog[u.id];
    if (!d.damage || u.disabledUntil > s.time + horizon || u.empUntil > s.time + horizon) return 0;
    const dx = (target.x - u.x) * (u.side ? -1 : 1);
    if ((d.flyby || d.rammer) && (u.holding || dx < 0 || (d.rammer && !u.ramming))) return 0;
    const gun = target.y && !d.air ? d.secondary : d;
    if (!gun || (target.y ? !gun.air : gun.airOnly)) return 0;
    const range = (!target.y && (u.groundRange || gun.groundRange)) || u.range || gun.range;
    if (u.openingRange && Math.abs(dx)>u.openingRange && !(target.firedUntil>s.time)) return 0;
    if (Math.abs(dx) > range + (u.moving && dx > 0 ? d.speed * horizon : 0)) return 0;
    if (d.rammer) {
      const guns = gun.damage * (gun[Sim.targetClass(target)] || 1) / gun.reload;
      if (Sim.catalog[target.id]?.flyby) return guns;
      const distance = Math.hypot(dx, u.y - (target.y || 12));
      return guns + (distance <= d.ramRange + d.speed * horizon ? d.ramPower : 0);
    }
    if (d.suicide) return d.damage;
    const rounds = gun.burst || (gun.effect === "volley" ? 5 : 1);
    const power = (target.y && u.airPower) || u.power || 1;
    const bonus=target.id==="zeppelin" ? gun.zeppelinBonus||1 :
      target.id==="bomber" && !target.holding ? gun.bomberTracking??1 : 1;
    return power * bonus * gun.damage * rounds * (gun[Sim.targetClass(target)] || 1) / gun.reload;
  }

  function safeLanding(s, enemies, landing) {
    let damage = 0;
    for (const u of enemies) {
      const d = Sim.catalog[u.id];
      const gun = d.air ? d : d.secondary;
      if (!gun?.air || (d.rammer && !u.ramming) ||
          ((d.flyby || d.rammer) && (u.holding || u.x > landing.right))) continue;
      const range = u.range || gun.range;
      const approach = u.moving && u.x < landing.left ? (landing.left - u.x - range) / d.speed : 0;
      if (u.x - range > landing.right || (!u.moving && u.x + range < landing.left)) continue;
      const seconds = DROP_SECONDS - Math.max(0, approach, (u.disabledUntil || 0) - s.time);
      if (seconds <= 0) continue;
      damage += Math.ceil(seconds / gun.reload) * gun.damage * gun.air * (gun.burst || 1) * (u.airPower || u.power || 1);
      if (damage >= 70) return false;
    }
    return true;
  }

  function computer(s) {
    const team = s.teams[1];
    const veteran = s.difficulty >= 3;
    if (s.time < 8 || s.tick % (veteran ? FPS / 2 : FPS)) return;
    dispatchRunner(s, veteran);
    if (s.time < 12 || (s.difficulty <= 1 && s.tick % (FPS * 2)) ||
        team.energy < skills.repair.cost) return;
    const nearby = s.units.filter(u => u.side === 0 && !u.returning && u.hp > 0 && Sim.visible(s, 1, u));
    const army = s.units.filter(u => u.side === 1 && active(u));
    const {position, restored} = repairPlan(s, 1);
    const cast = (id, pos) => !Sim.command(s, 1, { type: "skill", id, position: id === "repair" ? position : pos });
    const ready = id => team.energy >= skills[id].cost && !cooldown(s, 1, id);
    if(veteran){
      const action=artilleryOrder(s,1);
      if(action && !Sim.command(s,1,action))return;
    }
    const raid = s.teams[0].strike;
    if (s.difficulty >= 2 && (nearby.length || raid)) {
      const horizon = [0, 0, .4, 1, 1.5][s.difficulty];
      let protect, urgent = false;
      if (ready("shield")) {
        protect = plan(s,1,"shield", ally => {
          let risk = 0;
          if (raid && !ally.y && inside(ally,raid) && ally.lastStrike !== raid.start && s.time < raid.start + 3) {
            urgent = true;
            risk = Math.min(70, ally.maxHp * .16);
          }
          for (const u of nearby) {
            const power = fireAgainst(s, u, ally, horizon);
            if (!power) continue;
            const d = Sim.catalog[u.id];
            if (d.flyby || d.suicide) urgent = true;
            risk += Sim.catalog[u.id]?.bombCount ? 150 : power * 2;
          }
          return Math.min(shieldPower(ally), risk);
        });
        if (urgent && protect.restored >= 125 && cast("shield",protect.position)) return;
      }
      if (ready("emp")) {
        const allies = s.units.filter(u => u.side === 1 && !u.returning);
        const stun = plan(s,1,"emp", enemy => {
          let best = 0;
          for (const ally of allies) best = Math.max(best, fireAgainst(s,enemy,ally,horizon));
          return best;
        });
        if (stun.restored >= (veteran ? 60 : 85) && cast("emp",stun.position)) return;
      }
      if (protect && restored < 140 && protect.restored >= 300 && cast("shield",protect.position)) return;
    }
    if (restored >= (veteran ? 130 : 95) && cast("repair")) return;
    if (team.energy >= 90 && !cooldown(s,1,"strike") && strikeWorth(s,1)) return;
    const fighting = new Set();
    if (nearby.length) {
      for (const u of army) {
        if (Sim.catalog[u.id].suicide || u.disabledUntil > s.time) continue;
        if (nearby.some(v => fireAgainst(s,u,v,veteran ? .75 : 0))) fighting.add(Sim.unitKey(u));
      }
    }
    if (fighting.size >= (veteran ? 2 : 3) && team.hasteUntil <= s.time && ready("haste") && cast("haste")) return;
    if (ready("drop")) {
      const front = Sim.front(s, 1);
      const landing = zone(s,1,"drop");
      const objective = s.supply && s.supply.blockedSide !== 1 && s.supply.side !== 1 &&
        s.supply.expiresAt - s.time > DROP_SECONDS + 1.6 &&
        Math.abs(s.supply.x - (landing.left + landing.right) / 2) <= SUPPLY_RADIUS + 116;
      const screen = army.reduce((hp,u) => hp + (!u.y && !Sim.catalog[u.id].arc &&
        Math.abs(u.x-front) < 180 ? u.hp : 0), 0);
      const contact = nearby.some(u => !u.y && Sim.catalog[u.id].damage && Math.abs(u.x-front) < 500);
      if ((objective || (screen < (veteran ? 175 : 110) && contact)) &&
          safeLanding(s,nearby,landing) && cast("drop")) return;
    }
    if (veteran && restored >= 70 && fighting.size) cast("repair");
  }

  function tick(s, spawn, emit, random) {
    if (s.winner !== null) return;
    for (const team of s.teams) {
      descend(s, team, spawn);
      if (team.shield && s.time >= team.shield.end) {
        for (const u of s.units) {
          if (u.side === team.side && u.shieldUntil <= s.time) {
            delete u.shieldHp;
            delete u.shieldUntil;
          }
        }
        team.shield = null;
      }
      if (team.emp && s.time >= team.emp.end) team.emp = null;
      const buff=team.combatSupply;
      if(buff && (buff.until<=s.time || (buff.standby && buff.line!==team.line)))team.combatSupply=null;
      if (team.earlierRepairs) {
        for (const area of team.earlierRepairs) pulseRepair(s, team, area);
        while (team.earlierRepairs[0]?.end <= s.time) team.earlierRepairs.shift();
        if (!team.earlierRepairs.length) delete team.earlierRepairs;
      }
      if (team.repair) {
        pulseRepair(s, team, team.repair);
        if (s.time >= team.repair.end) team.repair = null;
      }
      if (team.serviceUntil >= s.time && s.tick % FPS === 0) {
        for (const u of s.units) {
          if (!u.convoy && u.side === team.side && armor(u) && u.hp > 0 && u.hp < u.maxHp) repair(s, u, 12, "supply");
        }
      }
    }
    if(!s.relay && !s.range && s.variant!=="trial")supply(s, emit, random);
    if (s.ai && !s.customAI && s.variant!=="trial") computer(s);
  }

  function assistLimit(value){
    if(!Number.isFinite(value))return 110;
    return Math.min(Sim.MAX_ARMY,Math.max(1,Math.floor(value)));
  }

  // Each client owns its preferences. Guests reserve queue entries locally
  // for this pass only. The host still validates every ordinary command.
  function assist(s,side,config,clock,send){
    if(s.winner!==null || (side===1 && s.ai))return;
    const team=s.teams[side], now=Sim.elapsed(s);
    if(config.orders && now>=(clock.buy||0)){
      clock.buy=now+.5;
      let funds=team.gold;
      const booked=new Set(),limit=assistLimit(config.armyLimit);
      let slots=Sim.armyCount(s,side),queued=team.queue.length;
      orders:for(const row of config.buy){
        if(!row.ids.length)continue;
        if(funds<row.min)break;
        for(const id of row.ids){
          const d=Sim.catalog[id];
          if(booked.has(id) || Sim.buyCooldown(s,side,id)>0)continue;
          if(funds<d.cost+300 || queued>=Sim.MAX_QUEUE ||
              slots+(d.slots||1)>limit ||
              Sim.reason(s,side,id) || !send({type:"buy",id}))break orders;
          funds-=d.cost;
          queued++;
          slots+=d.slots||1;
          booked.add(id);
        }
      }
    }
    if(!config.casts || now<(clock.cast||0))return;
    clock.cast=now+.25;
    // Gate each row once. A skipped skill spends neither energy nor the
    // three-second casting interval. Never wrap within the same pass.
    const sequence=config.skill.flatMap(row=>row.ids.map((id,i)=>({id,min:i?0:row.min})));
    const start=clock.next||0;
    clock.next=0;
    for(let i=start;i<sequence.length;i++){
      const {id,min}=sequence[i];
      if(team.energy<min)return;
      if(reason(s,side,id))continue;
      const action={type:"skill",id};
      if(targeted(id)){
        action.position=plan(s,side,id).position;
        if(action.position===undefined)continue;
      }
      if(send(action)){
        clock.next=(i+1)%sequence.length;
        clock.cast=now+3;
      }
      return;
    }
  }

  globalThis.Tactics = { fireSupport, cruisePower, artilleryOrder, targeted, assist, assistLimit, init, tick, command, reason, skills, cooldown, zone, supplies, rate, SUPPLY_RADIUS, SQUAD,
    combatModifier, COMBAT_SECONDS, RESERVE_SECONDS, FIELD_BONUS, LINE_BONUS,
    repairable, repairPlan, aimTargets, plan, absorb, shieldPower, strikeWorth, landingAt };
})();
