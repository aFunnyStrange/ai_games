import {
  spec,
  fleet,
  skills,
  chargePerHit,
  maxLead,
  delta,
  dist,
  bearing,
  ahead,
  solid,
  clamp,
  clear,
  visible,
  spots,
} from './public/shared.js'
const sign = (t) => (t ? -1 : 1)
export class Match {
  constructor(size = 3) {
    this.size = size
    this.players = []
    this.shots = []
    this.fx = []
    this.time = 480
    this.seq = 0
    this.result = ''
    this.wave = 0
    for (let team of [0, 1])
      for (let lane of [-1, 0, 1]) {
        const hp = ((lane ? 450 : 810) * size) / 3
        this.players.push({
          id: ++this.seq,
          team,
          x: lane * 20,
          z: (lane ? 22 : 40) * sign(team),
          kind: lane ? 'tower' : 'base',
          name: lane ? '防御塔' : '核心',
          hp,
          max: hp,
          a: 0,
          cd: 0,
          guard: !lane,
        })
      }
  }
  heroes(team) {
    return this.players.filter((p) => !p.kind && (team === undefined || p.team === team))
  }
  add(
    name,
    k,
    bot = false,
    team = this.heroes(0).length <= this.heroes(1).length ? 0 : 1,
    variant = 0,
    skill = 0,
  ) {
    if (!bot) {
      const count = (t) => this.heroes(t).filter((p) => !p.bot).length
      team = count(0) <= count(1) ? 0 : 1
      const sub = this.heroes(team).find((p) => p.bot)
      if (sub) this.players.splice(this.players.indexOf(sub), 1)
    }
    const p = {
      id: ++this.seq,
      name,
      k,
      bot,
      team,
      variant,
      skill,
      charge: 0,
      score: 0,
      input: {},
      hp: 0,
      lane: this.heroes(team).length % 2 ? 1 : -1,
    }
    this.spawn(p)
    this.players.push(p)
    return p
  }
  spawn(p) {
    const z = sign(p.team) * 39,
      a = p.team ? Math.PI : 0
    const x =
      [-9, 9, -14, 14, 19, -19, 25, -25].find(
        (x) => !this.players.some((b) => b !== p && b.hp && dist(b, { x, z }) < 4),
      ) ?? -30
    Object.assign(p, {
      x,
      z,
      a,
      hull: a,
      track: a,
      hp: spec(p).hp,
      cd: 0,
      heal: 0,
      skillCd: 0,
      skillTime: 0,
      mark: 0,
      buff: 0,
      still: 0,
      hidden: false,
      shield: 2,
      dead: 0,
      lock: 0,
      range: 30,
    })
  }
  balance() {
    for (let team of [0, 1])
      while (this.heroes(team).length < this.size) {
        const k = [0, 1, 2, 3, 0][this.heroes(team).length]
        const variant = (this.heroes(team).length + team) % 3
        this.add('AI·' + fleet[k][variant].name, k, true, team, variant, variant % 2)
      }
  }
  seen(team, b) {
    return b.team === team || !!b.kind || this.players.some((p) => p.team === team && spots(p, b))
  }
  snapshot(team) {
    const ps = this.players.filter((p) => this.seen(team, p))
    const fx = this.fx.filter((f) => !f.id || ps.some((p) => p.id === f.id))
    return JSON.stringify({ ps, shots: this.shots, fx, time: this.time, result: this.result }, (k, v) =>
      k === 'input' || k === 'lock' ? undefined : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v,
    )
  }
  defenses(dt) {
    if ((this.wave -= dt) <= 0) {
      this.wave = 15
      for (let team of [0, 1])
        for (let lane of [-1, 1])
          for (let i = 0; i < 3; i++) {
            this.players.push({
              id: ++this.seq,
              kind: 'drone',
              team,
              lane,
              x: lane * (17 + i * 3),
              z: sign(team) * (33 + i),
              hp: 54,
              max: 54,
              cd: 0,
              a: 0,
            })
          }
    }
    for (const p of this.players) {
      if (!p.kind || !p.hp) continue
      const mob = p.kind === 'drone',
        base = p.kind === 'base'
      if (base)
        p.guard = this.players.filter((b) => b.team === p.team && b.kind === 'tower' && b.hp).length === 2
      p.cd -= dt
      const rank = (b) => dist(p, b) + (b.kind === 'drone' ? -30 : 0)
      const b = this.players
        .filter(
          (b) =>
            b.team !== p.team &&
            b.hp &&
            !b.guard &&
            this.seen(p.team, b) &&
            dist(b, p) < (mob ? 10 : 20) &&
            clear(p, b),
        )
        .sort((a, b) => rank(a) - rank(b))[0]
      if (b) {
        p.a = bearing(p, b)
        if (p.cd <= 0) {
          this.shots.push({
            id: ++this.seq,
            x: p.x,
            z: p.z,
            team: p.team,
            owner: p.id,
            a: p.a,
            speed: 46,
            len: 24,
            left: 24,
            d: mob ? 6 : base ? 28 : 22,
          })
          p.cd = mob ? 1.35 : 0.82
        }
      } else if (mob) {
        const dest =
          p.z * sign(p.team) > -26 ? { x: p.x, z: -30 * sign(p.team) } : { x: 0, z: -40 * sign(p.team) }
        p.a = bearing(p, dest)
        Object.assign(p, ahead(p, p.a, dt * 4))
      }
    }
  }

