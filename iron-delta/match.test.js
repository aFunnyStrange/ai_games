import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from './match.js'
import { fleet, spec, spots } from './public/shared.js'

function emptyMatch() {
  const game = new Match()
  game.wave = 999
  return game
}
test('both team sizes keep slots balanced when human players replace bots', () => {
  for (const n of [3, 5]) {
    const g = new Match(n)
    for (let i = 0; i < 2 * n; i++) {
      const p = g.add('P' + i, i % 4)
      g.balance()
      assert.equal(p.team, i % 2)
      for (const t of [0, 1]) assert.equal(g.heroes(t).length, n)
    }
    assert.ok(g.heroes().every((p) => !p.bot))
  }
})
test('13 vehicles use their own server stats and special abilities', () => {
  assert.equal(new Set(fleet.flat().map((t) => t.name)).size, 13)
  for (const [k, row] of fleet.entries())
    for (const t of row) {
      const g = emptyMatch(),
        p = g.add('p', k, false, 0, t.variant)
      assert.equal(p.hp, t.hp)
      p.charge = 100
      p.input = { special: true, fire: true }
      g.step(0.025)
      assert.equal(g.shots.length, k === 3 ? 5 : 1)
      assert.equal(p.cd, t.cd * (k === 0 ? 0.5 : 1))
      assert.equal(p.charge, 0)
      assert.equal(g.shots.at(-1).d, t.d * (k === 2 ? 1.3 : 1))
    }
})
test('stealth, scout detection, team sharing and server target rejection', () => {
  const g = emptyMatch(),
    a = g.add('a', 0),
    b = g.add('b', 3)
  Object.assign(a, { x: -20, z: 0 })
  Object.assign(b, { x: 0, z: 0 })
  for (let i = 0; i < 121; i++) g.step(0.025)
  assert.ok(b.hidden)
  const shared = () => JSON.parse(g.snapshot(0)).ps.some((p) => p.id === b.id)
  assert.ok(!shared())
  a.input = { lock: b.id }
  g.step(0.025)
  assert.equal(a.lock, 0)
  const s = g.add('scout', 2)
  Object.assign(s, { x: -31, z: 0 })
  assert.ok(shared())
  g.step(0.025)
  assert.equal(a.lock, b.id)
  s.hp = 0
  assert.ok(!shared())
  b.input = { fire: true }
  g.step(0.025)
  assert.ok(!b.hidden && shared())
  b.input = {}
  for (let i = 0; i < 121; i++) g.step(0.025)
  assert.ok(b.hidden)
  b.input = { x: 1 }
  g.step(0.025)
  assert.ok(!b.hidden)
  for (const [k, r] of [11, 9, 32, 10].entries()) {
    const p = { team: 0, k, hp: 1, x: r, z: 0 },
      target = { team: 1, x: 0, z: 0, hidden: true }
    assert.ok(spots(p, target))
    p.x++
    assert.ok(!spots(p, target))
  }
})
test('lock follows turret speed before firing, repair is limited', () => {
  const g = emptyMatch(),
    p = g.add('p', 1),
    b = g.add('b', 0)
  Object.assign(p, { x: -12, z: 0, a: 0, hp: 30 })
  Object.assign(b, { x: 12, z: 0 })
  p.input = { lock: b.id, fire: true, repair: true }
  g.step(0.025)
  assert.equal(p.hp, 68)
  assert.equal(p.a, ((spec(p).turn * Math.PI) / 180) * 0.025)
  assert.equal(g.shots.length, 0)
  for (let i = 0; i < 42; i++) {
    p.input.repair = true
    g.step(0.025)
  }
  assert.ok(p.cd > 0)
  assert.equal(p.hp, 68)
})
test('outer defense gates the core, victory resets the round', () => {
  const g = emptyMatch(),
    p = g.add('p', 0),
    base = g.players[4],
    s = { team: 0, d: 5000, owner: p.id }
  g.hit(base, s, 1)
  assert.equal(base.hp, base.max)
  g.hit(g.players[3], s, 1)
  g.step(0.025)
  assert.ok(!base.guard)
  g.hit(base, s, 1)
  g.step(0.025)
  assert.equal(g.result, '蓝方获胜')
  for (let i = 0; i < 320; i++) g.step(0.025)
  assert.equal(g.time, 480)
  assert.ok(g.players[4].guard)
  assert.ok(g.players.includes(p))
})
test('AI passes friendly towers and battles on both lanes', () => {
  const g = new Match()
  g.balance()
  for (let i = 0; i < 1200; i++) {
    g.step(0.025)
    g.fx = []
  }
  assert.ok(g.heroes().some((p) => p.score > 0))
  for (const lane of [-1, 1]) assert.ok(g.heroes().some((p) => p.lane === lane && Math.abs(p.z) < 20))
})

