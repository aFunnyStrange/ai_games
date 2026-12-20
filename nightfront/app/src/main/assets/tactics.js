(() => {
  "use strict";

  const FPS = 30;
  const HASTE_SECONDS = 8;
  const DROP_SECONDS = 2.6;
  const REPAIR_WIDTH = 360;
  const REPAIR_SECONDS = 5;
  const repairPulse = u => Math.round(u.maxHp * .08);
  const SQUAD = ["rocket", "rifle", "smg"];
  const SUPPLY_RADIUS = 110;
  const skills = {
    drop: { name: "空降", desc: "前线空降火箭兵、步枪兵、突击兵，着陆后自动出击", cost: 55, cooldown: 26 },
    repair: { name: "抢修", desc: "已锁定目标 · 每秒恢复 8% 耐久，持续 5 秒", cost: 40, cooldown: 18 },
    haste: { name: "速射", desc: "全军攻速提高 35%，持续 8 秒", cost: 45, cooldown: 24 },
    strike: { name: "空袭", desc: "沿前线轰炸敌方地面单位和工事，无法直接击毁", cost: 100, cooldown: 40 },
  };
  const supplies = {
    gold: { name: "战备金", desc: "获得 150 金币" },
    energy: { name: "能量箱", desc: "恢复 32 能量，最多 100" },
    haste: { name: "速射弹药", desc: "全军攻速提高 35%，持续 8 秒" },
    repair: { name: "维修物资", desc: "全场友方装甲和战车每秒恢复 12 点生命，持续 12 秒" },
  };
  const kinds = Object.keys(supplies);
  const mirror = (side, x) => side ? Sim.WIDTH - x : x;
  const after = (s, seconds) => (s.tick + Math.round(seconds * FPS)) / FPS;
  const armor = u => Sim.targetClass(u) === "armor";
  const active = u => u.hp > 0 && (!u.holding || u.post !== undefined) && !u.returning && Sim.catalog[u.id].speed > 0;
  const inside = (u, area) => u.x >= area.left && u.x <= area.right;

  function init(s) {
    for (const team of s.teams) {
      team.skillReadyAt = { drop: 0, repair: 0, haste: 0 };
      team.drop = team.repair = null;
      team.hasteUntil = team.serviceUntil = 0;
    }
    s.lastCombat = 0;
    s.supply = null;
    // Keep supply timing independent of random decisions made by the computer.
    s.supplyPlan = { seed: s.seed, nextAt: null, lastSide: null };
  }

  function cooldown(s, side, id) {
    const team = s.teams[side];
    const ready = id === "strike" ? team.strikeReadyAt : team.skillReadyAt[id];
    return Math.max(0, ready - s.time);
  }

  function rate(s, side) {
    return s.teams[side].hasteUntil > s.time ? 1.35 : 1;
  }

  const repairable = u => u.id !== "base" && u.hp > 0 && !u.returning;

  // Cast coordinates, like construction and movement, are measured from the
  // local player's left edge. The host resolves the selection at cast time.
  function zone(s, side, id, position) {
    if (id === "strike") return Sim.strikeZone(s, side);
    if (id === "haste") return { left: 0, right: Sim.WIDTH };
    if (id === "repair") {
      const band = Sim.strikeZone(s, side);
      const x = Number.isFinite(position) ? mirror(side, position) : Sim.front(s, side);
      const left = Math.max(band.left, Math.min(band.right - REPAIR_WIDTH, x - REPAIR_WIDTH / 2));
      return { left, right: left + REPAIR_WIDTH };
    }
    const front = mirror(side, Sim.front(s, side));
    const width = 180;
    const start = Math.max(230, Math.min(Sim.WIDTH - 410, front + 20));
    const left = side ? Sim.WIDTH - start - width : start;
    return { left, right: left + width };
  }

  function selectable(u, side, area) {
    return u.side === side && repairable(u) && inside(u, area);
  }

  function reason(s, side, id, position) {
    if (s.winner !== null) return "战斗已结束";
    if (side !== 0 && side !== 1) return "阵营无效";
    if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(skills, id)) return "技能无效";
    if (id === "strike") return Sim.strikeReason(s, side);
    if (cooldown(s, side, id) > 0) return skills[id].name + "冷却中";
    const team = s.teams[side];
    if (team.energy < skills[id].cost) return "能量不足，需要 " + skills[id].cost + " 点";
    if (id === "drop" && Sim.armyCount(s, side) + SQUAD.length > Sim.MAX_ARMY)
      return "空降需要 3 个空余兵力名额";
    if (id === "repair") {
      const band = Sim.strikeZone(s, side);
      const aim = position !== undefined;
      if (aim && (!Number.isFinite(position) || !inside({x:mirror(side, position)}, band))) return "只能在前线一屏内抢修";
      const area = aim ? zone(s, side, id, position) : band;
      if (!s.units.some(u => selectable(u,side,area))) return aim ? "选区内没有己方部队或建筑" : "前线没有己方目标";
    }
    if (id === "haste" && !s.units.some(u => {
      const d = Sim.catalog[u.id];
      return u.side === side && u.hp > 0 && !u.returning && d.speed && d.damage;
    })) return "没有可速射的部队";
    return "";
  }

  function repair(s, u, amount) {
    u.repairAmount = Math.min(u.maxHp - u.hp, amount);
    u.hp += u.repairAmount;
    u.repairUntil = s.time + .85;
  }

  function boost(s, team) {
    team.hasteUntil = Math.max(s.time, team.hasteUntil) + HASTE_SECONDS;
  }

  function command(s, side, action) {
    if (action?.type !== "skill") return "技能指令无效";
    const id = action.id;
    if (id === "repair" && !Number.isFinite(action.position)) return "请拖动选择抢修区域";
    const error = reason(s, side, id, action.position);
    if (error) return error;
    if (id === "strike") return Sim.command(s, side, { type: "strike" });
    const team = s.teams[side];
    team.energy -= skills[id].cost;
    team.skillReadyAt[id] = after(s, skills[id].cooldown);
    if (id === "drop") {
      const area = zone(s, side, id);
      const center = (area.left + area.right) / 2;
      const units = SQUAD.map((id, i) => ({
        id, x: center + (side ? -1 : 1) * (i - 1) * 65, y: 205 + i * 13,
      }));
      team.drop = { start: s.time, landAt: after(s, DROP_SECONDS), units };
    } else if (id === "repair") {
      // Lock individual units on the host at release, including healthy ones.
      // Neither a squad mate outside the area nor a later reinforcement joins.
      const area = zone(s, side, id, action.position);
      const ids = s.units.filter(u => selectable(u,side,area)).map(u => u.uid);
      team.repair = { start: s.time, end: after(s, REPAIR_SECONDS), ...area, ids };
    } else boost(s, team);
    return "";
  }

  function descend(s, team, spawn) {
    const drop = team.drop;
    if (!drop) return;
    if (s.time < drop.landAt) {
      const remaining = (drop.landAt - s.time) / DROP_SECONDS;
      drop.units.forEach((u, i) => { u.y = (205 + i * 13) * remaining; });
      return;
    }
    // Each paratrooper reserves an individual slot during descent, unlike a purchased squad.
    team.drop = null;
    for (const u of drop.units) spawn(s, team.side, u.id, mirror(team.side, u.x), false);
  }

  function award(s, team, kind) {
    if (kind === "gold") {
      team.gold += 150;
      return 150;
    }
    if (kind === "energy") {
      const amount = Math.min(32, 100 - team.energy);
      team.energy += amount;
      return amount;
    }
    if (kind === "haste") {
      boost(s, team);
      return HASTE_SECONDS;
    }
    team.serviceUntil = after(s, 12);
    return 12;
  }

  function supply(s, emit, random) {
    const plan = s.supplyPlan;
    if (plan.nextAt === null) plan.nextAt = 6 + random(plan) * 5;
    const box = s.supply;
    if (!box) {
      if (s.time < plan.nextAt || s.time - s.lastCombat < 4 || s.shots.length ||
          s.teams.some(t => t.strike)) return;
      s.supply = {
        kind: kinds[Math.floor(random(plan) * kinds.length)], x: Sim.WIDTH / 2, y: 205,
        start: s.time, landAt: after(s, 2.5), expiresAt: after(s, 27.5),
        blockedSide: plan.lastSide, side: null, progress: 0, contested: false,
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
        if (!active(u) || u.side === box.blockedSide || Math.abs(u.x - box.x) > SUPPLY_RADIUS) continue;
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

  // Slide a window over wounded allies to estimate how much can actually
  // be restored to the group selected at cast time.
  function repairPlan(s, side) {
    const band = Sim.strikeZone(s, side);
    const wounded = s.units.filter(u => u.hp < u.maxHp && selectable(u,side,band)).sort((a,b) => a.x-b.x);
    const value = u => Math.min(u.maxHp-u.hp, repairPulse(u)*REPAIR_SECONDS);
    let first = 0, total = 0, restored = 0, position;
    for (const u of wounded) {
      total += value(u);
      while (u.x-wounded[first].x > REPAIR_WIDTH) total -= value(wounded[first++]);
      if (total > restored) {
        restored = total;
        position = mirror(side, (u.x + wounded[first].x) / 2);
      }
    }
    return { position, restored };
  }

  function computer(s) {
    const team = s.teams[1];
    const veteran = s.difficulty >= 3;
    if (!s.difficulty || s.time < 8 || s.tick % (veteran ? FPS / 2 : FPS)) return;
    const box = s.supply;
    if (box && box.blockedSide !== 1 && box.side !== 1 && s.ai.supplyOrder !== box.start &&
        !(veteran && s.ai.holdUntil > s.time)) {
      let runner, arrival = Infinity;
      for (const u of s.units) {
        const d = Sim.catalog[u.id];
        if (u.side !== 1 || !u.holding || u.y || !d.speed || !d.damage) continue;
        if (veteran && (d.arc || u.counterUid || d.hp >= 500)) continue;
        const eta = Math.abs(u.x - box.x) / d.speed;
        if (eta < arrival) {
          runner = u;
          arrival = eta;
        }
      }
      if (runner && s.time + arrival + 1.6 < box.expiresAt &&
          !Sim.command(s, 1, { type: "move", ids: [runner.uid], position: box.x })) {
        s.ai.supplyOrder = box.start;
      }
    }
    if (s.time < 12 || (s.difficulty === 1 && s.tick % (FPS * 2)) ||
        team.energy < skills.repair.cost) return;
    const nearby = s.units.filter(u => u.side === 0 && !u.returning && Sim.visible(s, 1, u));
    const army = s.units.filter(u => u.side === 1 && active(u));
    const fighting = army.filter(u => Sim.catalog[u.id].damage &&
      nearby.some(v => Math.abs(v.x - u.x) <= Sim.catalog[u.id].range + 65));
    const {position, restored} = repairPlan(s, 1);
    const cast = id => !command(s, 1, { type: "skill", id, position: id === "repair" ? position : undefined });
    if (veteran) {
      // Weigh the actual repair possible inside the skill area. Reserve burst
      // damage for a real exchange, not the first scout entering sight.
      if (restored >= 130 && cast("repair")) return;
      const threats = nearby.filter(u => Sim.catalog[u.id].damage);
      if (fighting.length >= 3 && threats.length && team.hasteUntil <= s.time && cast("haste")) return;
      const front = Sim.front(s, 1);
      const screen = army.some(u => !u.y && !Sim.catalog[u.id].arc &&
        Math.abs(u.x - front) < 130 && u.hp >= 100);
      if (!screen && threats.some(u => !u.y) && cast("drop")) return;
      if (restored >= 70 && fighting.length) cast("repair");
      return;
    }
    if (restored >= 95 && cast("repair")) return;
    // Keep enough energy for the next airstrike against a visible formation.
    if (team.energy >= 82 && nearby.filter(u => !u.y).length >= 2 && !cooldown(s, 1, "strike")) return;
    if (fighting.length >= 3 && cast("haste")) return;
    const objective = s.supply && s.supply.blockedSide !== 1 && Math.abs(Sim.front(s, 1) - s.supply.x) < 520;
    if (objective || (nearby.length && army.filter(u => !u.y).length <= 3)) cast("drop");
  }

  function tick(s, spawn, emit, random) {
    if (s.winner !== null) return;
    for (const team of s.teams) {
      descend(s, team, spawn);
      const area = team.repair;
      if (area && (s.tick - Math.round(area.start * FPS)) % FPS === 0) {
        for (const u of s.units) {
          if (u.side === team.side && u.hp > 0 && u.hp < u.maxHp && area.ids.includes(u.uid)) {
            repair(s, u, repairPulse(u));
          }
        }
        if (s.time >= area.end) team.repair = null;
      }
      if (team.serviceUntil >= s.time && s.tick % FPS === 0) {
        for (const u of s.units) {
          if (u.side === team.side && armor(u) && u.hp > 0 && u.hp < u.maxHp) repair(s, u, 12);
        }
      }
    }
    supply(s, emit, random);
    if (s.ai) computer(s);
  }

  globalThis.Tactics = { init, tick, command, reason, skills, cooldown, zone, supplies, rate, SUPPLY_RADIUS,
    repairable, repairPlan };
})();