  activate(p, target) {
    if (p.skillCd) return
    const alt = p.skill === 1
    if (p.k === 0) {
      if (alt) p.skillTime = 3
      else {
        if (!p.cd) return
        p.cd = 0
      }
    } else if (p.k === 1) {
      if (alt) {
        if (!target || target.kind || target.shield) return
        p.mark = target.id
        p.skillTime = 4
      } else {
        for (const side of [-1, 1]) this.fire(p, side * 0.025, 'twin')
      }
    } else if (p.k === 2) p.skillTime = alt ? 3 : 4
    else if (alt) p.skillTime = 5
    else {
      if (p.input.x || p.input.z || p.hidden) return
      p.still = 3
      p.hidden = true
    }
    p.skillCd = skills[p.k][p.skill].cd
  }
  explode(s) {
    const radius = s.source === 'twin' ? 4 : 6
    this.fx.push({ x: s.x, z: s.z, blast: true })
    for (const b of this.players) {
      const r = dist(b, s)
      if (r < radius && (s.arc || clear(s, b))) this.hit(b, s, 1 - (0.72 * r) / radius)
    }
  }
  hit(p, s, f) {
    if (!p.hp || p.shield || p.team === s.team || p.guard) return
    const owner = this.heroes().find((b) => b.id === s.owner)
    const main = owner && s.source === 'main'
    const marked = main && owner.mark === p.id && owner.skillTime > 0
    const d = Math.round(
      s.d *
        (marked ? 2 : 1) *
        (p.k === 0 && p.skill === 1 && p.skillTime ? 0.65 : 1) *
        f *
        (p.k === 2 && s.arc ? 0.65 : 1) *
        (p.kind && p.kind !== 'drone'
          ? this.players.some((b) => b.kind === 'drone' && b.team === s.team && b.hp && dist(b, p) < 20)
            ? 0.96
            : 0.36
          : 1) *
        (p.k === 1 && p.buff ? 0.35 : 1),
    )
    if (!d) return
    if (main && !s.charged) {
      s.charged = true
      owner.charge = Math.min(100, owner.charge + chargePerHit(spec(owner)))
    }
    p.hp = Math.max(0, p.hp - d)
    this.fx.push({ x: p.x, z: p.z, d, id: p.id, kill: !p.hp, owner: s.owner })
    if (!p.hp) {
      if (p.kind) return
      for (const b of this.heroes())
        if (b.mark === p.id) {
          b.mark = 0
          b.skillTime = 0
        }
      p.dead = 5
      const o = this.players.find((b) => b.id === s.owner)
      if (o && !o.kind) o.score++
    }
  }
  fire(p, offset = 0, source = 'main') {
    p.still = 0
    p.hidden = false
    p.shield = 0
    const t = spec(p),
      arc = p.k === 3
    const twin = source === 'twin'
    const start = twin ? ahead(p, p.a + (Math.sign(offset) * Math.PI) / 2, 0.58) : p
    const a = p.a + offset
    const len = arc ? clamp(p.range + (offset ? Math.sign(offset) * 4 : 0), 4, 68) : p.k === 2 ? 30 : 55
    const speed = arc ? len / (0.55 + len * 0.009) : 65
    this.shots.push({
      id: ++this.seq,
      x: start.x,
      z: start.z,
      source,
      team: p.team,
      owner: p.id,
      a,
      arc,
      speed,
      len,
      left: len,
      d: twin ? 26 : source === 'ultimate' ? 36 : t.d * (p.k === 2 && p.buff ? 1.3 : 1),
    })
  }
  step(dt) {
    this.time = this.time - dt < 1e-7 ? 0 : this.time - dt
    if (this.result) {
      if (this.time <= 0) {
        const heroes = this.heroes(),
          seq = this.seq
        Object.assign(this, new Match(this.size))
        this.seq = seq
        for (const p of heroes) {
          p.charge = 0
          p.score = 0
          this.spawn(p)
          this.players.push(p)
        }
      }
      return
    }
    this.defenses(dt)
    for (const p of this.heroes()) {
      if (!p.hp) {
        p.input = {}
        if ((p.dead -= dt) <= 0) this.spawn(p)
        continue
      }
      for (const key of ['heal', 'skillCd', 'skillTime', 'buff', 'cd', 'shield'])
        p[key] = Math.max(0, p[key] - dt)
      if (!p.skillTime) p.mark = 0
      let u = p.input,
        t = spec(p)
      if (p.bot) {
        const home = sign(p.team)
        const priority = (b) => dist(p, b) + (b.kind === 'tower' ? -5 : 0)
        const enemy = this.players
          .filter((b) => visible(p, b) && this.seen(p.team, b) && dist(p, b) < (p.k === 3 ? 39 : 28))
          .sort((a, b) => priority(a) - priority(b))[0]
        const tower = this.players.find(
          (b) => b.kind === 'tower' && b.team !== p.team && b.x * p.lane > 0 && b.hp,
        )
        const laneX = (p.k === 2 || p.k === 3 ? 26 : 14.6) * p.lane
        const dest =
          home * p.z > 30 && Math.abs(p.x - laneX) > 1
            ? { x: laneX, z: 34 * home }
            : home * p.z > 14
              ? { x: laneX, z: 9 * home }
              : home * p.z > -24
                ? { x: p.lane * 20, z: -30 * home }
                : tower || { x: 0, z: -40 * home }
        const a = bearing(p, dest),
          v =
            enemy && dist(p, enemy) < (p.k === 3 ? 31 : enemy.kind === 'tower' ? 21 : 10 + (p.id % 6)) ? 0 : 1
        u = {
          a,
          x: Math.sin(a) * v,
          z: -Math.cos(a) * v,
          lock: enemy?.id,
          fire: !!enemy,
          repair: p.hp < t.hp * 0.42,
          special: !!enemy,
          ability: !!enemy && Math.abs(delta(bearing(p, enemy) - p.a)) < 0.12,
        }
      }
      const target = this.players.find((b) => b.id === u.lock && visible(p, b) && this.seen(p.team, b))
      p.lock = target?.id || 0
      const goal = target ? bearing(p, target) : (u.a ?? p.a)
      const turn = (p.k === 3 && p.skill === 1 && p.skillTime ? 2 : 1) * ((t.turn * Math.PI) / 180) * dt
      // Camera follows the target, while the gun independently slews toward the manual offset.
      const release = u.release
      u.release = null
      const lead = clamp(release?.lead ?? u.lead ?? 0, -maxLead, maxLead)
      p.track = delta(p.track + clamp(delta(goal - p.track), -turn, turn))
      p.a = delta(p.a + clamp(delta(goal + lead - p.a), -turn, turn))
      p.range = target ? dist(p, target) : (u.range ?? 30)
      if (u.repair && !p.heal && p.hp < t.hp) {
        p.hp = Math.min(t.hp, p.hp + 38)
        p.heal = 18
      }
      if (u.ability) this.activate(p, target)
      if (u.special && p.charge >= 100 && !p.buff) {
        p.charge = 0
        p.buff = [6, 5, 5, 0][p.k]
        if (p.k === 3) for (let o of [-0.15, -0.06, 0.06, 0.15]) this.fire(p, o, 'ultimate')
      }
      u.ability = u.repair = u.special = false
      let { x = 0, z = 0 } = u
      p.still = x || z ? 0 : p.still + dt
      p.hidden = p.k === 3 && p.still >= 3
      const speed =
        (t.v *
          dt *
          (p.k === 2 && p.skill === 1 && p.skillTime ? 1.35 : 1) *
          (p.bot ? 0.86 : 1) *
          (p.k === 2 && p.buff ? 1.45 : 1)) /
        Math.max(1, Math.hypot(x, z))
      if (x || z) p.hull += clamp(delta(Math.atan2(x, -z) - p.hull), -dt * 6, dt * 6)
      for (let key of ['x', 'z']) {
        const prev = p[key]
        p[key] += (key === 'x' ? x : z) * speed
        if (
          solid(p, 1.55) ||
          this.players.some(
            (b) =>
              b !== p &&
              b.hp &&
              b.kind !== 'drone' &&
              dist(p, b) < (b.kind ? 4 : p.bot && b.team === p.team ? 1.4 : 3.2),
          )
        )
          p[key] = prev
      }
      const tap = release && (!release.lock || release.lock === p.lock)
      const held = u.fire && (!target || Math.abs(delta(goal - p.a)) < 0.075)
      if (!p.cd && (tap || held)) {
        this.fire(p)
        p.shield = 0
        p.cd = t.cd * (p.bot ? 1.4 : 1) * (p.k === 0 && p.buff ? 0.5 : 1)
      }
    }
    this.shots = this.shots.filter((s) => {
      const step = Math.min(s.left, s.speed * dt)
      for (let i = 0; i < step; i += 0.65) {
        Object.assign(s, ahead(s, s.a, Math.min(0.65, step - i)))
        if (!s.arc) {
          if (solid(s, 0.15)) {
            if (s.source === 'twin') this.explode(s)
            else this.fx.push({ x: s.x, z: s.z })
            return false
          }
          const p = this.players.find(
            (b) => b.hp && b.team !== s.team && dist(b, s) < (b.kind === 'drone' ? 1.1 : b.kind ? 2.7 : 1.8),
          )
          if (p) {
            if (s.source === 'twin') this.explode(s)
            else this.hit(p, s, 1)
            return false
          }
        }
      }
      s.left -= step
      if (s.left <= 0 && (s.arc || s.source === 'twin')) this.explode(s)
      return s.left > 0
    })
    this.players = this.players.filter((p) => p.kind !== 'drone' || p.hp)
    const bases = this.players.filter((p) => p.kind === 'base')
    if (this.time <= 0 || bases.some((p) => !p.hp)) {
      const diff = bases[0].hp - bases[1].hp
      this.result = diff === 0 ? '平局' : diff > 0 ? '蓝方获胜' : '红方获胜'
      this.time = 8
    }
  }
}