function duel(skill = 0) {
  const g = emptyMatch(),
    p = g.add('rhino', 1, false, 0, 3, skill),
    b = g.add('enemy', 1, false, 1, 1)
  Object.assign(p, { x: -10, z: 0, a: Math.PI / 2, shield: 0 })
  Object.assign(b, { x: 10, z: 0, shield: 0 })
  return { g, p, b }
}
const advance = (g, n) => {
  for (let i = 0; i < n; i++) g.step(0.025)
}
test('marked target takes double only from the caster main gun, for four seconds', () => {
  const { g, p, b } = duel(1)
  p.input = { ability: true }
  advance(g, 1)
  assert.equal(p.skillCd, 0)
  p.input = { ability: true, lock: b.id, fire: true }
  advance(g, 1)
  assert.equal(p.mark, b.id)
  assert.equal(g.shots.length, 1)
  p.input = {}
  advance(g, 15)
  assert.equal(b.hp, 140)
  assert.equal(p.charge, 20)
  const shot = { owner: p.id, team: p.team, d: 10, source: 'twin' }
  g.hit(b, shot, 1)
  assert.equal(b.hp, 130)
  assert.equal(p.charge, 20)
  g.hit(b, { ...shot, owner: 234, source: 'main' }, 1)
  assert.equal(b.hp, 120)
  advance(g, 147)
  assert.equal(p.mark, 0)
  g.hit(b, { ...shot, source: 'main' }, 1)
  assert.equal(b.hp, 110)
})
test('twin shells damage a group without giving charge or triggering a mark', () => {
  const { g, p, b } = duel()
  const other = g.add('other', 0, true, 1)
  Object.assign(other, { bot: false, x: 10, z: 3.25, shield: 0 })
  p.input = { ability: true, lock: b.id, skill: 1 }
  advance(g, 1)
  assert.equal(g.shots.length, 2)
  assert.equal(p.mark, 0)
  advance(g, 16)
  assert.ok(b.hp < 220 && other.hp < 125)
  assert.equal(p.charge, 0)
  p.input.ability = true
  advance(g, 1)
  assert.equal(g.shots.length, 0)
})
test('no passive charge or miss credit, one gain per splash, full charge consumed only once', () => {
  const g = emptyMatch(),
    p = g.add('gun', 3),
    b = g.add('enemy', 0)
  Object.assign(p, { x: 0, z: 0, a: 0 })
  Object.assign(b, { x: 20, z: 0 })
  p.input = { fire: true, special: true, range: 8 }
  advance(g, 1)
  p.input = {}
  advance(g, 150)
  assert.equal(p.charge, 0)
  const other = g.add('other', 1, true, 1)
  Object.assign(other, { x: 20, z: 3.3, shield: 0, bot: false })
  p.input = { a: Math.PI / 2, range: 20 }
  advance(g, 45)
  p.input.fire = true
  advance(g, 1)
  p.input = {}
  advance(g, 40)
  assert.ok(b.hp < 125 && other.hp < 185)
  assert.equal(p.charge, 35)
  p.charge = 99
  p.input.special = true
  advance(g, 1)
  assert.equal(p.charge, 99)
  g.hit(other, { owner: p.id, team: 0, source: 'main', d: 1 }, 1)
  assert.equal(p.charge, 100)
  p.input.special = true
  advance(g, 1)
  assert.equal(p.charge, 0)
  assert.equal(g.shots.length, 4)
  advance(g, 60)
  assert.equal(p.charge, 0)
})
test('holding and sliding keeps camera on target without firing, release fires once', () => {
  for (const lead of [-0.2, 0.2]) {
    const { g, p, b } = duel()
    p.track = p.a
    p.input = { lock: b.id, lead }
    advance(g, 100)
    assert.equal(g.shots.length, 0)
    assert.equal(p.track, Math.PI / 2)
    assert.ok(Math.abs(p.a - p.track - lead) < 1e-6)
    p.input = { lock: b.id, release: { lock: b.id, lead } }
    advance(g, 1)
    assert.equal(g.shots.length, 1)
    assert.ok(Math.abs(g.shots[0].a - p.track - lead) < 1e-6)
    const seq = g.seq
    advance(g, 90)
    assert.equal(g.seq, seq)
    assert.equal(p.lock, b.id)
    assert.equal(p.a, p.track)
  }
})
test('a lateral dodge defeats direct lock and manual lead can hit', () => {
  function attack(lead) {
    const { g, p, b } = duel()
    b.k = 2
    b.hp = 88
    p.input = { lock: b.id, lead }
    advance(g, 12)
    p.input.release = { lock: b.id, lead }
    b.input = { z: -1 }
    advance(g, 16)
    return b.hp
  }
  assert.equal(attack(0), 88)
  assert.equal(attack(-0.2), 48)
})
test('no delayed shot after lost lock or a release while reloading', () => {
  const { g, p, b } = duel()
  p.input = { lock: b.id, release: { lock: b.id, lead: 0 } }
  p.cd = 0.2
  advance(g, 20)
  assert.equal(g.shots.length, 0)
  b.hp = 0
  b.dead = 5
  p.input.release = { lock: b.id, lead: 0 }
  advance(g, 1)
  assert.equal(g.shots.length, 0)
})
